-- ============================================================================
-- Migration: 202612200003_auth_context_and_vouchers_hardening.sql
-- Phase B (3/6): Block owner escalation via staff_branch_assignments.role,
-- upgrade license_vouchers to 128-bit entropy & hash-only redemption (guarding
-- trigger when code IS NULL), add atomic record_card_checkin_with_cooldown RPC,
-- and lock direct client writes on public.card & public.card_event.
-- Forward-only, idempotent.
-- ============================================================================

BEGIN;

-- 1. Block owner/agency_director escalation in staff_branch_assignments.role
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'staff_branch_assignments'
      AND column_name = 'role'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.staff_branch_assignments
      WHERE lower(COALESCE(role, '')) IN ('owner', 'agency_director')
    ) THEN
      ALTER TABLE public.staff_branch_assignments
        DROP CONSTRAINT IF EXISTS chk_sba_no_owner_escalation;
      ALTER TABLE public.staff_branch_assignments
        ADD CONSTRAINT chk_sba_no_owner_escalation
        CHECK (role IS NULL OR lower(role) NOT IN ('owner', 'agency_director'));
    ELSE
      RAISE NOTICE 'Skipped chk_sba_no_owner_escalation: existing rows have owner/agency_director role. Clean live data first.';
    END IF;
  END IF;
END $$;

-- 2. Backfill missing license_vouchers.code_hash and guard trigger for hash-only inserts
DO $$
BEGIN
  IF to_regclass('public.license_vouchers') IS NOT NULL THEN
    ALTER TABLE public.license_vouchers
      ADD COLUMN IF NOT EXISTS code_hash text;

    ALTER TABLE public.license_vouchers ALTER COLUMN code DROP NOT NULL;

    UPDATE public.license_vouchers
       SET code_hash = encode(digest(upper(trim(code)), 'sha256'), 'hex')
     WHERE (code_hash IS NULL OR btrim(code_hash) = '')
       AND code IS NOT NULL;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_guard_voucher_lifetime_allowed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $$
DECLARE
  v_allowed boolean;
BEGIN
  IF NEW.billing_cycle = 'lifetime' OR NEW.duration_months = -1 THEN
    SELECT lifetime_allowed INTO v_allowed
    FROM public.subscription_plans
    WHERE id = NEW.plan_id
    LIMIT 1;
    IF NOT COALESCE(v_allowed, false) THEN
      RAISE EXCEPTION 'LIFETIME_NOT_ALLOWED_FOR_PLAN' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- Only hash NEW.code when plaintext code is explicitly supplied; preserve hash-only inserts.
  IF NEW.code IS NOT NULL AND btrim(NEW.code) <> '' THEN
    NEW.code_hash := encode(digest(upper(trim(NEW.code)), 'sha256'), 'hex');
  END IF;

  IF NEW.code_hash IS NULL OR btrim(NEW.code_hash) = '' THEN
    RAISE EXCEPTION 'VOUCHER_CODE_HASH_REQUIRED' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

