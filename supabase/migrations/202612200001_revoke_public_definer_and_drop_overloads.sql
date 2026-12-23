-- ============================================================================
-- Migration: 202612200001_revoke_public_definer_and_drop_overloads.sql
-- Phase B (1/6): Lock down PUBLIC/anon EXECUTE on SECURITY DEFINER RPCs,
-- enforce least-privilege default function privileges, guard
-- get_effective_subscription, and drop obsolete overloaded signatures.
-- Forward-only, idempotent.
-- ============================================================================

BEGIN;

-- 1. Prevent any future function in public from being auto-granted to PUBLIC/anon
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon;

-- 2. Dynamically revoke EXECUTE from PUBLIC and anon on every non-trigger
--    SECURITY DEFINER function currently in public.
DO $$
DECLARE
  v_sig text;
BEGIN
  FOR v_sig IN
    SELECT format('public.%I(%s)', p.proname, pg_get_function_identity_arguments(p.oid))
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
      AND p.prorettype <> 'trigger'::regtype
      AND p.prorettype <> 'event_trigger'::regtype
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', v_sig);
  END LOOP;
END $$;

-- 3. Revoke internal-only SECURITY DEFINER helpers from authenticated too
DO $$
DECLARE
  v_fn text;
  v_internal_only text[] := ARRAY[
    'public.count_account_usage(uuid)',
    'public.admin_activate_account(uuid, integer, integer, text)',
    'public.generate_license_vouchers(integer, integer, text, text, text, integer)',
    'public.check_device_registration(uuid, text)',
    'public.get_staff_context(uuid)',
    'public.verify_license_key(text)',
    'public.verify_voucher_code(text)',
    'public.check_subscription_status(uuid)',
    'public.prune_expired_rate_limits(integer)',
    'public.redeem_public_reward_voucher(uuid, text, bigint)',
    'public.release_public_reward_voucher(uuid)'
  ];
BEGIN
  FOREACH v_fn IN ARRAY v_internal_only LOOP
    IF to_regprocedure(v_fn) IS NOT NULL THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_fn);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_fn);
    END IF;
  END LOOP;
END $$;

-- 4. Explicitly re-grant verified client-facing allowlist to authenticated
DO $$
DECLARE
  v_fn text;
  v_client_allowlist text[] := ARRAY[
    'public.resolve_auth_context(uuid)',
    'public.onboard_owner_account(uuid, text, text, text, text, text, text, text, jsonb, jsonb, jsonb)',
    'public.get_effective_subscription(uuid, text)',
    'public.check_account_license_entitlement(uuid, text, integer, text)',
    'public.redeem_license_voucher(uuid, text, text)',
    'public.claim_staff_invite(text)',
    'public.update_my_profile(text, text, text)',
    'public.get_staff_for_sync(uuid, uuid, timestamp with time zone)',
    'public.verify_staff_pin(uuid, text)',
    'public.set_staff_pin(uuid, text)',
    'public.gym_record_check_in(uuid, uuid, text, text, uuid, integer, uuid, text)',
    'public.allocate_sequence_number(uuid, uuid, text, integer)',
    'public.rpc_reward_reserve(uuid, uuid, uuid, text, text, numeric, bigint, bigint, uuid, text, uuid)',
    'public.rpc_reward_commit(uuid, uuid)',
    'public.rpc_reward_reverse(uuid, text, uuid)',
    'public.rpc_reward_manual_grant(uuid, uuid, text, numeric, bigint, text, text, uuid, uuid)',
    'public.rpc_reward_process_event(uuid, uuid, uuid, text, text, bigint, bigint, text, text, text, uuid)',
    'public.rpc_reward_replay_90d(uuid, integer)',
    'public.rpc_crm_merge_parties(uuid, uuid, text)',
    'public.merge_crm_parties(uuid, uuid, text)',
    'public.record_crm_communication_attempt(uuid, uuid, uuid, uuid, uuid, text, text, text, text, text, text[], text, text, text, text)',
    'public.get_audit_logs_page(uuid, uuid, timestamp with time zone, uuid, integer, text, text)',
    'public.log_access_denied_event(uuid, uuid, uuid, text, text, jsonb)',
    'public.process_data_subject_request(uuid, text, jsonb, text)'
  ];
