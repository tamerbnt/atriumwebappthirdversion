-- Rollback for 202612200006_indexes_constraints_types_and_triggers.sql

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.gym_members') IS NOT NULL THEN
    ALTER TABLE public.gym_members DROP CONSTRAINT IF EXISTS chk_gym_members_balance_non_neg;
    ALTER TABLE public.gym_members DROP CONSTRAINT IF EXISTS chk_gym_members_remaining_sessions_non_neg;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('atrium_prune_rate_limits_daily')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'atrium_prune_rate_limits_daily');
  END IF;
END $$;

DROP INDEX IF EXISTS public.idx_card_token_hash_active;
DROP INDEX IF EXISTS public.idx_card_event_card_id_at_desc;
DROP INDEX IF EXISTS public.idx_card_scan_logs_card_created_desc;
DROP INDEX IF EXISTS public.idx_gym_members_business_phone_active;
DROP INDEX IF EXISTS public.idx_gym_members_scope_updated_desc;
DROP INDEX IF EXISTS public.idx_immutable_audit_logs_account_occurred_desc;
DROP INDEX IF EXISTS public.idx_journal_entries_scope_date_desc;
DROP INDEX IF EXISTS public.idx_journal_lines_entry_id;
DROP INDEX IF EXISTS public.idx_email_send_queue_status_date;
DROP INDEX IF EXISTS public.idx_license_vouchers_code_hash;

-- NOTE: Type casts (integer/boolean) are safe forward improvements and are
-- intentionally not reverted to untyped text.

COMMIT;
