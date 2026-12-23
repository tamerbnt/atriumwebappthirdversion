-- Rollback for 202612200002_lock_audit_secrets_and_overrides.sql
-- Reverts immutability trigger and restores client write grants if required.
-- NOTE: Re-opening email_connections, email_owner_settings, immutable_audit_logs,
-- or security_workspace_policies writes weakens tenant security and should only
-- be executed temporarily during emergency recovery.

BEGIN;

DROP TRIGGER IF EXISTS trg_immutable_audit_logs_no_mutate ON public.immutable_audit_logs;
DROP FUNCTION IF EXISTS public.fn_block_audit_mutation();

DO $$
BEGIN
  IF to_regclass('public.immutable_audit_logs') IS NOT NULL THEN
    DROP POLICY IF EXISTS immutable_audit_logs_admin_select ON public.immutable_audit_logs;
  END IF;

  IF to_regclass('public.reward_ledger_entries') IS NOT NULL THEN
    GRANT INSERT ON TABLE public.reward_ledger_entries TO authenticated;
  END IF;

  IF to_regclass('public.security_workspace_policies') IS NOT NULL THEN
    DROP POLICY IF EXISTS security_workspace_policies_select_own ON public.security_workspace_policies;
  END IF;
END $$;

-- NOTE: Previous bodies of gym_record_check_in and record_crm_communication_attempt
-- are preserved in supabase/migrations/202612070001_squashed_baseline.sql.

COMMIT;
