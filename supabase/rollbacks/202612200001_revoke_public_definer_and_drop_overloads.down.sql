-- Rollback for 202612200001_revoke_public_definer_and_drop_overloads.sql
-- Security hardening rollback: restore only if an urgent client compatibility
-- regression is confirmed. Re-applying prior migration SQL restores any
-- dropped obsolete overload bodies or pre-hardening get_effective_subscription.

BEGIN;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO PUBLIC, anon;

DO $$
BEGIN
  IF to_regprocedure('public.fn_enforce_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.fn_enforce_updated_at() RESET search_path;
  END IF;
  IF to_regprocedure('public.set_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.set_updated_at() RESET search_path;
  END IF;
  IF to_regprocedure('public.fn_set_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.fn_set_updated_at() RESET search_path;
  END IF;
END $$;

-- NOTE: Dropped overloads (generate_license_vouchers 4-arg,
-- check_account_license_entitlement 3-arg, redeem_license_voucher 2-arg)
-- and previous get_effective_subscription body can be restored from
-- supabase/migrations/202612180002_dynamic_licensing_and_staff_auth.sql.

COMMIT;
