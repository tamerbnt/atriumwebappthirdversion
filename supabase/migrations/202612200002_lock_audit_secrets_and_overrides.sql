-- ============================================================================
-- Migration: 202612200002_lock_audit_secrets_and_overrides.sql
-- Phase B (2/6): Make audit logs strictly append-only, lock reward ledger
-- direct inserts (Phase A routed callers to RPCs), lock server-only email
-- tables, restrict security_workspace_policies writes to service_role,
-- harden gym_record_check_in override checks, and validate CRM party tenant.
-- Forward-only, idempotent.
-- ============================================================================

BEGIN;

-- 1. immutable_audit_logs: strictly append-only + admin/owner SELECT only
DO $$
BEGIN
  IF to_regclass('public.immutable_audit_logs') IS NOT NULL THEN
    ALTER TABLE public.immutable_audit_logs ENABLE ROW LEVEL SECURITY;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.immutable_audit_logs FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON TABLE public.immutable_audit_logs TO authenticated;
    GRANT ALL ON TABLE public.immutable_audit_logs TO service_role;

    DROP POLICY IF EXISTS immutable_audit_logs_admin_select ON public.immutable_audit_logs;
    CREATE POLICY immutable_audit_logs_admin_select
      ON public.immutable_audit_logs
      FOR SELECT TO authenticated
      USING (
        (account_id = (SELECT public.get_auth_account_id()) AND (SELECT public.is_tenant_admin()))
        OR (SELECT public.is_platform_admin())
      );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_block_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'AUDIT_LOG_IMMUTABLE' USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_audit_logs_no_mutate ON public.immutable_audit_logs;
CREATE TRIGGER trg_immutable_audit_logs_no_mutate
  BEFORE UPDATE OR DELETE ON public.immutable_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.fn_block_audit_mutation();

-- 2. reward_ledger_entries: revoke direct client INSERT (Phase A moved all 6 callers to RPCs)
DO $$
BEGIN
  IF to_regclass('public.reward_ledger_entries') IS NOT NULL THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.reward_ledger_entries FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON TABLE public.reward_ledger_entries TO authenticated;
    GRANT ALL ON TABLE public.reward_ledger_entries TO service_role;
  END IF;
END $$;

-- 3. Server-only email tables (verified 0 client references outside src/server/emailService.ts)
DO $$
BEGIN
  IF to_regclass('public.email_connections') IS NOT NULL THEN
    ALTER TABLE public.email_connections ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.email_connections FROM PUBLIC, anon, authenticated;
    GRANT ALL ON TABLE public.email_connections TO service_role;
  END IF;
  IF to_regclass('public.email_owner_settings') IS NOT NULL THEN
    ALTER TABLE public.email_owner_settings ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.email_owner_settings FROM PUBLIC, anon, authenticated;
    GRANT ALL ON TABLE public.email_owner_settings TO service_role;
  END IF;
END $$;

-- 4. security_workspace_policies: keep 202612180007 non-partial UNIQUE constraint
--    (for mfaService onConflict: 'business_id') and restrict writes strictly to service_role.
DO $$
BEGIN
  IF to_regclass('public.security_workspace_policies') IS NOT NULL THEN
    ALTER TABLE public.security_workspace_policies ENABLE ROW LEVEL SECURITY;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.security_workspace_policies FROM PUBLIC, anon, authenticated;

    DROP POLICY IF EXISTS security_workspace_policies_write_owner ON public.security_workspace_policies;
    DROP POLICY IF EXISTS security_workspace_policies_select_own ON public.security_workspace_policies;

    CREATE POLICY security_workspace_policies_select_own
      ON public.security_workspace_policies
      FOR SELECT TO authenticated
      USING (
        account_id = (SELECT COALESCE(public.get_auth_account_id(), auth.uid()))
        OR (SELECT public.is_platform_admin())
      );

    REVOKE SELECT (
      owner_2fa_secret_encrypted,
      owner_2fa_pending_secret_encrypted,
      owner_2fa_pending_expires_at,
      owner_2fa_recovery_hashes
    ) ON TABLE public.security_workspace_policies FROM PUBLIC, anon, authenticated;

    GRANT ALL ON TABLE public.security_workspace_policies TO service_role;
  END IF;
END $$;