BEGIN
  FOREACH v_fn IN ARRAY v_client_allowlist LOOP
    IF to_regprocedure(v_fn) IS NOT NULL THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', v_fn);
    END IF;
  END LOOP;
END $$;

-- 5. Add strict caller authorization check inside get_effective_subscription
--    (allows service_role, platform admin, matching account, or trusted SECURITY DEFINER owner)
CREATE OR REPLACE FUNCTION public.get_effective_subscription(
  p_account_id uuid,
  p_category text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_now timestamptz := now();
  v_caller_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_auth_acc uuid := COALESCE(public.get_auth_account_id(), auth.uid());
  v_sub record;
  v_eff_status text;
  v_grace_days int;
  v_grace_end timestamptz;
  v_days_remaining int := NULL;
  v_limits jsonb;
  v_features jsonb;
  v_cat_override jsonb;
  v_ov record;
  v_usage jsonb;
  v_write_allowed boolean := false;
BEGIN
  IF p_account_id IS NULL THEN
    RETURN jsonb_build_object('found', false, 'error', 'ACCOUNT_ID_REQUIRED', 'server_now', v_now);
  END IF;

  IF v_caller_role <> 'service_role'
     AND auth.uid() IS NOT NULL
     AND NOT public.is_platform_admin()
     AND v_auth_acc IS DISTINCT FROM p_account_id THEN
    RAISE EXCEPTION 'UNAUTHORIZED_SUBSCRIPTION_READ' USING ERRCODE = '42501';
  END IF;

  SELECT s.*,
         p.code AS plan_code,
         p.name AS plan_name,
         p.tier_rank,
         p.sort_order,
         p.is_free_tier,
         p.catalog_version,
         p.max_businesses,
         p.max_branches,
         p.max_devices,
         p.max_staff,
         p.max_websites,
         p.cross_branch_reports,
         p.shared_members,
         p.branch_website_included,
         p.custom_website_included,
         p.lifetime_allowed,
         p.default_trial_days,
         p.grace_period_days,
         p.monthly_price_dzd,
         p.yearly_price_dzd,
         p.lifetime_price_dzd,
         p.currency,
         p.limits AS plan_limits,
         p.features AS plan_features,
         p.category_overrides AS plan_category_overrides,
         p.display_meta AS plan_display_meta
  INTO v_sub
  FROM public.account_subscriptions s
  JOIN public.subscription_plans p ON p.id = s.plan_id
  WHERE s.account_id = p_account_id
  LIMIT 1;

  v_usage := public.count_account_usage(p_account_id);

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'found', false,
      'account_id', p_account_id,
      'status', 'expired',
      'stored_status', 'none',
      'is_lifetime', false,
      'is_read_only', true,
      'write_allowed', false,
      'days_remaining', 0,
      'usage', v_usage,
      'server_now', v_now
    );
  END IF;

  v_grace_days := COALESCE(v_sub.grace_period_days, 7);

  IF v_sub.status IN ('suspended', 'cancelled') THEN
    v_eff_status := v_sub.status;
  ELSIF COALESCE(v_sub.is_lifetime, false) OR v_sub.billing_cycle = 'free' THEN
    v_eff_status := 'active';
    v_days_remaining := NULL;
  ELSIF v_sub.status = 'trialing' OR v_sub.billing_cycle = 'trial' THEN
    IF v_sub.trial_ends_at IS NOT NULL AND v_sub.trial_ends_at > v_now THEN
      v_eff_status := 'trialing';
      v_days_remaining := CEIL(EXTRACT(EPOCH FROM (v_sub.trial_ends_at - v_now)) / 86400.0)::int;
    ELSE
      v_grace_end := COALESCE(v_sub.grace_ends_at, v_sub.trial_ends_at + make_interval(days => v_grace_days));
      IF v_grace_end IS NOT NULL AND v_grace_end > v_now THEN
        v_eff_status := 'grace_period';
        v_days_remaining := CEIL(EXTRACT(EPOCH FROM (v_grace_end - v_now)) / 86400.0)::int;
      ELSE
        v_eff_status := 'expired';
        v_days_remaining := 0;
      END IF;
    END IF;
  ELSIF v_sub.current_period_end IS NOT NULL THEN
    IF v_sub.current_period_end > v_now THEN
      v_eff_status := 'active';
      v_days_remaining := CEIL(EXTRACT(EPOCH FROM (v_sub.current_period_end - v_now)) / 86400.0)::int;
    ELSE
      v_grace_end := COALESCE(v_sub.grace_ends_at, v_sub.current_period_end + make_interval(days => v_grace_days));
      IF v_grace_end IS NOT NULL AND v_grace_end > v_now THEN
        v_eff_status := 'grace_period';
        v_days_remaining := CEIL(EXTRACT(EPOCH FROM (v_grace_end - v_now)) / 86400.0)::int;
      ELSE
        v_eff_status := 'expired';
        v_days_remaining := 0;
      END IF;
    END IF;
  ELSE
    v_eff_status := v_sub.status;
  END IF;

  v_write_allowed := v_eff_status IN ('active', 'trialing', 'grace_period');

  v_limits := jsonb_build_object(
    'businesses', COALESCE(v_sub.max_businesses, 1),
    'branches', COALESCE(v_sub.max_branches, 1),
    'devices', COALESCE(v_sub.max_devices, 1),
    'staff', COALESCE(v_sub.max_staff, 3),
    'websites', COALESCE(v_sub.max_websites, 0)
  ) || COALESCE(v_sub.plan_limits, '{}'::jsonb);

  v_features := jsonb_build_object(
    'branch_website', COALESCE(v_sub.branch_website_included, false),
    'custom_website', COALESCE(v_sub.custom_website_included, false),
    'cross_branch_reports', COALESCE(v_sub.cross_branch_reports, false),
    'shared_members', COALESCE(v_sub.shared_members, false)
  ) || COALESCE(v_sub.plan_features, '{}'::jsonb);

  IF p_category IS NOT NULL AND v_sub.plan_category_overrides ? p_category THEN
    v_cat_override := v_sub.plan_category_overrides -> p_category;
    IF v_cat_override ? 'limits' THEN
      v_limits := v_limits || (v_cat_override -> 'limits');
    END IF;
    IF v_cat_override ? 'features' THEN
      v_features := v_features || (v_cat_override -> 'features');
    END IF;
  END IF;

  FOR v_ov IN
    SELECT override_type, key, value
    FROM public.account_entitlement_overrides
    WHERE account_id = p_account_id
      AND revoked_at IS NULL
      AND (expires_at IS NULL OR expires_at > v_now)
      AND (category IS NULL OR category = p_category)
    ORDER BY created_at ASC
  LOOP
    IF v_ov.override_type = 'limit' THEN
      v_limits := jsonb_set(v_limits, ARRAY[v_ov.key], v_ov.value, true);
    ELSE
      v_features := jsonb_set(v_features, ARRAY[v_ov.key], v_ov.value, true);
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'found', true,
    'id', v_sub.id,
    'subscription_id', v_sub.id,
    'account_id', v_sub.account_id,
    'plan_id', v_sub.plan_id,
    'plan_code', COALESCE(v_sub.plan_code, lower(replace(v_sub.plan_name, ' ', '_'))),
    'plan_name', v_sub.plan_name,
    'tier_rank', v_sub.tier_rank,
    'sort_order', v_sub.sort_order,
    'catalog_version', v_sub.catalog_version,
    'is_free_tier', COALESCE(v_sub.is_free_tier, false),
    'status', v_eff_status,
    'stored_status', v_sub.status,
    'raw_status', v_sub.status,
    'billing_cycle', v_sub.billing_cycle,
    'is_lifetime', COALESCE(v_sub.is_lifetime, false),
    'lifetime_allowed', COALESCE(v_sub.lifetime_allowed, false),
    'trial_started_at', v_sub.trial_started_at,
    'trial_ends_at', v_sub.trial_ends_at,
    'current_period_start', v_sub.current_period_start,
    'current_period_end', v_sub.current_period_end,
    'period_anchor_day', v_sub.period_anchor_day,
    'grace_ends_at', COALESCE(v_grace_end, v_sub.grace_ends_at),
    'grace_period_days', v_grace_days,
    'default_trial_days', COALESCE(v_sub.default_trial_days, 14),
    'activated_by_voucher', v_sub.activated_by_voucher,
    'days_remaining', v_days_remaining,
    'write_allowed', v_write_allowed,
    'is_read_only', NOT v_write_allowed,
    'limits', v_limits,
    'features', v_features,
    'effective_limits', v_limits,
    'effective_features', v_features,
    'display_meta', COALESCE(v_sub.plan_display_meta, '{}'::jsonb),
    'plan', jsonb_build_object(
      'id', v_sub.plan_id,
      'code', COALESCE(v_sub.plan_code, lower(replace(v_sub.plan_name, ' ', '_'))),
      'name', v_sub.plan_name,
      'tier_rank', v_sub.tier_rank,
      'sort_order', v_sub.sort_order,
      'catalog_version', v_sub.catalog_version,
      'is_free_tier', COALESCE(v_sub.is_free_tier, false),
      'max_businesses', COALESCE(v_sub.max_businesses, 1),
      'max_branches', COALESCE(v_sub.max_branches, 1),
      'max_devices', COALESCE(v_sub.max_devices, 1),
      'max_staff', COALESCE(v_sub.max_staff, 3),
      'max_websites', COALESCE(v_sub.max_websites, 0),
      'cross_branch_reports', COALESCE(v_sub.cross_branch_reports, false),
      'shared_members', COALESCE(v_sub.shared_members, false),
      'branch_website_included', COALESCE(v_sub.branch_website_included, false),
      'custom_website_included', COALESCE(v_sub.custom_website_included, false),
      'lifetime_allowed', COALESCE(v_sub.lifetime_allowed, false),
      'trial_days', COALESCE(v_sub.default_trial_days, 14),
      'grace_period_days', v_grace_days,
      'monthly_price_dzd', v_sub.monthly_price_dzd,
      'yearly_price_dzd', v_sub.yearly_price_dzd,
      'lifetime_price_dzd', v_sub.lifetime_price_dzd,
      'currency', COALESCE(v_sub.currency, 'DZD'),
      'limits', v_limits,
      'features', v_features,
      'category_overrides', COALESCE(v_sub.plan_category_overrides, '{}'::jsonb),
      'display_meta', COALESCE(v_sub.plan_display_meta, '{}'::jsonb)
    ),
    'usage', v_usage,
    'pending_plan_id', v_sub.pending_plan_id,
    'pending_billing_cycle', v_sub.pending_billing_cycle,
    'pending_effective_at', v_sub.pending_effective_at,
    'server_now', v_now
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_effective_subscription(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_effective_subscription(uuid, text) TO authenticated, service_role;

-- 6. Drop obsolete overloaded signatures (unused by current app/migrations)
DROP FUNCTION IF EXISTS public.generate_license_vouchers(integer, integer, text, text);
DROP FUNCTION IF EXISTS public.check_account_license_entitlement(uuid, text, integer);
DROP FUNCTION IF EXISTS public.redeem_license_voucher(uuid, text);

-- 7. Pin search_path = '' on pure trigger helper functions (zero unqualified table/extension refs)
DO $$
BEGIN
  IF to_regprocedure('public.fn_enforce_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.fn_enforce_updated_at() SET search_path = '';
  END IF;
  IF to_regprocedure('public.set_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.set_updated_at() SET search_path = '';
  END IF;
  IF to_regprocedure('public.fn_set_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.fn_set_updated_at() SET search_path = '';
  END IF;
END $$;

COMMIT;
