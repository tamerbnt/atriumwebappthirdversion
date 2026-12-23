-- ============================================================================
-- Migration: 202612200006_indexes_constraints_types_and_triggers.sql
-- Phase B (6/6):
--   1. Non-negative CHECK constraints on gym_members (NOT VALID then guarded
--      VALIDATE so pre-existing dirty rows never abort rollout).
--   2. Safe guarded column type casts (pos_floor_tables.seats,
--      email_send_queue.max_attempts, card.template_version,
--      card.logo_has_transparency) + drop random UUID default on
--      email_owner_settings.owner_user_id.
--   3. Dynamic updated_at trigger sweep using public.fn_enforce_updated_at().
--   4. Guarded pg_cron schedule for prune_expired_rate_limits() ONLY when
--      pg_cron extension is enabled (live DB currently has pg_cron disabled).
--   5. Standard CREATE INDEX IF NOT EXISTS for staging/CI/fresh DBs.
--      NOTE: On live production tables, run scripts/db/concurrent_indexes_prod.sql
--      (outside a transaction) instead to avoid write locks.
-- Forward-only, idempotent.
-- ============================================================================

BEGIN;

-- 1. Non-negative CHECK constraints on gym_members (NOT VALID -> guarded VALIDATE)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'gym_members' AND column_name = 'balance'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'chk_gym_members_balance_non_neg'
    ) THEN
      ALTER TABLE public.gym_members
        ADD CONSTRAINT chk_gym_members_balance_non_neg
        CHECK (balance >= 0) NOT VALID;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.gym_members WHERE balance < 0) THEN
      ALTER TABLE public.gym_members VALIDATE CONSTRAINT chk_gym_members_balance_non_neg;
    ELSE
      RAISE NOTICE 'chk_gym_members_balance_non_neg added NOT VALID: negative rows exist in gym_members.balance.';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'gym_members' AND column_name = 'remaining_sessions'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'chk_gym_members_remaining_sessions_non_neg'
    ) THEN
      ALTER TABLE public.gym_members
        ADD CONSTRAINT chk_gym_members_remaining_sessions_non_neg
        CHECK (remaining_sessions IS NULL OR remaining_sessions >= 0) NOT VALID;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.gym_members WHERE remaining_sessions < 0) THEN
      ALTER TABLE public.gym_members VALIDATE CONSTRAINT chk_gym_members_remaining_sessions_non_neg;
    ELSE
      RAISE NOTICE 'chk_gym_members_remaining_sessions_non_neg added NOT VALID: negative rows exist in gym_members.remaining_sessions.';
    END IF;
  END IF;
END $$;

-- 2. Safe guarded column type casts + remove random UUID default on email_owner_settings
DO $$
DECLARE
  v_dirty bigint := 0;
BEGIN
  -- pos_floor_tables.seats: text -> integer
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'pos_floor_tables'
      AND column_name = 'seats' AND data_type = 'text'
  ) THEN
    SELECT count(*) INTO v_dirty
    FROM public.pos_floor_tables
    WHERE seats IS NOT NULL AND btrim(seats) <> '' AND btrim(seats) !~ '^[0-9]+$';

    IF v_dirty = 0 THEN
      ALTER TABLE public.pos_floor_tables
        ALTER COLUMN seats TYPE integer
        USING NULLIF(btrim(seats), '')::integer;
    ELSE
      RAISE NOTICE 'Skipped cast pos_floor_tables.seats -> integer: % dirty rows.', v_dirty;
    END IF;
  END IF;

  -- email_send_queue.max_attempts: text -> integer
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'email_send_queue'
      AND column_name = 'max_attempts' AND data_type = 'text'
  ) THEN
    SELECT count(*) INTO v_dirty
    FROM public.email_send_queue
    WHERE max_attempts IS NOT NULL AND btrim(max_attempts) <> '' AND btrim(max_attempts) !~ '^[0-9]+$';

    IF v_dirty = 0 THEN
      ALTER TABLE public.email_send_queue
        ALTER COLUMN max_attempts TYPE integer
        USING NULLIF(btrim(max_attempts), '')::integer;
    ELSE
      RAISE NOTICE 'Skipped cast email_send_queue.max_attempts -> integer: % dirty rows.', v_dirty;
    END IF;
  END IF;

  -- card.template_version: text -> integer
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'card'
      AND column_name = 'template_version' AND data_type = 'text'
  ) THEN
    SELECT count(*) INTO v_dirty
    FROM public.card
    WHERE template_version IS NOT NULL AND btrim(template_version) <> '' AND btrim(template_version) !~ '^[0-9]+$';

    IF v_dirty = 0 THEN
      ALTER TABLE public.card
        ALTER COLUMN template_version TYPE integer
        USING NULLIF(btrim(template_version), '')::integer;
    ELSE
      RAISE NOTICE 'Skipped cast card.template_version -> integer: % dirty rows.', v_dirty;
    END IF;
  END IF;

  -- card.logo_has_transparency: text -> boolean
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'card'
      AND column_name = 'logo_has_transparency' AND data_type = 'text'
  ) THEN
    SELECT count(*) INTO v_dirty
    FROM public.card
    WHERE logo_has_transparency IS NOT NULL
      AND lower(btrim(logo_has_transparency)) NOT IN ('', 'true', 'false', 't', 'f', '1', '0', 'yes', 'no');

    IF v_dirty = 0 THEN
      ALTER TABLE public.card
        ALTER COLUMN logo_has_transparency TYPE boolean
        USING CASE
          WHEN logo_has_transparency IS NULL OR btrim(logo_has_transparency) = '' THEN NULL
          WHEN lower(btrim(logo_has_transparency)) IN ('true', 't', '1', 'yes') THEN true
          ELSE false
        END;
    ELSE
      RAISE NOTICE 'Skipped cast card.logo_has_transparency -> boolean: % dirty rows.', v_dirty;
    END IF;
  END IF;

  -- email_owner_settings.owner_user_id: drop meaningless gen_random_uuid() default
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'email_owner_settings'
      AND column_name = 'owner_user_id'
  ) THEN
    ALTER TABLE public.email_owner_settings
      ALTER COLUMN owner_user_id DROP DEFAULT;
  END IF;
