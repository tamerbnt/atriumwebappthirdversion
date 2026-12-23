-- Incremental additive delta on top of existing baseline migrations:
--   - 202612180007_session_lock_2fa_hardening.sql
--   - 202612190003_persistent_rate_limits.sql
--
-- Does NOT recreate existing tables, RLS policies, or rate-limit RPCs.
-- Safe to run multiple times (idempotent).

-- 1. Stage pending recovery hashes separately from active hashes during 2FA enrollment
--    and track the last accepted TOTP time step to block code replay.
ALTER TABLE public.security_workspace_policies
  ADD COLUMN IF NOT EXISTS owner_2fa_pending_recovery_hashes jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.security_workspace_policies
  ADD COLUMN IF NOT EXISTS owner_2fa_last_used_step bigint;

-- Match the column-level privilege hardening established in 202612180007:
-- only service_role may read or write sensitive MFA verification columns.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE SELECT, INSERT, UPDATE (owner_2fa_pending_recovery_hashes, owner_2fa_last_used_step)
      ON public.security_workspace_policies FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE SELECT, INSERT, UPDATE (owner_2fa_pending_recovery_hashes, owner_2fa_last_used_step)
      ON public.security_workspace_policies FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE (owner_2fa_pending_recovery_hashes, owner_2fa_last_used_step)
      ON public.security_workspace_policies TO service_role;
  END IF;
END;
$$;

-- 2. Atomic PIN / 2FA failure counter RPC for public.staff_pin_lockouts.
--    Eliminates read-modify-write races under concurrent brute-force attempts.
CREATE OR REPLACE FUNCTION public.increment_staff_pin_lockout(
  p_account_id uuid,
  p_business_id uuid,
  p_terminal_id text,
  p_staff_id uuid DEFAULT NULL,
  p_max_attempts integer DEFAULT 5,
  p_lockout_seconds integer DEFAULT 300
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now timestamptz := now();
  v_max integer := LEAST(20, GREATEST(3, COALESCE(p_max_attempts, 5)));
  v_lock_sec integer := LEAST(3600, GREATEST(30, COALESCE(p_lockout_seconds, 300)));
  v_term text := left(btrim(COALESCE(p_terminal_id, 'global')), 120);
  v_row public.staff_pin_lockouts%ROWTYPE;
  v_retry_sec integer := 0;
  v_locked boolean := false;
BEGIN
  IF p_business_id IS NULL THEN
    RAISE EXCEPTION 'p_business_id is required';
  END IF;

  INSERT INTO public.staff_pin_lockouts (
    account_id,
    business_id,
    terminal_id,
    staff_id,
    failed_attempts,
    first_failed_at,
    last_failed_at,
    locked_until,
    updated_at
  )
  VALUES (
    p_account_id,
    p_business_id,
    v_term,
    p_staff_id,
    1,
    v_now,
    v_now,
    CASE WHEN 1 >= v_max THEN v_now + make_interval(secs => v_lock_sec) ELSE NULL END,
    v_now
  )
  ON CONFLICT (business_id, terminal_id) WHERE deleted_at IS NULL
  DO UPDATE SET
    account_id = COALESCE(EXCLUDED.account_id, public.staff_pin_lockouts.account_id),
    staff_id = COALESCE(EXCLUDED.staff_id, public.staff_pin_lockouts.staff_id),
    first_failed_at = CASE
      WHEN public.staff_pin_lockouts.locked_until IS NOT NULL
        AND public.staff_pin_lockouts.locked_until <= v_now
      THEN v_now
      ELSE COALESCE(public.staff_pin_lockouts.first_failed_at, v_now)
    END,
    failed_attempts = CASE
      WHEN public.staff_pin_lockouts.locked_until IS NOT NULL
        AND public.staff_pin_lockouts.locked_until > v_now
      THEN public.staff_pin_lockouts.failed_attempts
      WHEN public.staff_pin_lockouts.locked_until IS NOT NULL
        AND public.staff_pin_lockouts.locked_until <= v_now
      THEN 1
      ELSE public.staff_pin_lockouts.failed_attempts + 1
    END,
    locked_until = CASE
      WHEN public.staff_pin_lockouts.locked_until IS NOT NULL
        AND public.staff_pin_lockouts.locked_until > v_now
      THEN public.staff_pin_lockouts.locked_until
      WHEN (
        CASE
          WHEN public.staff_pin_lockouts.locked_until IS NOT NULL
            AND public.staff_pin_lockouts.locked_until <= v_now
          THEN 1
          ELSE public.staff_pin_lockouts.failed_attempts + 1
        END
      ) >= v_max
      THEN v_now + make_interval(secs => v_lock_sec)
      ELSE NULL
    END,
    last_failed_at = v_now,
    updated_at = v_now
  RETURNING * INTO v_row;

  IF v_row.locked_until IS NOT NULL AND v_row.locked_until > v_now THEN
    v_locked := true;
    v_retry_sec := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.locked_until - v_now)))::integer);
  END IF;

  RETURN jsonb_build_object(
    'locked', v_locked,
    'failed_attempts', v_row.failed_attempts,
    'remaining_attempts', CASE WHEN v_locked THEN 0 ELSE GREATEST(0, v_max - v_row.failed_attempts) END,
    'retry_after_seconds', v_retry_sec
  );
END;
$$;

REVOKE ALL ON FUNCTION public.increment_staff_pin_lockout(uuid, uuid, text, uuid, integer, integer) FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.increment_staff_pin_lockout(uuid, uuid, text, uuid, integer, integer) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION public.increment_staff_pin_lockout(uuid, uuid, text, uuid, integer, integer) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.increment_staff_pin_lockout(uuid, uuid, text, uuid, integer, integer) TO service_role;
  END IF;
END;
$$;
