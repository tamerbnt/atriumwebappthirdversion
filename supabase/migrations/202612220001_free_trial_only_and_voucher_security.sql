-- ============================================================================
-- Migration: 202612220001_free_trial_only_and_voucher_security.sql
-- Purpose:
--   1. Only free_web (rank 0) grants a 14-day trial; all paid plans require
--      a valid license key (default_trial_days = 0, trial_days = 0).
--   2. Enforce trigger blocking trialing/trial on paid plans.
--   3. Harden onboard_owner_account so paid plans raise LICENSE_KEY_REQUIRED
--      when no voucher code is supplied.
--   4. Fix verify_voucher_code to use SHA-256 code_hash lookup and revoke
--      anonymous execution.
-- Forward-only, idempotent.
-- ============================================================================

BEGIN;

-- 1. Flip trial_days / default_trial_days: free_web = 14, paid plans = 0
UPDATE public.subscription_plans
   SET default_trial_days = 14,
       trial_days = 14,
       updated_at = now()
 WHERE is_free_tier = true OR code = 'free_web';

UPDATE public.subscription_plans
   SET default_trial_days = 0,
       trial_days = 0,
       updated_at = now()
 WHERE is_free_tier = false AND COALESCE(code, '') <> 'free_web';

-- 2. Block trialing/trial on paid plans at the database layer
CREATE OR REPLACE FUNCTION public.fn_guard_paid_plan_no_trial()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_is_free boolean := false;
BEGIN
  IF NEW.status = 'trialing' OR NEW.billing_cycle = 'trial' THEN
    SELECT COALESCE(is_free_tier, false)
      INTO v_is_free
      FROM public.subscription_plans
     WHERE id = NEW.plan_id
     LIMIT 1;

    IF NOT COALESCE(v_is_free, false) THEN
      RAISE EXCEPTION 'PAID_PLAN_TRIAL_NOT_ALLOWED' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_paid_plan_no_trial ON public.account_subscriptions;
CREATE TRIGGER trg_guard_paid_plan_no_trial
  BEFORE INSERT OR UPDATE OF plan_id, status, billing_cycle
  ON public.account_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_guard_paid_plan_no_trial();

-- 3. Fix verify_voucher_code to look up strictly by SHA-256 code_hash
CREATE OR REPLACE FUNCTION public.verify_voucher_code(p_voucher_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $$
DECLARE
  v_code_norm text := upper(trim(COALESCE(p_voucher_code, '')));
  v_code_hash text;
  v_voucher record;
BEGIN
  IF v_code_norm = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'EMPTY_CODE');
  END IF;

  v_code_hash := encode(digest(v_code_norm, 'sha256'), 'hex');

  SELECT v.billing_cycle, v.duration_months, v.is_redeemed, v.status, v.revoked_at, v.expires_at, p.code AS plan_code
    INTO v_voucher
    FROM public.license_vouchers v
    LEFT JOIN public.subscription_plans p ON p.id = v.plan_id
   WHERE v.code_hash = v_code_hash
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_VOUCHER_CODE');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'is_valid', (
      v_voucher.is_redeemed = false
      AND v_voucher.status = 'available'
      AND v_voucher.revoked_at IS NULL
      AND (v_voucher.expires_at IS NULL OR v_voucher.expires_at >= now())
    ),
    'is_redeemed', v_voucher.is_redeemed,
    'status', v_voucher.status,
    'plan_code', v_voucher.plan_code,
    'billing_cycle', v_voucher.billing_cycle,
    'duration', v_voucher.duration_months
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.verify_voucher_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_voucher_code(text) TO authenticated, service_role;

-- 4. Harden onboard_owner_account:
--    - free_web (no voucher) -> 14-day Free trial (status = 'trialing', billing_cycle = 'trial')
--    - paid plan without voucher -> RAISE EXCEPTION 'LICENSE_KEY_REQUIRED'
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
  p_billing_cycle text DEFAULT 'trial'::text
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
  v_plan record;
  v_free_plan record;
  v_has_voucher boolean := (p_voucher_code IS NOT NULL AND trim(p_voucher_code) <> '');
  v_cycle text := lower(trim(COALESCE(p_billing_cycle, 'trial')));
  v_status text := 'trialing';
  v_trial_ends timestamptz := NULL;
  v_voucher_res jsonb;
BEGIN
  IF v_caller_role <> 'service_role' THEN
    IF v_uid IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
    END IF;
    v_account_id := v_uid;
  ELSE
    v_account_id := COALESCE(p_owner_id, gen_random_uuid());
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.staff s
     WHERE s.auth_user_id = v_account_id
       AND s.deleted_at IS NULL
       AND lower(s.role) <> 'owner'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'STAFF_ACCOUNT_ALREADY_LINKED');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || v_account_id::text));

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

  IF NOT COALESCE(v_plan.is_free_tier, false) AND NOT v_has_voucher THEN
    RAISE EXCEPTION 'LICENSE_KEY_REQUIRED: A valid license key is required to activate a paid plan.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Bootstrap account subscription with Free 14-day trial before optional voucher redemption
  v_status := 'trialing';
  v_cycle := 'trial';
  v_trial_ends := v_now + make_interval(days => GREATEST(1, COALESCE(v_free_plan.default_trial_days, 14)));

  INSERT INTO public.accounts (id, full_name, email, is_active)
  VALUES (v_account_id, trim(p_full_name), lower(trim(p_email)), true)
  ON CONFLICT (id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        email = EXCLUDED.email,
        updated_at = v_now;

  INSERT INTO public.account_subscriptions (
    account_id, plan_id, status, billing_cycle, is_lifetime,
    trial_started_at, trial_ends_at, last_verified_at
  ) VALUES (
    v_account_id, v_free_plan.id, v_status, v_cycle, false,
    v_now, v_trial_ends, v_now
  )
  ON CONFLICT (account_id) DO NOTHING;

  INSERT INTO public.businesses (account_id, name, display_name, category)
  VALUES (v_account_id, trim(p_business_name), trim(p_business_name), p_category)
  RETURNING id INTO v_business_id;

  INSERT INTO public.branches (account_id, business_id, name, code, is_main_branch, operational_status)
  VALUES (v_account_id, v_business_id, trim(p_branch_name), 'MAIN-01', true, 'active')
  RETURNING id INTO v_branch_id;

  INSERT INTO public.staff (account_id, business_id, branch_id, auth_user_id, full_name, email, role, is_active, status)
  VALUES (v_account_id, v_business_id, v_branch_id, v_account_id, trim(p_full_name), lower(trim(p_email)), 'owner', true, 'active')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.subscription_events (
    account_id, actor_user_id, source, event_type,
    to_plan_id, to_status, billing_cycle, period_start, period_end, idempotency_key
  ) VALUES (
    v_account_id, v_uid, 'onboarding', 'trial_started',
    v_free_plan.id, v_status, v_cycle, v_now, v_trial_ends,
    'onboard:' || v_account_id::text
  ) ON CONFLICT (idempotency_key) DO NOTHING;

  IF v_has_voucher THEN
    v_voucher_res := public.redeem_license_voucher(
      v_account_id,
      p_voucher_code,
      'onboard_voucher:' || v_account_id::text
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
    'effective_subscription', public.get_effective_subscription(v_account_id, p_category),
    'server_now', v_now
  );
END;
$function$;

COMMIT;