END $$;

-- 3. Dynamic sweep: add BEFORE UPDATE updated_at trigger on any public table missing one
DO $$
DECLARE
  r record;
  v_has_trig boolean;
BEGIN
  IF to_regprocedure('public.fn_enforce_updated_at()') IS NULL THEN
    RETURN;
  END IF;

  FOR r IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND t.table_type = 'BASE TABLE'
      AND c.column_name = 'updated_at'
      AND c.table_name NOT IN ('immutable_audit_logs')
    ORDER BY c.table_name
  LOOP
    SELECT EXISTS (
      SELECT 1
      FROM pg_trigger tg
      JOIN pg_class cl ON cl.oid = tg.tgrelid
      JOIN pg_namespace ns ON ns.oid = cl.relnamespace
      JOIN pg_proc pr ON pr.oid = tg.tgfoid
      WHERE ns.nspname = 'public'
        AND cl.relname = r.table_name
        AND NOT tg.tgisinternal
        AND pr.proname IN ('fn_enforce_updated_at', 'set_updated_at', 'fn_set_updated_at')
    ) INTO v_has_trig;

    IF NOT v_has_trig THEN
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_updated_at()',
        'trg_' || r.table_name || '_updated_at',
        r.table_name
      );
    END IF;
  END LOOP;
END $$;

-- 4. Guarded pg_cron schedule for prune_expired_rate_limits()
--    (Safe no-op when pg_cron is disabled, matching live DB state.)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND to_regprocedure('public.prune_expired_rate_limits(integer)') IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'atrium_prune_rate_limits_daily') THEN
      PERFORM cron.schedule(
        'atrium_prune_rate_limits_daily',
        '15 3 * * *',
        'SELECT public.prune_expired_rate_limits()'
      );
    END IF;
  ELSE
    RAISE NOTICE 'pg_cron extension not enabled; schedule prune_expired_rate_limits() via external cron/scheduler.';
  END IF;
END $$;

-- 5. Hot-path indexes (standard CREATE INDEX IF NOT EXISTS for fresh/staging DBs;
--    use scripts/db/concurrent_indexes_prod.sql outside a transaction on live prod).
DO $$
BEGIN
  IF to_regclass('public.card') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_card_token_hash_active
      ON public.card (token_hash)
      WHERE deleted_at IS NULL AND token_hash IS NOT NULL;
  END IF;

  IF to_regclass('public.card_event') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_card_event_card_id_at_desc
      ON public.card_event (card_id, at DESC);
  END IF;

  IF to_regclass('public.card_scan_logs') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_card_scan_logs_card_created_desc
      ON public.card_scan_logs (card_id, created_at DESC);
  END IF;

  IF to_regclass('public.gym_members') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_gym_members_business_phone_active
      ON public.gym_members (business_id, phone_number)
      WHERE deleted_at IS NULL AND phone_number IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_gym_members_scope_updated_desc
      ON public.gym_members (account_id, business_id, branch_id, updated_at DESC);
  END IF;

  IF to_regclass('public.immutable_audit_logs') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_immutable_audit_logs_account_occurred_desc
      ON public.immutable_audit_logs (account_id, occurred_at DESC, id DESC);
  END IF;

  IF to_regclass('public.journal_entries') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_journal_entries_scope_date_desc
      ON public.journal_entries (account_id, business_id, branch_id, entry_date DESC);
  END IF;

  IF to_regclass('public.journal_lines') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_journal_lines_entry_id
      ON public.journal_lines (journal_entry_id);
  END IF;

  IF to_regclass('public.email_send_queue') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_email_send_queue_status_date
      ON public.email_send_queue (status, scheduled_for_date);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'license_vouchers' AND column_name = 'code_hash'
  ) THEN
    CREATE INDEX IF NOT EXISTS idx_license_vouchers_code_hash
      ON public.license_vouchers (code_hash)
      WHERE code_hash IS NOT NULL;
  END IF;
END $$;

COMMIT;