-- 3. Upgrade generate_license_vouchers to 128-bit cryptographic randomness & hash-only storage
CREATE OR REPLACE FUNCTION public.generate_license_vouchers(
  p_tier_rank integer,
  p_count integer DEFAULT 1,
  p_admin_secret text DEFAULT NULL::text,
  p_notes text DEFAULT NULL::text,
  p_billing_cycle text DEFAULT 'lifetime',
  p_duration_months integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_expected_secret text := NULLIF(current_setting('app.admin_secret', true), '');
  v_caller_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_plan record;
  v_cycle text := lower(trim(COALESCE(p_billing_cycle, 'lifetime')));
  v_cycle_tok text;
  v_plan_code text;
  v_duration int;
  v_batch_id uuid := gen_random_uuid();
  v_hex text;
  v_code text;
  v_code_hash text;
  v_codes text[] := '{}';
  i integer;
BEGIN
  IF v_caller_role <> 'service_role' AND NOT public.is_platform_admin() AND (
    v_expected_secret IS NULL OR p_admin_secret IS DISTINCT FROM v_expected_secret
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED_ADMIN_OPERATION');
  END IF;

  IF v_cycle NOT IN ('monthly', 'yearly', 'lifetime') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_BILLING_CYCLE');
  END IF;

  SELECT * INTO v_plan FROM public.subscription_plans
  WHERE tier_rank = p_tier_rank AND is_active = true
  ORDER BY sort_order ASC LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_TIER_RANK');
  END IF;

  IF v_cycle = 'lifetime' AND NOT COALESCE(v_plan.lifetime_allowed, false) THEN
    RETURN jsonb_build_object('success', false, 'error', 'LIFETIME_NOT_ALLOWED_FOR_PLAN');
  END IF;

  v_duration := CASE
    WHEN v_cycle = 'lifetime' THEN -1
    WHEN p_duration_months IS NOT NULL AND p_duration_months > 0 THEN p_duration_months
    WHEN v_cycle = 'yearly' THEN 12
    ELSE 1
  END;

  v_plan_code := upper(COALESCE(v_plan.code, 'PLAN'));
  v_cycle_tok := CASE v_cycle WHEN 'monthly' THEN 'MO' WHEN 'yearly' THEN 'YR' ELSE 'LIFE' END;

  FOR i IN 1..GREATEST(1, LEAST(p_count, 500)) LOOP
    v_hex := upper(encode(gen_random_bytes(16), 'hex')); -- 128-bit entropy (32 hex chars)
    v_code := 'ATR-' || v_plan_code || '-' || v_cycle_tok || '-'
      || substr(v_hex, 1, 8) || '-' || substr(v_hex, 9, 8) || '-'
      || substr(v_hex, 17, 8) || '-' || substr(v_hex, 25, 8);
    v_code_hash := encode(digest(upper(v_code), 'sha256'), 'hex');

    WHILE EXISTS (SELECT 1 FROM public.license_vouchers WHERE code_hash = v_code_hash) LOOP
      v_hex := upper(encode(gen_random_bytes(16), 'hex'));
      v_code := 'ATR-' || v_plan_code || '-' || v_cycle_tok || '-'
        || substr(v_hex, 1, 8) || '-' || substr(v_hex, 9, 8) || '-'
        || substr(v_hex, 17, 8) || '-' || substr(v_hex, 25, 8);
      v_code_hash := encode(digest(upper(v_code), 'sha256'), 'hex');
    END LOOP;

    -- Store hash only (plaintext code is returned once to the caller and never persisted)
    INSERT INTO public.license_vouchers (
      code, code_hash, plan_id, billing_cycle, duration_months, is_redeemed, status, batch_id, created_by_note
    ) VALUES (
      NULL, v_code_hash,
      v_plan.id, v_cycle, v_duration, false, 'available', v_batch_id, p_notes
    );
    v_codes := array_append(v_codes, v_code);
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'batch_id', v_batch_id,
    'plan_code', v_plan.code,
    'plan_name', v_plan.name,
    'billing_cycle', v_cycle,
    'duration_months', v_duration,
    'tier_rank', p_tier_rank,
    'count', array_length(v_codes, 1),
    'codes', to_jsonb(v_codes)
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.generate_license_vouchers(integer, integer, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_license_vouchers(integer, integer, text, text, text, integer) TO service_role;

-- 4. Update redeem_license_voucher to look up strictly on SHA-256 code_hash
CREATE OR REPLACE FUNCTION public.redeem_license_voucher(
  p_account_id uuid,
  p_voucher_code text,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_now timestamptz := now();
  v_auth_acc uuid := public.get_auth_account_id();
  v_caller_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_code_norm text := upper(trim(COALESCE(p_voucher_code, '')));
  v_code_hash text := encode(digest(upper(trim(COALESCE(p_voucher_code, ''))), 'sha256'), 'hex');
  v_suffix text := right(upper(trim(COALESCE(p_voucher_code, ''))), 4);
  v_failures int := 0;
  v_voucher record;
  v_plan record;
  v_existing record;
  v_has_existing boolean := false;
  v_existing_rank int := -1;
  v_is_lifetime boolean;
  v_cycle text;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_anchor_day smallint;
  v_event_type text;
  v_idem text := COALESCE(NULLIF(trim(COALESCE(p_idempotency_key, '')), ''), 'voucher:' || p_account_id::text || ':' || v_code_hash);
BEGIN
  IF v_caller_role <> 'service_role' AND (
    v_auth_acc IS NULL OR v_auth_acc <> p_account_id OR NOT public.is_tenant_owner()
  ) THEN
    RETURN jsonb_build_object('success', false, 'code', 'OWNER_REQUIRED', 'message', 'Only the business owner can redeem license vouchers.');
  END IF;

  IF v_code_norm = '' THEN
    RETURN jsonb_build_object('success', false, 'code', 'EMPTY_CODE', 'message', 'Voucher code is required.');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || p_account_id::text));
  PERFORM pg_advisory_xact_lock(hashtext('voucher:' || p_account_id::text));

  IF EXISTS (SELECT 1 FROM public.subscription_events WHERE idempotency_key = v_idem AND account_id = p_account_id) THEN
    RETURN jsonb_build_object(
      'success', true,
      'idempotent_replay', true,
      'effective_subscription', public.get_effective_subscription(p_account_id, NULL),
      'message', 'License already activated for this request.'
    );
  END IF;

  SELECT count(*)::int INTO v_failures
  FROM public.voucher_redemption_attempts
  WHERE (account_id = p_account_id OR (auth.uid() IS NOT NULL AND attempted_by_user_id = auth.uid()))
    AND succeeded = false
    AND attempted_at >= v_now - interval '15 minutes';
  IF v_failures >= 10 THEN
    RETURN jsonb_build_object('success', false, 'code', 'VOUCHER_RATE_LIMITED', 'message', 'Too many failed attempts. Please wait 15 minutes.');
  END IF;

  SELECT * INTO v_voucher
  FROM public.license_vouchers
  WHERE code_hash = v_code_hash
  FOR UPDATE;

  IF NOT FOUND
     OR v_voucher.is_redeemed = true
     OR v_voucher.status <> 'available'
     OR v_voucher.revoked_at IS NOT NULL
     OR (v_voucher.expires_at IS NOT NULL AND v_voucher.expires_at < v_now) THEN
    INSERT INTO public.voucher_redemption_attempts (
      account_id, attempted_by_user_id, voucher_code_hash, voucher_suffix, succeeded, failure_reason, attempted_at
    ) VALUES (
      p_account_id, auth.uid(), v_code_hash, v_suffix, false,
      CASE
        WHEN NOT FOUND THEN 'NOT_FOUND'
        WHEN v_voucher.is_redeemed OR v_voucher.status = 'redeemed' THEN 'ALREADY_REDEEMED'
        WHEN v_voucher.revoked_at IS NOT NULL OR v_voucher.status = 'revoked' THEN 'REVOKED'
        ELSE 'EXPIRED_KEY'
      END,
      v_now
    );
    RETURN jsonb_build_object('success', false, 'code', 'INVALID_OR_REDEEMED', 'message', 'Invalid, expired, revoked, or already redeemed voucher code.');
  END IF;

  IF v_voucher.duration_months IS NULL OR v_voucher.duration_months = 0 OR v_voucher.duration_months < -1 THEN
    RETURN jsonb_build_object('success', false, 'code', 'MISCONFIGURED_VOUCHER', 'message', 'Voucher duration is invalid.');
  END IF;

  SELECT * INTO v_plan FROM public.subscription_plans WHERE id = v_voucher.plan_id LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'code', 'PLAN_MISSING', 'message', 'Plan configuration missing for voucher.');
  END IF;

  v_is_lifetime := (v_voucher.billing_cycle = 'lifetime' OR v_voucher.duration_months = -1);
  IF v_is_lifetime AND NOT COALESCE(v_plan.lifetime_allowed, false) THEN
    RETURN jsonb_build_object('success', false, 'code', 'LIFETIME_NOT_ALLOWED', 'message', 'Lifetime licensing is not offered for this plan.');
  END IF;
  v_cycle := CASE WHEN v_is_lifetime THEN 'lifetime' ELSE COALESCE(v_voucher.billing_cycle, CASE WHEN v_voucher.duration_months >= 12 THEN 'yearly' ELSE 'monthly' END) END;

  SELECT s.*, p.sort_order AS cur_sort_order
  INTO v_existing
  FROM public.account_subscriptions s
  JOIN public.subscription_plans p ON p.id = s.plan_id
  WHERE s.account_id = p_account_id
  FOR UPDATE;
  v_has_existing := FOUND;

  IF v_has_existing THEN
    v_existing_rank := COALESCE(v_existing.cur_sort_order, 0);
    IF v_existing.status IN ('active', 'grace_period') AND v_existing.billing_cycle <> 'free' THEN
      IF v_plan.sort_order < v_existing_rank AND (v_existing.is_lifetime OR COALESCE(v_existing.current_period_end, v_now) > v_now) THEN
        RETURN jsonb_build_object('success', false, 'code', 'DOWNGRADE_BLOCKED', 'message', 'Cannot redeem a lower-tier voucher while a higher plan is active.');
      END IF;
      IF v_existing.is_lifetime AND NOT v_is_lifetime AND v_plan.sort_order <= v_existing_rank THEN
        RETURN jsonb_build_object('success', false, 'code', 'LIFETIME_ACTIVE', 'message', 'Account already has an active lifetime license for this tier.');
      END IF;
    END IF;
  END IF;

  IF v_is_lifetime THEN
    v_period_start := v_now;
    v_period_end := NULL;
    v_anchor_day := NULL;
  ELSIF v_has_existing AND v_existing.plan_id = v_voucher.plan_id AND v_existing.status IN ('active', 'grace_period') AND v_existing.current_period_end IS NOT NULL THEN
    v_anchor_day := COALESCE(v_existing.period_anchor_day, EXTRACT(DAY FROM v_existing.current_period_end AT TIME ZONE 'UTC')::smallint);
    v_period_start := COALESCE(v_existing.current_period_start, v_now);
    v_period_end := public.add_anchored_months(GREATEST(v_existing.current_period_end, v_now), v_voucher.duration_months, v_anchor_day);
  ELSE
    v_anchor_day := EXTRACT(DAY FROM v_now AT TIME ZONE 'UTC')::smallint;
    v_period_start := v_now;
    v_period_end := public.add_anchored_months(v_now, v_voucher.duration_months, v_anchor_day);
  END IF;

  v_event_type := CASE
    WHEN NOT v_has_existing OR v_existing.billing_cycle IN ('free', 'trial') THEN 'voucher_redeemed'
    WHEN v_existing.plan_id = v_voucher.plan_id THEN 'renewed'
    WHEN v_plan.sort_order > v_existing_rank THEN 'upgraded'
    ELSE 'voucher_redeemed'
  END;

  UPDATE public.license_vouchers
  SET is_redeemed = true,
      status = 'redeemed',
      redeemed_at = v_now,
      redeemed_by_account_id = p_account_id,
      redeemed_by = p_account_id
  WHERE id = v_voucher.id;

  INSERT INTO public.account_subscriptions (
    account_id, plan_id, status, billing_cycle, is_lifetime,
    trial_ends_at, grace_started_at, grace_ends_at,
    current_period_start, current_period_end, period_anchor_day,
    activated_by_voucher, last_verified_at, created_at, updated_at
  ) VALUES (
    p_account_id, v_plan.id, 'active', v_cycle, v_is_lifetime,
    NULL, NULL, NULL,
    v_period_start, v_period_end, v_anchor_day,
    v_voucher.id, v_now, v_now, v_now
  )
  ON CONFLICT (account_id) DO UPDATE SET
    plan_id = EXCLUDED.plan_id,
    status = 'active',
    billing_cycle = EXCLUDED.billing_cycle,
    is_lifetime = EXCLUDED.is_lifetime,
    trial_ends_at = NULL,
    grace_started_at = NULL,
    grace_ends_at = NULL,
    current_period_start = EXCLUDED.current_period_start,
    current_period_end = EXCLUDED.current_period_end,
    period_anchor_day = EXCLUDED.period_anchor_day,
    activated_by_voucher = EXCLUDED.activated_by_voucher,
    last_verified_at = v_now,
    pending_plan_id = NULL,
    pending_billing_cycle = NULL,
    pending_effective_at = NULL,
    updated_at = v_now;

  INSERT INTO public.subscription_events (
    account_id, actor_user_id, source, event_type,
    from_plan_id, to_plan_id, from_status, to_status,
    billing_cycle, voucher_id, period_start, period_end,
    idempotency_key, metadata
  ) VALUES (
    p_account_id, auth.uid(), 'voucher', v_event_type,
    CASE WHEN v_has_existing THEN v_existing.plan_id ELSE NULL END, v_voucher.plan_id,
    CASE WHEN v_has_existing THEN v_existing.status ELSE NULL END, 'active',
    v_cycle, v_voucher.id, v_period_start, v_period_end,
    v_idem, jsonb_build_object('duration_months', v_voucher.duration_months, 'voucher_suffix', v_suffix)
  );

  INSERT INTO public.voucher_redemption_attempts (
    account_id, attempted_by_user_id, voucher_code_hash, voucher_suffix, succeeded, failure_reason, attempted_at
  ) VALUES (
    p_account_id, auth.uid(), v_code_hash, v_suffix, true, NULL, v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'event_type', v_event_type,
    'effective_subscription', public.get_effective_subscription(p_account_id, NULL),
    'message', 'License activated successfully.'
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.redeem_license_voucher(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_license_voucher(uuid, text, text) TO authenticated, service_role;

-- 5. Atomic card check-in with row-locked 60s cooldown (service_role only)
CREATE OR REPLACE FUNCTION public.record_card_checkin_with_cooldown(
  p_card_id uuid,
  p_business_id uuid,
  p_branch_id uuid DEFAULT NULL,
  p_staff_id uuid DEFAULT NULL,
  p_scan_channel text DEFAULT 'qr',
  p_cooldown_seconds integer DEFAULT 60
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_now timestamptz := now();
  v_cooldown int := GREATEST(1, LEAST(COALESCE(p_cooldown_seconds, 60), 3600));
  v_card record;
  v_last_at timestamptz;
  v_wait int;
BEGIN
  SELECT id, account_id, business_id, status
    INTO v_card
  FROM public.card
  WHERE id = p_card_id
    AND business_id = p_business_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('allowed', false, 'blocked', false, 'waitSeconds', 0, 'reason', 'CARD_NOT_FOUND');
  END IF;

  IF lower(COALESCE(v_card.status, 'active')) IN ('revoked', 'lost') THEN
    RETURN jsonb_build_object('allowed', false, 'blocked', false, 'waitSeconds', 0, 'reason', 'CARD_REVOKED');
  END IF;

  SELECT created_at
    INTO v_last_at
  FROM public.card_scan_logs
  WHERE card_id = p_card_id::text
    AND is_checkin = true
    AND scan_result = 'valid'
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_last_at IS NOT NULL AND v_last_at > v_now - make_interval(secs => v_cooldown) THEN
    v_wait := GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_last_at + make_interval(secs => v_cooldown)) - v_now)))::int);
    INSERT INTO public.card_scan_logs (
      account_id, business_id, branch_id, card_id, staff_id, scan_channel, scan_result, is_checkin, created_at, updated_at
    ) VALUES (
      v_card.account_id, v_card.business_id, p_branch_id, p_card_id::text, p_staff_id,
      COALESCE(NULLIF(trim(p_scan_channel), ''), 'qr'), 'blocked_double_scan', false, v_now, v_now
    );
    RETURN jsonb_build_object(
      'allowed', false,
      'blocked', true,
      'waitSeconds', v_wait,
      'lastCheckinAt', v_last_at,
      'reason', 'DOUBLE_SCAN_COOLDOWN_60S'
    );
  END IF;

  INSERT INTO public.card_scan_logs (
    account_id, business_id, branch_id, card_id, staff_id, scan_channel, scan_result, is_checkin, created_at, updated_at
  ) VALUES (
    v_card.account_id, v_card.business_id, p_branch_id, p_card_id::text, p_staff_id,
    COALESCE(NULLIF(trim(p_scan_channel), ''), 'qr'), 'valid', true, v_now, v_now
  );

  RETURN jsonb_build_object(
    'allowed', true,
    'blocked', false,
    'waitSeconds', 0,
    'checkinAt', v_now
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_card_checkin_with_cooldown(uuid, uuid, uuid, uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_card_checkin_with_cooldown(uuid, uuid, uuid, uuid, text, integer) TO service_role;

-- 6. Revoke direct client writes on card & card_event (Phase A routes all writes via /api/cards/*)
DO $$
BEGIN
  IF to_regclass('public.card') IS NOT NULL THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.card FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON TABLE public.card TO authenticated;
    GRANT ALL ON TABLE public.card TO service_role;
  END IF;
  IF to_regclass('public.card_event') IS NOT NULL THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.card_event FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON TABLE public.card_event TO authenticated;
    GRANT ALL ON TABLE public.card_event TO service_role;
  END IF;
END $$;

COMMIT;
