-- ============================================================================
-- Migration: 202612260001_license_system_security_hardening.sql
-- Purpose:
--   1. Revoke authenticated/anon/PUBLIC EXECUTE on exact legacy/admin RPC
--      signatures (verify_voucher_code, verify_license_key,
--      check_subscription_status, admin_activate_account) and grant service_role.
--   2. Update verify_license_key(text, text, text) to look up by SHA-256
--      code_hash instead of plaintext code.
--   3. Backfill missing license_vouchers.code_hash and wipe legacy plaintext
--      license_vouchers.code values (plus clear any legacy plaintext
--      voucher_redemption_attempts.voucher_code values).
--   4. Scope subscription_events.idempotency_key uniqueness per account_id
--      instead of globally.
--   5. Harden redeem_license_voucher(uuid, text, text):
--      - Enforce 10-per-15-min failure rate limit BEFORE idempotency replay.
--      - Return idempotent_replay + already_active + plan summary cleanly.
--      - Log failed attempts into voucher_redemption_attempts on EVERY
--        rejection path (including misconfigured/missing/inactive plan,
--        lifetime disallowed, email mismatch, downgrade blocked, lifetime active).
--      - Enforce v_plan.is_active = true and v_voucher.issued_to_email when set.
--      - Return full plan summary object on success & replay.
--   6. Harden onboard_owner_account (16-arg canonical signature):
--      - Use ON CONFLICT (account_id, idempotency_key) WHERE idempotency_key IS NOT NULL.
--      - Use code-scoped idempotency key so new vouchers on already-onboarded
--        owners are actually redeemed instead of replaying an old event.
--      - Return JSON failure (instead of RAISE EXCEPTION) for already-onboarded
--        owners with invalid vouchers so voucher_redemption_attempts commits.
--      - Enforce 10-per-15-min failure check before redeeming on new onboarding.
-- Forward-only, idempotent.
-- ============================================================================

BEGIN;

