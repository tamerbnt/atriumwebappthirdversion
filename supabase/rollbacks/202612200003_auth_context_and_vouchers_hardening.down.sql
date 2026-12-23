-- Rollback for 202612200003_auth_context_and_vouchers_hardening.sql
-- NOTE: Plaintext voucher codes stored as NULL cannot be reconstructed from SHA-256
-- code_hash; therefore setting code NOT NULL is intentionally omitted when NULL rows exist.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.staff_branch_assignments') IS NOT NULL THEN
    ALTER TABLE public.staff_branch_assignments
      DROP CONSTRAINT IF EXISTS chk_sba_no_owner_escalation;
  END IF;

  IF to_regclass('public.card') IS NOT NULL THEN
    GRANT INSERT, UPDATE, DELETE ON TABLE public.card TO authenticated;
  END IF;

  IF to_regclass('public.card_event') IS NOT NULL THEN
    GRANT INSERT, UPDATE, DELETE ON TABLE public.card_event TO authenticated;
  END IF;
END $$;

DROP FUNCTION IF EXISTS public.record_card_checkin_with_cooldown(uuid, uuid, uuid, uuid, text, integer);

-- NOTE: Restore prior fn_guard_voucher_lifetime_allowed, generate_license_vouchers,
-- and redeem_license_voucher definitions from 202612180002_dynamic_licensing_and_staff_auth.sql
-- only if reverting voucher hashing format.

COMMIT;