-- 5. gym_record_check_in: enforce verified owner/manager role for overrides
--    (supports NULL p_override_by_staff_id when owner authenticates via auth.uid()).
CREATE OR REPLACE FUNCTION public.gym_record_check_in(
  p_branch_id uuid,
  p_member_id uuid,
  p_method text DEFAULT 'nfc'::text,
  p_device_id text DEFAULT NULL::text,
  p_check_in_id uuid DEFAULT NULL::uuid,
  p_duplicate_window_minutes integer DEFAULT 5,
  p_override_by_staff_id uuid DEFAULT NULL::uuid,
  p_override_reason text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_member record;
  v_existing record;
  v_dup record;
  v_status text := 'granted';
  v_new_sessions int;
  v_checkin_id uuid;
  v_method text;
  v_staff_id uuid;
  v_has_override boolean := false;
  v_override_reason text := NULLIF(btrim(COALESCE(p_override_reason, '')), '');
  v_override_authorized boolean := false;
BEGIN
  IF NOT public.can_access_branch(p_branch_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'BRANCH_ACCESS_DENIED');
  END IF;

  IF p_check_in_id IS NOT NULL THEN
    SELECT id, status, remaining_sessions_after
      INTO v_existing
    FROM public.gym_check_ins
    WHERE id = p_check_in_id
      AND branch_id = p_branch_id
      AND deleted_at IS NULL
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'success', (v_existing.status = 'granted'),
        'status', v_existing.status,
        'checkInId', v_existing.id,
        'remainingSessions', v_existing.remaining_sessions_after,
        'idempotentReplay', true
      );
    END IF;
  END IF;

  SELECT * INTO v_member
  FROM public.gym_members
  WHERE id = p_member_id
    AND branch_id = p_branch_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'MEMBER_NOT_FOUND');
  END IF;

  v_method := CASE
    WHEN COALESCE(p_method, 'nfc') IN ('nfc', 'rfid', 'qr', 'manual', 'turnstile')
      THEN COALESCE(p_method, 'nfc')
    ELSE 'nfc'
  END;

  IF v_override_reason IS NOT NULL THEN
    IF p_override_by_staff_id IS NULL THEN
      v_override_authorized := public.is_tenant_owner();
    ELSE
      SELECT EXISTS (
        SELECT 1 FROM public.staff s
        WHERE s.id = p_override_by_staff_id
          AND s.account_id = v_member.account_id
          AND s.is_active = true
          AND s.deleted_at IS NULL
          AND lower(COALESCE(s.role, '')) IN ('owner', 'agency_director', 'admin', 'manager', 'branch_manager', 'director')
      ) INTO v_override_authorized;
    END IF;

    IF NOT v_override_authorized THEN
      RETURN jsonb_build_object('success', false, 'error', 'OVERRIDE_MANAGER_REQUIRED');
    END IF;
    v_has_override := true;
  END IF;

  IF COALESCE(p_duplicate_window_minutes, 0) > 0 AND NOT v_has_override THEN
    SELECT id, checked_in_at
      INTO v_dup
    FROM public.gym_check_ins
    WHERE branch_id = p_branch_id
      AND member_id = p_member_id
      AND status = 'granted'
      AND deleted_at IS NULL
      AND checked_in_at >= now() - make_interval(mins => p_duplicate_window_minutes)
    ORDER BY checked_in_at DESC
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'success', false,
        'status', 'denied_duplicate',
        'error', 'DUPLICATE_CHECK_IN',
        'remainingSessions', v_member.remaining_sessions
      );
    END IF;
  END IF;

  IF v_member.status = 'Banned' THEN
    v_status := 'denied_frozen';
  ELSIF NOT v_has_override THEN
    IF v_member.status IN ('Suspended', 'Frozen') THEN
      v_status := 'denied_frozen';
    ELSIF v_member.status = 'Expired'
       OR (v_member.expiration_date IS NOT NULL AND v_member.expiration_date < CURRENT_DATE) THEN
      v_status := 'denied_expired';
    ELSIF v_member.remaining_sessions IS NOT NULL AND v_member.remaining_sessions <= 0 THEN
      v_status := 'denied_quota';
    END IF;
  END IF;

  v_new_sessions := v_member.remaining_sessions;
  IF v_status = 'granted' AND v_member.remaining_sessions IS NOT NULL AND v_member.remaining_sessions > 0 THEN
    v_new_sessions := GREATEST(0, v_member.remaining_sessions - 1);
    UPDATE public.gym_members
    SET remaining_sessions = v_new_sessions,
        status = CASE WHEN v_new_sessions = 0 THEN 'Expired' ELSE status END,
        updated_at = now()
    WHERE id = v_member.id;
  END IF;

  v_staff_id := COALESCE(public.get_auth_staff_id(), p_override_by_staff_id);

  INSERT INTO public.gym_check_ins (
    id, account_id, business_id, branch_id, staff_id, device_id,
    member_id, member_name, method, status, remaining_sessions_after,
    override_by_staff_id, override_reason
  ) VALUES (
    COALESCE(p_check_in_id, gen_random_uuid()),
    v_member.account_id, v_member.business_id, v_member.branch_id, v_staff_id, p_device_id,
    v_member.id, v_member.full_name, v_method, v_status, v_new_sessions,
    CASE WHEN v_has_override THEN COALESCE(p_override_by_staff_id, public.get_auth_staff_id()) ELSE NULL END,
    CASE WHEN v_has_override THEN v_override_reason ELSE NULL END
  )
  RETURNING id INTO v_checkin_id;

  RETURN jsonb_build_object(
    'success', (v_status = 'granted'),
    'status', v_status,
    'checkInId', v_checkin_id,
    'remainingSessions', v_new_sessions
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.gym_record_check_in(uuid, uuid, text, text, uuid, integer, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gym_record_check_in(uuid, uuid, text, text, uuid, integer, uuid, text) TO authenticated, service_role;

-- 6. record_crm_communication_attempt: verify p_party_id belongs to p_business_id
CREATE OR REPLACE FUNCTION public.record_crm_communication_attempt(
  p_log_id uuid, p_business_id uuid, p_branch_id uuid DEFAULT NULL, p_party_id uuid DEFAULT NULL,
  p_template_id uuid DEFAULT NULL, p_channel text DEFAULT 'whatsapp', p_recipient_address text DEFAULT NULL,
  p_language text DEFAULT 'fr', p_subject text DEFAULT NULL, p_rendered_body text DEFAULT '',
  p_missing_variables text[] DEFAULT ARRAY[]::text[], p_requested_status text DEFAULT 'queued',
  p_provider_name text DEFAULT NULL, p_error_code text DEFAULT NULL, p_error_message text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_acc uuid := public.get_auth_account_id();
  v_id uuid := COALESCE(p_log_id, gen_random_uuid());
  v_status text := COALESCE(p_requested_status, 'queued');
  v_opt_out boolean := false;
BEGIN
  IF v_acc IS NULL OR NOT public.can_access_business(p_business_id) THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF p_party_id IS NOT NULL THEN
    SELECT COALESCE(opt_out_all, false) INTO v_opt_out
    FROM public.crm_parties
    WHERE id = p_party_id
      AND business_id = p_business_id
      AND account_id = v_acc
      AND deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'PARTY_TENANT_MISMATCH' USING ERRCODE = '42501';
    END IF;
    IF v_opt_out THEN v_status := 'blocked_opt_out'; END IF;
  END IF;

  IF array_length(COALESCE(p_missing_variables, ARRAY[]::text[]), 1) IS NOT NULL AND v_status = 'sent' THEN
    v_status := 'failed_missing_vars';
  END IF;

  INSERT INTO public.crm_communication_logs (
    id, account_id, business_id, branch_id, party_id, template_id, channel, recipient_address,
    language, subject, rendered_body, missing_variables, status, provider_name, error_code, error_message,
    sent_at, created_at, updated_at
  ) VALUES (
    v_id, v_acc, p_business_id, p_branch_id, p_party_id, p_template_id, p_channel, p_recipient_address,
    COALESCE(p_language, 'fr'), p_subject, p_rendered_body, COALESCE(p_missing_variables, ARRAY[]::text[]),
    v_status, p_provider_name, p_error_code, p_error_message,
    CASE WHEN v_status = 'sent' THEN now() END, now(), now()
  ) ON CONFLICT (id) DO UPDATE SET
    status = EXCLUDED.status,
    error_code = EXCLUDED.error_code,
    error_message = EXCLUDED.error_message,
    updated_at = now()
  WHERE public.crm_communication_logs.account_id = v_acc
    AND public.crm_communication_logs.business_id = p_business_id;

  RETURN jsonb_build_object('id', v_id, 'status', v_status);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_crm_communication_attempt(uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text[], text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_crm_communication_attempt(uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text[], text, text, text, text) TO authenticated, service_role;

COMMIT;
