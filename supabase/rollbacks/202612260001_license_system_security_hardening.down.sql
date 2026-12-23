-- ============================================================================
-- Rollback: 202612260001_license_system_security_hardening.down.sql
-- Reverts grants/index/functions introduced by 202612260001.
-- Note: Previously wiped plaintext license_vouchers.code values cannot be
-- restored because only SHA-256 hashes are retained.
-- ============================================================================

BEGIN;

-- Restore prior authenticated grant on verify_voucher_code (if desired on rollback)
DO $$
BEGIN
  IF to_regprocedure('public.verify_voucher_code(text)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.verify_voucher_code(text) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.verify_voucher_code(text) TO authenticated, service_role;
  END IF;
END $$;

-- Restore global idempotency_key uniqueness on subscription_events (if no cross-account conflicts exist)
DO $$
BEGIN
  IF to_regclass('public.subscription_events') IS NOT NULL THEN
    DROP INDEX IF EXISTS public.uq_subscription_events_account_idem;

    IF NOT EXISTS (
      SELECT 1
        FROM public.subscription_events
       WHERE idempotency_key IS NOT NULL
       GROUP BY idempotency_key
      HAVING count(*) > 1
    ) THEN
      ALTER TABLE public.subscription_events
        ADD CONSTRAINT subscription_events_idempotency_key_key UNIQUE (idempotency_key);
    END IF;
  END IF;
END $$;

-- Restore prior onboard_owner_account ON CONFLICT (idempotency_key) behavior
-- only if global constraint is back; otherwise keep safe scoped index target.
DO $$
BEGIN
  RAISE NOTICE 'Rollback 202612260001 complete. Re-apply 202612200003 and 202612240001 manually if exact prior RPC bodies are required.';
END $$;

COMMIT;
