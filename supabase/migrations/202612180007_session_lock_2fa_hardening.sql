-- Idempotent hardening migration for session lock, persistent PIN lockouts,
-- and server-encrypted owner 2FA (RFC-6238 TOTP + recovery codes).
BEGIN;

-- 1. Expand security_workspace_policies with server-encrypted 2FA columns
ALTER TABLE public.security_workspace_policies
  ADD COLUMN IF NOT EXISTS owner_2fa_secret_encrypted text,
  ADD COLUMN IF NOT EXISTS owner_2fa_pending_secret_encrypted text,
  ADD COLUMN IF NOT EXISTS owner_2fa_pending_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS owner_2fa_recovery_hashes_jsonb jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Safely migrate legacy text owner_2fa_recovery_hashes into jsonb array if needed
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'security_workspace_policies'
      AND column_name = 'owner_2fa_recovery_hashes'
      AND data_type = 'text'
  ) THEN
    UPDATE public.security_workspace_policies
    SET owner_2fa_recovery_hashes_jsonb = CASE
      WHEN owner_2fa_recovery_hashes IS NULL OR btrim(owner_2fa_recovery_hashes) = '' THEN '[]'::jsonb
      WHEN left(btrim(owner_2fa_recovery_hashes), 1) = '[' THEN owner_2fa_recovery_hashes::jsonb
      ELSE '[]'::jsonb
    END;

    ALTER TABLE public.security_workspace_policies
      DROP COLUMN owner_2fa_recovery_hashes;

    ALTER TABLE public.security_workspace_policies
      RENAME COLUMN owner_2fa_recovery_hashes_jsonb TO owner_2fa_recovery_hashes;
  ELSE
    ALTER TABLE public.security_workspace_policies
      DROP COLUMN IF EXISTS owner_2fa_recovery_hashes_jsonb;
  END IF;
END $$;

-- Enforce safe defaults (idle lock OFF until explicitly enabled by the workspace)
ALTER TABLE public.security_workspace_policies
  ALTER COLUMN owner_2fa_enabled SET DEFAULT false,
  ALTER COLUMN require_pin_on_idle SET DEFAULT false,
  ALTER COLUMN session_timeout_minutes SET DEFAULT 15,
  ALTER COLUMN pin_lock_max_attempts SET DEFAULT 5,
  ALTER COLUMN pin_lockout_seconds SET DEFAULT 300;

UPDATE public.security_workspace_policies
SET
  require_pin_on_idle = COALESCE(require_pin_on_idle, false),
  session_timeout_minutes = COALESCE(NULLIF(session_timeout_minutes, 0), 15),
  pin_lock_max_attempts = COALESCE(NULLIF(pin_lock_max_attempts, 0), 5),
  pin_lockout_seconds = COALESCE(NULLIF(pin_lockout_seconds, 0), 300),
  owner_2fa_recovery_hashes = COALESCE(owner_2fa_recovery_hashes, '[]'::jsonb);

-- Repair any phantom 2FA flags left enabled without a persisted server secret
UPDATE public.security_workspace_policies
SET
  owner_2fa_enabled = false,
  owner_2fa_secret_masked = NULL,
  owner_2fa_verified_at = NULL
WHERE owner_2fa_enabled = true
  AND (owner_2fa_secret_encrypted IS NULL OR btrim(owner_2fa_secret_encrypted) = '');

-- Deduplicate active rows per business before adding UNIQUE constraint
WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY business_id
      ORDER BY updated_at DESC NULLS LAST, created_at DESC NULLS LAST, id DESC
    ) AS rn
  FROM public.security_workspace_policies
  WHERE deleted_at IS NULL AND business_id IS NOT NULL
)
UPDATE public.security_workspace_policies p
SET deleted_at = now()
FROM ranked r
WHERE p.id = r.id AND r.rn > 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'security_workspace_policies_business_id_key'
      AND conrelid = 'public.security_workspace_policies'::regclass
  ) THEN
    ALTER TABLE public.security_workspace_policies
      ADD CONSTRAINT security_workspace_policies_business_id_key UNIQUE (business_id);
  END IF;
END $$;

-- 2. Protect encrypted 2FA secret columns from direct browser/PostgREST access
REVOKE SELECT (
  owner_2fa_secret_encrypted,
  owner_2fa_pending_secret_encrypted,
  owner_2fa_pending_expires_at,
  owner_2fa_recovery_hashes
) ON public.security_workspace_policies FROM anon, authenticated;

REVOKE UPDATE (
  owner_2fa_enabled,
  owner_2fa_secret_encrypted,
  owner_2fa_pending_secret_encrypted,
  owner_2fa_pending_expires_at,
  owner_2fa_secret_masked,
  owner_2fa_recovery_hashes,
  owner_2fa_verified_at
) ON public.security_workspace_policies FROM anon, authenticated;

ALTER TABLE public.security_workspace_policies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS security_workspace_policies_select_own ON public.security_workspace_policies;
CREATE POLICY security_workspace_policies_select_own
  ON public.security_workspace_policies
  FOR SELECT TO authenticated
  USING (
    account_id = COALESCE(public.get_auth_account_id(), auth.uid())
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS security_workspace_policies_write_owner ON public.security_workspace_policies;
CREATE POLICY security_workspace_policies_write_owner
  ON public.security_workspace_policies
  FOR ALL TO authenticated
  USING (
    account_id = COALESCE(public.get_auth_account_id(), auth.uid())
    OR public.is_platform_admin()
  )
  WITH CHECK (
    account_id = COALESCE(public.get_auth_account_id(), auth.uid())
    OR public.is_platform_admin()
  );

-- 3. Expand staff_pin_lockouts for persistent cross-restart brute-force protection
ALTER TABLE public.staff_pin_lockouts
  ADD COLUMN IF NOT EXISTS terminal_id text NOT NULL DEFAULT 'terminal_default',
  ADD COLUMN IF NOT EXISTS staff_id uuid,
  ADD COLUMN IF NOT EXISTS failed_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS first_failed_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_failed_at timestamptz,
  ADD COLUMN IF NOT EXISTS locked_until timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_pin_lockouts_biz_terminal_active
  ON public.staff_pin_lockouts (business_id, terminal_id)
  WHERE deleted_at IS NULL;

ALTER TABLE public.staff_pin_lockouts ENABLE ROW LEVEL SECURITY;

-- Lockouts are managed exclusively by the server (service_role)
REVOKE INSERT, UPDATE, DELETE ON public.staff_pin_lockouts FROM anon, authenticated;

DROP POLICY IF EXISTS staff_pin_lockouts_select_own ON public.staff_pin_lockouts;
CREATE POLICY staff_pin_lockouts_select_own
  ON public.staff_pin_lockouts
  FOR SELECT TO authenticated
  USING (
    account_id = COALESCE(public.get_auth_account_id(), auth.uid())
    OR public.is_platform_admin()
  );

COMMIT;