-- 1. Lock down legacy/admin/oracle licensing RPCs to service_role only (exact signatures)
DO $$
BEGIN
  IF to_regprocedure('public.verify_voucher_code(text)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.verify_voucher_code(text) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.verify_voucher_code(text) TO service_role;
  END IF;

  IF to_regprocedure('public.verify_license_key(text,text,text)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.verify_license_key(text, text, text) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.verify_license_key(text, text, text) TO service_role;
  END IF;

  IF to_regprocedure('public.check_subscription_status(text)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.check_subscription_status(text) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.check_subscription_status(text) TO service_role;
  END IF;

  IF to_regprocedure('public.admin_activate_account(text,integer,text,text)') IS NOT NULL THEN
    REVOKE EXECUTE ON FUNCTION public.admin_activate_account(text, integer, text, text) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.admin_activate_account(text, integer, text, text) TO service_role;
  END IF;
END $$;

-- 2. Upgrade verify_license_key(text, text, text) to use SHA-256 code_hash only
CREATE OR REPLACE FUNCTION public.verify_license_key(
  p_lookup_key text,
  p_hardware_id text,
  p_label text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $$
DECLARE
  v_voucher record;
  v_clean_key text := upper(trim(COALESCE(p_lookup_key, '')));
  v_code_hash text;
BEGIN
  IF v_clean_key = '' THEN
    RETURN jsonb_build_object('valid', false, 'message', 'License key cannot be empty.');
  END IF;

  v_code_hash := encode(digest(v_clean_key, 'sha256'), 'hex');

  SELECT v.id, v.is_redeemed, v.status, v.billing_cycle, v.revoked_at, v.expires_at,
         p.code AS plan_code, p.name AS plan_name
    INTO v_voucher
    FROM public.license_vouchers v
    LEFT JOIN public.subscription_plans p ON p.id = v.plan_id
   WHERE v.code_hash = v_code_hash
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'message', 'License key not found.');
  END IF;

  IF v_voucher.revoked_at IS NOT NULL OR v_voucher.status = 'revoked' THEN
    RETURN jsonb_build_object('valid', false, 'message', 'License key has been revoked.');
  END IF;

  IF v_voucher.expires_at IS NOT NULL AND v_voucher.expires_at < now() AND NOT v_voucher.is_redeemed THEN
    RETURN jsonb_build_object('valid', false, 'message', 'License key has expired.');
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'is_assigned', v_voucher.is_redeemed,
    'status', v_voucher.status,
    'plan_code', v_voucher.plan_code,
    'plan_name', v_voucher.plan_name,
    'billing_cycle', v_voucher.billing_cycle,
    'message', CASE WHEN v_voucher.is_redeemed THEN 'Key already redeemed.' ELSE 'Key available for activation.' END
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.verify_license_key(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_license_key(text, text, text) TO service_role;

-- 3. Backfill missing code_hash and wipe any remaining legacy plaintext codes
DO $$
BEGIN
  IF to_regclass('public.license_vouchers') IS NOT NULL THEN
    ALTER TABLE public.license_vouchers ALTER COLUMN code DROP NOT NULL;

    UPDATE public.license_vouchers
       SET code_hash = encode(digest(upper(trim(code)), 'sha256'), 'hex')
     WHERE (code_hash IS NULL OR btrim(code_hash) = '')
       AND code IS NOT NULL
       AND btrim(code) <> '';

    UPDATE public.license_vouchers
       SET code = NULL
     WHERE code IS NOT NULL
       AND code_hash IS NOT NULL
       AND btrim(code_hash) <> '';
  END IF;

  IF to_regclass('public.voucher_redemption_attempts') IS NOT NULL THEN
    UPDATE public.voucher_redemption_attempts
       SET voucher_suffix = COALESCE(
             voucher_suffix,
             CASE WHEN voucher_code IS NOT NULL AND btrim(voucher_code) <> '' THEN right(upper(trim(voucher_code)), 4) ELSE NULL END
           ),
           voucher_code = NULL
     WHERE voucher_code IS NOT NULL;
  END IF;
END $$;

-- 4. Scope subscription_events.idempotency_key uniqueness per account_id
DO $$
BEGIN
  IF to_regclass('public.subscription_events') IS NOT NULL THEN
    ALTER TABLE public.subscription_events
      DROP CONSTRAINT IF EXISTS subscription_events_idempotency_key_key;

    DROP INDEX IF EXISTS public.subscription_events_idempotency_key_key;

    CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_events_account_idem
      ON public.subscription_events (account_id, idempotency_key)
      WHERE idempotency_key IS NOT NULL;
  END IF;
END $$;

-- 5. Hardened redeem_license_voucher(uuid, text, text)
CREATE OR REPLACE FUNCTION public.redeem_license_voucher(
  p_account_id uuid,
  p_voucher_code text,
  p_idempotency_key text DEFAULT NULL::text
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
  v_uid uuid := auth.uid();
  v_jwt_email text := lower(trim(COALESCE(auth.jwt() ->> 'email', '')));
  v_account_email text := '';
  v_code_norm text := upper(trim(COALESCE(p_voucher_code, '')));
  v_code_hash text := encode(digest(upper(trim(COALESCE(p_voucher_code, ''))), 'sha256'), 'hex');
  v_suffix text := right(upper(trim(COALESCE(p_voucher_code, ''))), 4);
  v_failures int := 0;
  v_voucher record;
  v_plan record;
  v_existing record;
  v_existing_evt record;
  v_has_existing boolean := false;
  v_existing_rank int := -1;
  v_is_lifetime boolean;
  v_cycle text;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_anchor_day smallint;
  v_event_type text;
  v_issued_email text;
  v_plan_summary jsonb;
  v_idem text := COALESCE(
    NULLIF(trim(COALESCE(p_idempotency_key, '')), ''),
    'voucher:' || p_account_id::text || ':' || v_code_hash
  );
BEGIN
  IF v_caller_role <> 'service_role' AND (
    v_auth_acc IS NULL OR v_auth_acc <> p_account_id OR NOT public.is_tenant_owner()
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'OWNER_REQUIRED',
      'message', 'Only the business owner can redeem license vouchers.'
    );
  END IF;

  IF v_code_norm = '' THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'EMPTY_CODE',
      'message', 'Voucher code is required.'
    );
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || p_account_id::text));
  PERFORM pg_advisory_xact_lock(hashtext('voucher:' || p_account_id::text));

  -- Always enforce failure rate limit BEFORE idempotency replay checks
  SELECT count(*)::int INTO v_failures
    FROM public.voucher_redemption_attempts
   WHERE (account_id = p_account_id OR (v_uid IS NOT NULL AND attempted_by_user_id = v_uid))
     AND succeeded = false
     AND attempted_at >= v_now - interval '15 minutes';

  IF v_failures >= 10 THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'VOUCHER_RATE_LIMITED',
      'message', 'Too many failed attempts. Please wait 15 minutes.'
    );
  END IF;

  -- Idempotency replay check for already-activated request on this account
  SELECT e.to_plan_id, e.billing_cycle, e.period_start, e.period_end,
         p.code AS plan_code, p.name AS plan_name, p.tier_rank, p.is_free_tier
    INTO v_existing_evt
    FROM public.subscription_events e
    LEFT JOIN public.subscription_plans p ON p.id = e.to_plan_id
   WHERE e.account_id = p_account_id
     AND e.idempotency_key = v_idem
   LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'idempotent_replay', true,
      'already_active', true,
      'code', 'ALREADY_ACTIVE',
      'plan', jsonb_build_object(
        'id', v_existing_evt.to_plan_id,
        'code', v_existing_evt.plan_code,
        'name', v_existing_evt.plan_name,
        'tier_rank', v_existing_evt.tier_rank,
        'is_lifetime', (COALESCE(v_existing_evt.billing_cycle, '') = 'lifetime'),
        'billing_cycle', v_existing_evt.billing_cycle,
        'current_period_start', v_existing_evt.period_start,
        'current_period_end', v_existing_evt.period_end
      ),
      'effective_subscription', public.get_effective_subscription(p_account_id, NULL),
      'message', 'This license key is already active on your account.'
    );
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
      p_account_id, v_uid, v_code_hash, v_suffix, false,
      CASE
        WHEN NOT FOUND THEN 'NOT_FOUND'
        WHEN v_voucher.is_redeemed OR v_voucher.status = 'redeemed' THEN 'ALREADY_REDEEMED'
        WHEN v_voucher.revoked_at IS NOT NULL OR v_voucher.status = 'revoked' THEN 'REVOKED'
        ELSE 'EXPIRED_KEY'
      END,
      v_now
    );
    RETURN jsonb_build_object(
      'success', false,
      'code', 'INVALID_OR_REDEEMED',
      'message', 'Invalid, expired, revoked, or already redeemed voucher code.'
    );
  END IF;

  IF v_voucher.duration_months IS NULL OR v_voucher.duration_months = 0 OR v_voucher.duration_months < -1 THEN
    INSERT INTO public.voucher_redemption_attempts (
      account_id, attempted_by_user_id, voucher_code_hash, voucher_suffix, succeeded, failure_reason, attempted_at
    ) VALUES (
      p_account_id, v_uid, v_code_hash, v_suffix, false, 'MISCONFIGURED_VOUCHER', v_now
    );
    RETURN jsonb_build_object(
      'success', false,
      'code', 'MISCONFIGURED_VOUCHER',
      'message', 'Voucher duration is invalid.'
    );
  END IF;

  SELECT * INTO v_plan FROM public.subscription_plans WHERE id = v_voucher.plan_id LIMIT 1;
  IF NOT FOUND THEN
    INSERT INTO public.voucher_redemption_attempts (
      account_id, attempted_by_user_id, voucher_code_hash, voucher_suffix, succeeded, failure_reason, attempted_at
    ) VALUES (
      p_account_id, v_uid, v_code_hash, v_suffix, false, 'PLAN_MISSING', v_now
    );
    RETURN jsonb_build_object(
      'success', false,
      'code', 'PLAN_MISSING',
      'message', 'Plan configuration missing for voucher.'
    );
  END IF;

  IF NOT COALESCE(v_plan.is_active, false) THEN
    INSERT INTO public.voucher_redemption_attempts (
      account_id, attempted_by_user_id, voucher_code_hash, voucher_suffix, succeeded, failure_reason, attempted_at
    ) VALUES (
      p_account_id, v_uid, v_code_hash, v_suffix, false, 'PLAN_INACTIVE', v_now
    );
    RETURN jsonb_build_object(
      'success', false,
      'code', 'PLAN_INACTIVE',
      'message', 'This plan is no longer active for new activations.'
    );
  END IF;

  v_is_lifetime := (v_voucher.billing_cycle = 'lifetime' OR v_voucher.duration_months = -1);
  IF v_is_lifetime AND NOT COALESCE(v_plan.lifetime_allowed, false) THEN
    INSERT INTO public.voucher_redemption_attempts (
      account_id, attempted_by_user_id, voucher_code_hash, voucher_suffix, succeeded, failure_reason, attempted_at
    ) VALUES (
      p_account_id, v_uid, v_code_hash, v_suffix, false, 'LIFETIME_NOT_ALLOWED', v_now
    );
    RETURN jsonb_build_object(
      'success', false,
      'code', 'LIFETIME_NOT_ALLOWED',
      'message', 'Lifetime licensing is not offered for this plan.'
    );
  END IF;

  -- Enforce email restriction when voucher was issued to a specific email
  v_issued_email := lower(trim(COALESCE(v_voucher.issued_to_email, '')));
  IF v_issued_email <> '' THEN
    SELECT lower(trim(COALESCE(a.email, '')))
      INTO v_account_email
      FROM public.accounts a
     WHERE a.id = p_account_id
     LIMIT 1;
    v_account_email := COALESCE(v_account_email, '');

    IF v_account_email <> v_issued_email AND v_jwt_email <> v_issued_email THEN
      INSERT INTO public.voucher_redemption_attempts (
        account_id, attempted_by_user_id, voucher_code_hash, voucher_suffix, succeeded, failure_reason, attempted_at
      ) VALUES (
        p_account_id, v_uid, v_code_hash, v_suffix, false, 'EMAIL_MISMATCH', v_now
      );
      RETURN jsonb_build_object(
        'success', false,
        'code', 'EMAIL_MISMATCH',
        'message', 'This license key was issued for a different account email.'
      );
    END IF;
  END IF;

  v_cycle := CASE
    WHEN v_is_lifetime THEN 'lifetime'
    ELSE COALESCE(
      v_voucher.billing_cycle,
      CASE WHEN v_voucher.duration_months >= 12 THEN 'yearly' ELSE 'monthly' END
    )
  END;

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
        INSERT INTO public.voucher_redemption_attempts (
          account_id, attempted_by_user_id, voucher_code_hash, voucher_suffix, succeeded, failure_reason, attempted_at
        ) VALUES (
          p_account_id, v_uid, v_code_hash, v_suffix, false, 'DOWNGRADE_BLOCKED', v_now
        );
        RETURN jsonb_build_object(
          'success', false,
          'code', 'DOWNGRADE_BLOCKED',
          'message', 'Cannot redeem a lower-tier voucher while a higher plan is active.'
        );
      END IF;
      IF v_existing.is_lifetime AND NOT v_is_lifetime AND v_plan.sort_order <= v_existing_rank THEN
        INSERT INTO public.voucher_redemption_attempts (
          account_id, attempted_by_user_id, voucher_code_hash, voucher_suffix, succeeded, failure_reason, attempted_at
        ) VALUES (
          p_account_id, v_uid, v_code_hash, v_suffix, false, 'LIFETIME_ACTIVE', v_now
        );
        RETURN jsonb_build_object(
          'success', false,
          'code', 'LIFETIME_ACTIVE',
          'message', 'Account already has an active lifetime license for this tier.'
        );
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
    p_account_id, v_uid, 'voucher', v_event_type,
    CASE WHEN v_has_existing THEN v_existing.plan_id ELSE NULL END, v_voucher.plan_id,
    CASE WHEN v_has_existing THEN v_existing.status ELSE NULL END, 'active',
    v_cycle, v_voucher.id, v_period_start, v_period_end,
    v_idem, jsonb_build_object('duration_months', v_voucher.duration_months, 'voucher_suffix', v_suffix)
  );

  INSERT INTO public.voucher_redemption_attempts (
    account_id, attempted_by_user_id, voucher_code_hash, voucher_suffix, succeeded, failure_reason, attempted_at
  ) VALUES (
    p_account_id, v_uid, v_code_hash, v_suffix, true, NULL, v_now
  );

  v_plan_summary := jsonb_build_object(
    'id', v_plan.id,
    'code', v_plan.code,
    'name', v_plan.name,
    'tier_rank', v_plan.tier_rank,
    'is_lifetime', v_is_lifetime,
    'billing_cycle', v_cycle,
    'current_period_start', v_period_start,
    'current_period_end', v_period_end
  );

  RETURN jsonb_build_object(
    'success', true,
    'event_type', v_event_type,
    'plan', v_plan_summary,
    'effective_subscription', public.get_effective_subscription(p_account_id, NULL),
    'message', 'License activated successfully.'
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.redeem_license_voucher(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_license_voucher(uuid, text, text) TO authenticated, service_role;

-- 6. Harden onboard_owner_account (16-arg canonical signature)
CREATE OR REPLACE FUNCTION public.onboard_owner_account(
  p_owner_id uuid,
  p_full_name text,
  p_email text,
  p_business_name text,
  p_branch_name text,
  p_category text DEFAULT 'membership_session'::text,
  p_device_label text DEFAULT 'Web Terminal'::text,
  p_voucher_code text DEFAULT NULL::text,
  p_modules jsonb DEFAULT NULL::jsonb,
  p_plan_code text DEFAULT 'free_web'::text,
  p_billing_cycle text DEFAULT 'trial'::text,
  p_phone text DEFAULT NULL::text,
  p_address text DEFAULT NULL::text,
  p_wilaya_code text DEFAULT NULL::text,
  p_onboarding_context jsonb DEFAULT '{}'::jsonb,
  p_preferences jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_now timestamptz := now();
  v_uid uuid := auth.uid();
  v_caller_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_account_id uuid;
  v_business_id uuid;
  v_branch_id uuid;
  v_staff_id uuid;
  v_plan record;
  v_free_plan record;
  v_has_voucher boolean := (p_voucher_code IS NOT NULL AND trim(p_voucher_code) <> '');
  v_voucher_hash text := CASE
    WHEN p_voucher_code IS NOT NULL AND trim(p_voucher_code) <> ''
      THEN encode(digest(upper(trim(p_voucher_code)), 'sha256'), 'hex')
    ELSE NULL
  END;
  v_voucher_failures int := 0;
  v_cycle text := lower(trim(COALESCE(p_billing_cycle, 'trial')));
  v_status text := 'trialing';
  v_trial_ends timestamptz := NULL;
  v_voucher_res jsonb;
  v_phone text := NULLIF(btrim(COALESCE(p_phone, '')), '');
  v_address text := NULLIF(btrim(COALESCE(p_address, '')), '');
  v_wilaya text := NULLIF(btrim(COALESCE(p_wilaya_code, '')), '');
  v_ctx jsonb := COALESCE(p_onboarding_context, '{}'::jsonb);
  v_prefs jsonb := COALESCE(p_preferences, '{}'::jsonb);
  v_lang text := lower(btrim(COALESCE(v_prefs->>'language', v_ctx->>'language', 'fr')));
  v_lang_mode text := lower(btrim(COALESCE(v_prefs->>'languageMode', v_ctx->>'languageMode', 'auto')));
  v_theme_mode text := lower(btrim(COALESCE(v_prefs->>'themeMode', v_ctx->>'themeMode', 'dark')));
  v_palette text := COALESCE(NULLIF(btrim(COALESCE(v_prefs->>'palette', v_ctx->>'palette', '')), ''), 'default');
  v_density text := lower(btrim(COALESCE(v_prefs->>'density', 'default')));
  v_motion_tier text := NULLIF(lower(btrim(COALESCE(v_prefs->>'motionTier', ''))), '');
  v_sound_muted boolean := CASE WHEN v_prefs ? 'soundMuted' AND jsonb_typeof(v_prefs->'soundMuted') = 'boolean' THEN (v_prefs->>'soundMuted')::boolean ELSE NULL END;
  v_sound_volume numeric := CASE WHEN v_prefs ? 'soundVolume' AND jsonb_typeof(v_prefs->'soundVolume') = 'number' THEN LEAST(1, GREATEST(0, (v_prefs->>'soundVolume')::numeric)) ELSE NULL END;
  v_team_scale text := NULLIF(lower(btrim(COALESCE(v_ctx->>'teamScale', ''))), '');
  v_confidence integer := NULL;
  v_existing_biz_id uuid;
  v_existing_branch_id uuid;
  v_existing_staff_id uuid;
  v_existing_cat text;
BEGIN
  IF v_caller_role <> 'service_role' THEN
    IF v_uid IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
    END IF;
    v_account_id := v_uid;
  ELSE
    v_account_id := COALESCE(p_owner_id, gen_random_uuid());
  END IF;

  -- Prevent existing non-owner staff members from creating a ghost owner account
  IF EXISTS (
    SELECT 1 FROM public.staff s
     WHERE (s.auth_user_id = v_account_id OR (s.auth_user_id IS NULL AND lower(trim(COALESCE(s.email, ''))) = lower(trim(COALESCE(p_email, '')))))
       AND s.deleted_at IS NULL
       AND s.is_active = true
       AND lower(s.role) <> 'owner'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'STAFF_ACCOUNT_ALREADY_LINKED');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || v_account_id::text));

  -- Check voucher failure rate limit up front before provisioning or redeeming
  IF v_has_voucher THEN
    SELECT count(*)::int INTO v_voucher_failures
      FROM public.voucher_redemption_attempts
     WHERE (account_id = v_account_id OR (v_uid IS NOT NULL AND attempted_by_user_id = v_uid))
       AND succeeded = false
       AND attempted_at >= v_now - interval '15 minutes';

    IF v_voucher_failures >= 10 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'VOUCHER_RATE_LIMITED',
        'code', 'VOUCHER_RATE_LIMITED',
        'message', 'Too many failed attempts. Please wait 15 minutes.'
      );
    END IF;
  END IF;

  -- Idempotency guard: if this owner already provisioned a business, return it
  -- instead of creating duplicate businesses/branches on retry.
  SELECT b.id, b.category
    INTO v_existing_biz_id, v_existing_cat
    FROM public.businesses b
   WHERE b.account_id = v_account_id
     AND b.deleted_at IS NULL
   ORDER BY b.created_at ASC
   LIMIT 1;

  IF v_existing_biz_id IS NOT NULL THEN
    SELECT br.id INTO v_existing_branch_id
      FROM public.branches br
     WHERE br.business_id = v_existing_biz_id
       AND br.deleted_at IS NULL
     ORDER BY COALESCE(br.is_main_branch, false) DESC, br.created_at ASC
     LIMIT 1;

    SELECT s.id INTO v_existing_staff_id
      FROM public.staff s
     WHERE s.account_id = v_account_id
       AND s.auth_user_id = v_account_id
       AND s.deleted_at IS NULL
     ORDER BY (lower(s.role) = 'owner') DESC, s.created_at ASC
     LIMIT 1;

    IF v_has_voucher THEN
      v_voucher_res := public.redeem_license_voucher(
        v_account_id,
        p_voucher_code,
        'onboard_voucher:' || v_account_id::text || ':' || v_voucher_hash
      );
      -- Return JSON failure instead of raising so voucher_redemption_attempts persists
      IF NOT COALESCE((v_voucher_res->>'success')::boolean, false) THEN
        RETURN jsonb_build_object(
          'success', false,
          'already_onboarded', true,
          'account_id', v_account_id,
          'business_id', v_existing_biz_id,
          'branch_id', v_existing_branch_id,
          'staff_id', v_existing_staff_id,
          'error', COALESCE(v_voucher_res->>'code', 'ONBOARD_VOUCHER_INVALID'),
          'code', COALESCE(v_voucher_res->>'code', 'ONBOARD_VOUCHER_INVALID'),
          'message', COALESCE(v_voucher_res->>'message', 'Invalid voucher')
        );
      END IF;
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'already_onboarded', true,
      'account_id', v_account_id,
      'business_id', v_existing_biz_id,
      'branch_id', v_existing_branch_id,
      'staff_id', v_existing_staff_id,
      'effective_subscription', public.get_effective_subscription(v_account_id, COALESCE(v_existing_cat, p_category)),
      'server_now', v_now
    );
  END IF;

  -- Normalize preference enum values safely
  IF v_lang NOT IN ('fr', 'en', 'ar') THEN v_lang := 'fr'; END IF;
  IF v_lang_mode NOT IN ('auto', 'manual') THEN v_lang_mode := 'auto'; END IF;
  IF v_theme_mode NOT IN ('dark', 'light', 'auto') THEN v_theme_mode := 'dark'; END IF;
  IF v_density NOT IN ('compact', 'default', 'comfortable') THEN v_density := 'default'; END IF;
  IF v_motion_tier IS NOT NULL AND v_motion_tier NOT IN ('full', 'lite', 'off') THEN v_motion_tier := NULL; END IF;
  IF v_team_scale IS NOT NULL AND v_team_scale NOT IN ('solo', 'small', 'mid', 'large') THEN v_team_scale := NULL; END IF;
  IF v_ctx ? 'recommendationConfidence' AND jsonb_typeof(v_ctx->'recommendationConfidence') = 'number' THEN
    v_confidence := LEAST(100, GREATEST(0, round((v_ctx->>'recommendationConfidence')::numeric)::integer));
  END IF;

  SELECT * INTO v_free_plan
    FROM public.subscription_plans
   WHERE is_active = true AND (is_free_tier = true OR code = 'free_web')
   ORDER BY sort_order ASC
   LIMIT 1;

  SELECT * INTO v_plan
    FROM public.subscription_plans
   WHERE is_active = true AND code = lower(trim(COALESCE(p_plan_code, 'free_web')))
   LIMIT 1;

  IF NOT FOUND THEN
    v_plan := v_free_plan;
  END IF;

  -- Enforce free-trial-only policy unless a voucher code is provided
  IF NOT COALESCE(v_plan.is_free_tier, false) AND NOT v_has_voucher THEN
    RAISE EXCEPTION 'LICENSE_KEY_REQUIRED: A valid license key is required to activate a paid plan.'
      USING ERRCODE = 'P0001';
  END IF;

  v_status := 'trialing';
  v_cycle := 'trial';
  v_trial_ends := v_now + make_interval(days => GREATEST(1, COALESCE(v_free_plan.default_trial_days, 14)));

  INSERT INTO public.accounts (id, full_name, email, phone_number, is_active)
  VALUES (v_account_id, trim(p_full_name), lower(trim(p_email)), v_phone, true)
  ON CONFLICT (id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        email = EXCLUDED.email,
        phone_number = COALESCE(EXCLUDED.phone_number, public.accounts.phone_number),
        updated_at = v_now;

  INSERT INTO public.account_subscriptions (
    account_id, plan_id, status, billing_cycle, is_lifetime,
    trial_started_at, trial_ends_at, last_verified_at
  ) VALUES (
    v_account_id, v_free_plan.id, v_status, v_cycle, false,
    v_now, v_trial_ends, v_now
  )
  ON CONFLICT (account_id) DO NOTHING;

  INSERT INTO public.businesses (account_id, name, display_name, category, phone, address, wilaya_code)
  VALUES (v_account_id, trim(p_business_name), trim(p_business_name), p_category, v_phone, v_address, v_wilaya)
  RETURNING id INTO v_business_id;

  INSERT INTO public.branches (account_id, business_id, name, code, phone, address, is_main_branch, operational_status)
  VALUES (v_account_id, v_business_id, trim(p_branch_name), 'MAIN-01', v_phone, v_address, true, 'active')
  RETURNING id INTO v_branch_id;

  INSERT INTO public.staff (account_id, business_id, branch_id, auth_user_id, full_name, email, phone, role, is_active, status)
  VALUES (v_account_id, v_business_id, v_branch_id, v_account_id, trim(p_full_name), lower(trim(p_email)), v_phone, 'owner', true, 'active')
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_staff_id;

  IF v_staff_id IS NULL THEN
    SELECT s.id INTO v_staff_id
      FROM public.staff s
     WHERE s.auth_user_id = v_account_id
       AND s.deleted_at IS NULL
     ORDER BY s.created_at ASC
     LIMIT 1;
  END IF;

  INSERT INTO public.business_configs (
    account_id, business_id, branch_id, category, business_size,
    onboarding_context, trade_preset_id, is_active, created_at, updated_at
  ) VALUES (
    v_account_id, v_business_id, v_branch_id, p_category, v_team_scale,
    v_ctx, NULLIF(btrim(COALESCE(v_ctx->>'selectedTradeId', '')), ''), true, v_now, v_now
  )
  ON CONFLICT (business_id) DO UPDATE
    SET branch_id = COALESCE(EXCLUDED.branch_id, public.business_configs.branch_id),
        category = COALESCE(EXCLUDED.category, public.business_configs.category),
        business_size = COALESCE(EXCLUDED.business_size, public.business_configs.business_size),
        onboarding_context = COALESCE(EXCLUDED.onboarding_context, public.business_configs.onboarding_context),
        trade_preset_id = COALESCE(EXCLUDED.trade_preset_id, public.business_configs.trade_preset_id),
        updated_at = v_now;

  IF v_uid IS NOT NULL THEN
    INSERT INTO public.user_preferences (
      user_id, account_id, language, language_mode, theme_mode, palette, density,
      motion_tier, sound_muted, sound_volume, preferences_json, updated_at
    ) VALUES (
      v_uid, v_account_id, v_lang, v_lang_mode, v_theme_mode, v_palette, v_density,
      v_motion_tier, v_sound_muted, v_sound_volume, v_prefs, v_now
    )
    ON CONFLICT (user_id) DO UPDATE
      SET account_id = COALESCE(EXCLUDED.account_id, public.user_preferences.account_id),
          language = EXCLUDED.language,
          language_mode = EXCLUDED.language_mode,
          theme_mode = EXCLUDED.theme_mode,
          palette = EXCLUDED.palette,
          density = EXCLUDED.density,
          motion_tier = COALESCE(EXCLUDED.motion_tier, public.user_preferences.motion_tier),
          sound_muted = COALESCE(EXCLUDED.sound_muted, public.user_preferences.sound_muted),
          sound_volume = COALESCE(EXCLUDED.sound_volume, public.user_preferences.sound_volume),
          preferences_json = public.user_preferences.preferences_json || EXCLUDED.preferences_json,
          updated_at = v_now;

    INSERT INTO public.onboarding_responses (
      user_id, account_id, business_id, branch_id,
      full_name, email, phone,
      language, language_mode, theme_mode, palette,
      primary_frustration, selected_goal_id, daily_workflow, team_scale,
      settlement_style, selected_trade_id, catalog_search_query, referral_source, skipped_discovery,
      recommended_category, recommendation_confidence, selected_category,
      business_name, branch_name, branch_address, wilaya_code,
      plan_tier, billing_cycle, is_trial, voucher_code_supplied,
      answers_json, completed_at, updated_at
    ) VALUES (
      v_uid, v_account_id, v_business_id, v_branch_id,
      trim(p_full_name), lower(trim(p_email)), v_phone,
      v_lang, v_lang_mode, v_theme_mode, v_palette,
      NULLIF(btrim(COALESCE(v_ctx->>'primaryFrustration', '')), ''),
      NULLIF(btrim(COALESCE(v_ctx->>'selectedGoalId', '')), ''),
      NULLIF(btrim(COALESCE(v_ctx->>'dailyWorkflow', '')), ''),
      v_team_scale,
      NULLIF(btrim(COALESCE(v_ctx->>'settlementStyle', '')), ''),
      NULLIF(btrim(COALESCE(v_ctx->>'selectedTradeId', '')), ''),
      NULLIF(btrim(COALESCE(v_ctx->>'catalogSearchQuery', '')), ''),
      NULLIF(btrim(COALESCE(v_ctx->>'referralSource', '')), ''),
      COALESCE((v_ctx->>'skippedDiscovery')::boolean, false),
      NULLIF(btrim(COALESCE(v_ctx->>'recommendedCategory', '')), ''),
      v_confidence,
      p_category,
      trim(p_business_name),
      trim(p_branch_name),
      v_address,
      v_wilaya,
      lower(trim(COALESCE(p_plan_code, 'free_web'))),
      v_cycle,
      (v_status = 'trialing'),
      v_has_voucher,
      v_ctx,
      v_now,
      v_now
    )
    ON CONFLICT (business_id) DO UPDATE
      SET branch_id = EXCLUDED.branch_id,
          phone = COALESCE(EXCLUDED.phone, public.onboarding_responses.phone),
          language = EXCLUDED.language,
          language_mode = EXCLUDED.language_mode,
          theme_mode = EXCLUDED.theme_mode,
          palette = EXCLUDED.palette,
          primary_frustration = COALESCE(EXCLUDED.primary_frustration, public.onboarding_responses.primary_frustration),
          selected_goal_id = COALESCE(EXCLUDED.selected_goal_id, public.onboarding_responses.selected_goal_id),
          daily_workflow = COALESCE(EXCLUDED.daily_workflow, public.onboarding_responses.daily_workflow),
          team_scale = COALESCE(EXCLUDED.team_scale, public.onboarding_responses.team_scale),
          settlement_style = COALESCE(EXCLUDED.settlement_style, public.onboarding_responses.settlement_style),
          selected_trade_id = COALESCE(EXCLUDED.selected_trade_id, public.onboarding_responses.selected_trade_id),
          catalog_search_query = COALESCE(EXCLUDED.catalog_search_query, public.onboarding_responses.catalog_search_query),
          referral_source = COALESCE(EXCLUDED.referral_source, public.onboarding_responses.referral_source),
          skipped_discovery = EXCLUDED.skipped_discovery,
          recommended_category = COALESCE(EXCLUDED.recommended_category, public.onboarding_responses.recommended_category),
          recommendation_confidence = COALESCE(EXCLUDED.recommendation_confidence, public.onboarding_responses.recommendation_confidence),
          selected_category = EXCLUDED.selected_category,
          business_name = EXCLUDED.business_name,
          branch_name = EXCLUDED.branch_name,
          branch_address = COALESCE(EXCLUDED.branch_address, public.onboarding_responses.branch_address),
          wilaya_code = COALESCE(EXCLUDED.wilaya_code, public.onboarding_responses.wilaya_code),
          plan_tier = EXCLUDED.plan_tier,
          billing_cycle = EXCLUDED.billing_cycle,
          is_trial = EXCLUDED.is_trial,
          voucher_code_supplied = EXCLUDED.voucher_code_supplied,
          answers_json = EXCLUDED.answers_json,
          updated_at = v_now;
  END IF;

  INSERT INTO public.subscription_events (
    account_id, actor_user_id, source, event_type,
    to_plan_id, to_status, billing_cycle, period_start, period_end, idempotency_key
  ) VALUES (
    v_account_id, v_uid, 'onboarding', 'trial_started',
    v_free_plan.id, v_status, v_cycle, v_now, v_trial_ends,
    'onboard:' || v_account_id::text
  ) ON CONFLICT (account_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING;

  IF v_has_voucher THEN
    v_voucher_res := public.redeem_license_voucher(
      v_account_id,
      p_voucher_code,
      'onboard_voucher:' || v_account_id::text || ':' || v_voucher_hash
    );
    IF NOT COALESCE((v_voucher_res->>'success')::boolean, false) THEN
      RAISE EXCEPTION 'ONBOARD_VOUCHER_INVALID: %', COALESCE(v_voucher_res->>'message', 'Invalid voucher')
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'account_id', v_account_id,
    'business_id', v_business_id,
    'branch_id', v_branch_id,
    'staff_id', v_staff_id,
    'effective_subscription', public.get_effective_subscription(v_account_id, p_category),
    'server_now', v_now
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.onboard_owner_account(
  uuid, text, text, text, text, text, text, text, jsonb, text, text, text, text, text, jsonb, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.onboard_owner_account(
  uuid, text, text, text, text, text, text, text, jsonb, text, text, text, text, text, jsonb, jsonb
) TO authenticated, service_role;

COMMIT;
