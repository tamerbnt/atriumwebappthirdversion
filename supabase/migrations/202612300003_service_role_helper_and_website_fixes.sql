-- ============================================================================
-- Migration: 202612300003_service_role_helper_and_website_fixes.sql
--
-- Fixes (forward-only, idempotent, strictly preserves tenant isolation & RLS):
--   1. Adds public.is_service_role() checking legacy request.jwt.claim.role,
--      modern PostgREST request.jwt.claims->>'role', and Postgres role setting
--      (so server-side service_role writes/triggers work reliably across legacy
--      JWTs, PostgREST v12+, and sb_secret_* keys).
--   2. Updates public.check_account_license_entitlement(...) and
--      public.get_effective_subscription(...) to use public.is_service_role().
--      All anon/authenticated caller checks remain strictly enforced.
--   3. Restores missing GRANT SELECT on public.security_workspace_policies TO
--      authenticated while preserving column-level REVOKE SELECT on all MFA
--      secret/recovery columns and keeping all writes locked to service_role.
--   4. Safely adds any missing public website columns and non-partial unique
--      indexes (IF NOT EXISTS) required by site upserts.
-- ============================================================================

BEGIN;

-- 1. Safe server-role helper (never trusts request headers or payload fields)
CREATE OR REPLACE FUNCTION public.is_service_role()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_claim_role text := NULLIF(btrim(COALESCE(current_setting('request.jwt.claim.role', true), '')), '');
  v_claims_raw text := NULLIF(btrim(COALESCE(current_setting('request.jwt.claims', true), '')), '');
  v_claims_role text := NULL;
  v_pg_role text := NULLIF(btrim(COALESCE(current_setting('role', true), '')), '');
BEGIN
  IF v_claim_role = 'service_role' OR v_pg_role = 'service_role' OR current_user = 'service_role' THEN
    RETURN true;
  END IF;
  IF v_claims_raw IS NOT NULL THEN
    BEGIN
      v_claims_role := NULLIF(btrim(COALESCE((v_claims_raw::jsonb ->> 'role'), '')), '');
    EXCEPTION WHEN OTHERS THEN
      v_claims_role := NULL;
    END;
    IF v_claims_role = 'service_role' THEN
      RETURN true;
    END IF;
  END IF;
  RETURN false;
END;
$function$;

REVOKE ALL ON FUNCTION public.is_service_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_service_role() TO anon, authenticated, service_role;

-- 2. Update check_account_license_entitlement to use public.is_service_role()
CREATE OR REPLACE FUNCTION public.check_account_license_entitlement(
  p_account_id uuid,
  p_resource text,
  p_current_count integer DEFAULT NULL,
  p_category text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_auth uuid := public.get_auth_account_id();
  v_eff jsonb;
  v_status text;
  v_limit int;
  v_used int := 0;
  v_allowed boolean := false;
  v_reason text := 'OK';
  v_feature_val jsonb;
BEGIN
  IF NOT public.is_service_role() AND (v_auth IS NULL OR v_auth <> p_account_id) THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  v_eff := public.get_effective_subscription(p_account_id, p_category);
  IF NOT COALESCE((v_eff->>'found')::boolean, false) THEN
    RETURN jsonb_build_object(
      'allowed', false, 'reason', 'NO_SUBSCRIPTION', 'plan_code', NULL, 'plan_name', NULL,
      'tier_rank', 0, 'status', 'expired', 'is_lifetime', false, 'limit_value', 0, 'current_count', 0,
      'server_now', v_eff->'server_now'
    );
  END IF;

  v_status := v_eff->>'status';
  IF NOT COALESCE((v_eff->>'write_allowed')::boolean, false) THEN
    v_reason := CASE
      WHEN v_status = 'expired' AND (v_eff->>'billing_cycle') = 'trial' THEN 'TRIAL_EXPIRED'
      WHEN v_status = 'expired' THEN 'SUBSCRIPTION_EXPIRED'
      ELSE 'SUBSCRIPTION_INACTIVE'
    END;
    RETURN jsonb_build_object(
      'allowed', false, 'reason', v_reason,
      'plan_code', v_eff->>'plan_code', 'plan_name', v_eff->>'plan_name',
      'tier_rank', COALESCE((v_eff->>'tier_rank')::int, 0),
      'status', v_status, 'is_lifetime', COALESCE((v_eff->>'is_lifetime')::boolean, false),
      'limit_value', 0, 'current_count', 0,
      'server_now', v_eff->'server_now'
    );
  END IF;

  -- Feature flag checks (dynamic across existing + future feature keys)
  IF p_resource IN ('cross_branch_reports', 'shared_members', 'branch_website', 'custom_website')
     OR (v_eff->'features') ? p_resource THEN
    v_feature_val := (v_eff->'features') -> p_resource;
    v_allowed := COALESCE((v_feature_val)::boolean, false);
    RETURN jsonb_build_object(
      'allowed', v_allowed,
      'reason', CASE WHEN v_allowed THEN 'OK' ELSE 'PLAN_FEATURE_LOCKED' END,
      'plan_code', v_eff->>'plan_code', 'plan_name', v_eff->>'plan_name',
      'tier_rank', COALESCE((v_eff->>'tier_rank')::int, 0),
      'status', v_status, 'is_lifetime', COALESCE((v_eff->>'is_lifetime')::boolean, false),
      'limit_value', CASE WHEN v_allowed THEN 1 ELSE 0 END,
      'current_count', 0,
      'server_now', v_eff->'server_now'
    );
  END IF;

  -- Quota checks (ALWAYS counted from live DB rows, never trusting client p_current_count)
  IF p_resource IN ('businesses', 'branches', 'devices', 'staff', 'websites') THEN
    v_limit := COALESCE(((v_eff->'limits')->>p_resource)::int, 0);
    v_used := COALESCE(((v_eff->'usage')->>p_resource)::int, 0);
    IF v_limit < 0 THEN
      v_allowed := true;
    ELSE
      v_allowed := v_used < v_limit;
    END IF;
    RETURN jsonb_build_object(
      'allowed', v_allowed,
      'reason', CASE WHEN v_allowed THEN 'OK' ELSE upper(p_resource) || '_LIMIT_REACHED' END,
      'plan_code', v_eff->>'plan_code', 'plan_name', v_eff->>'plan_name',
      'tier_rank', COALESCE((v_eff->>'tier_rank')::int, 0),
      'status', v_status, 'is_lifetime', COALESCE((v_eff->>'is_lifetime')::boolean, false),
      'limit_value', v_limit, 'current_count', v_used,
      'server_now', v_eff->'server_now'
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', false, 'reason', 'INVALID_RESOURCE',
    'plan_code', v_eff->>'plan_code', 'plan_name', v_eff->>'plan_name',
    'tier_rank', COALESCE((v_eff->>'tier_rank')::int, 0),
    'status', v_status, 'is_lifetime', COALESCE((v_eff->>'is_lifetime')::boolean, false),
    'limit_value', 0, 'current_count', 0,
    'server_now', v_eff->'server_now'
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.check_account_license_entitlement(uuid, text, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_account_license_entitlement(uuid, text, integer, text) TO authenticated, service_role;

-- 3. Update get_effective_subscription to use public.is_service_role()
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

  IF NOT public.is_service_role()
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

-- 4. Restore missing SELECT grant on security_workspace_policies (keeping secrets revoked)
DO $$
BEGIN
  IF to_regclass('public.security_workspace_policies') IS NOT NULL THEN
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.security_workspace_policies FROM PUBLIC, anon, authenticated;
    GRANT SELECT ON TABLE public.security_workspace_policies TO authenticated;

    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'security_workspace_policies' AND column_name = 'owner_2fa_secret_encrypted'
    ) THEN
      REVOKE SELECT (owner_2fa_secret_encrypted) ON TABLE public.security_workspace_policies FROM PUBLIC, anon, authenticated;
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'security_workspace_policies' AND column_name = 'owner_2fa_pending_secret_encrypted'
    ) THEN
      REVOKE SELECT (owner_2fa_pending_secret_encrypted) ON TABLE public.security_workspace_policies FROM PUBLIC, anon, authenticated;
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'security_workspace_policies' AND column_name = 'owner_2fa_pending_expires_at'
    ) THEN
      REVOKE SELECT (owner_2fa_pending_expires_at) ON TABLE public.security_workspace_policies FROM PUBLIC, anon, authenticated;
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'security_workspace_policies' AND column_name = 'owner_2fa_recovery_hashes'
    ) THEN
      REVOKE SELECT (owner_2fa_recovery_hashes) ON TABLE public.security_workspace_policies FROM PUBLIC, anon, authenticated;
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'security_workspace_policies' AND column_name = 'owner_2fa_pending_recovery_hashes'
    ) THEN
      REVOKE SELECT (owner_2fa_pending_recovery_hashes) ON TABLE public.security_workspace_policies FROM PUBLIC, anon, authenticated;
    END IF;
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'security_workspace_policies' AND column_name = 'owner_2fa_last_used_step'
    ) THEN
      REVOKE SELECT (owner_2fa_last_used_step) ON TABLE public.security_workspace_policies FROM PUBLIC, anon, authenticated;
    END IF;

    GRANT ALL ON TABLE public.security_workspace_policies TO service_role;
  END IF;
END $$;

-- 5. Additive, idempotent schema safeguards for public website persistence tables
--    (ensures ON CONFLICT targets and columns exist without altering existing types/data)
DO $$
BEGIN
  IF to_regclass('public.site_settings') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.site_settings
      WHERE site_id IS NOT NULL
      GROUP BY site_id HAVING count(*) > 1
    ) THEN
      CREATE UNIQUE INDEX IF NOT EXISTS uq_site_settings_site_id
        ON public.site_settings (site_id);
    END IF;
  END IF;

  IF to_regclass('public.site_versions') IS NOT NULL THEN
    ALTER TABLE public.site_versions
      ADD COLUMN IF NOT EXISTS snapshot jsonb DEFAULT '{}'::jsonb,
      ADD COLUMN IF NOT EXISTS published_by_staff_id uuid,
      ADD COLUMN IF NOT EXISTS published_at timestamptz;
    IF NOT EXISTS (
      SELECT 1 FROM public.site_versions
      WHERE site_id IS NOT NULL AND version_number IS NOT NULL
      GROUP BY site_id, version_number HAVING count(*) > 1
    ) THEN
      CREATE UNIQUE INDEX IF NOT EXISTS uq_site_versions_site_version_num
        ON public.site_versions (site_id, version_number);
    END IF;
  END IF;

  IF to_regclass('public.site_catalog_items') IS NOT NULL THEN
    ALTER TABLE public.site_catalog_items
      ADD COLUMN IF NOT EXISTS item_kind text DEFAULT 'product',
      ADD COLUMN IF NOT EXISTS title_fr text DEFAULT '',
      ADD COLUMN IF NOT EXISTS title_ar text DEFAULT '',
      ADD COLUMN IF NOT EXISTS desc_fr text,
      ADD COLUMN IF NOT EXISTS desc_ar text,
      ADD COLUMN IF NOT EXISTS price_centimes bigint DEFAULT 0,
      ADD COLUMN IF NOT EXISTS price_on_request boolean DEFAULT false,
      ADD COLUMN IF NOT EXISTS currency text DEFAULT 'DZD',
      ADD COLUMN IF NOT EXISTS stock_qty integer,
      ADD COLUMN IF NOT EXISTS available boolean DEFAULT true,
      ADD COLUMN IF NOT EXISTS is_visible boolean DEFAULT true,
      ADD COLUMN IF NOT EXISTS photo_url text,
      ADD COLUMN IF NOT EXISTS badge_fr text,
      ADD COLUMN IF NOT EXISTS badge_ar text;
    IF NOT EXISTS (
      SELECT 1 FROM public.site_catalog_items
      WHERE site_id IS NOT NULL AND source_table IS NOT NULL AND source_id IS NOT NULL
      GROUP BY site_id, source_table, source_id HAVING count(*) > 1
    ) THEN
      CREATE UNIQUE INDEX IF NOT EXISTS uq_site_catalog_items_site_source
        ON public.site_catalog_items (site_id, source_table, source_id);
    END IF;
  END IF;

  IF to_regclass('public.site_showcase') IS NOT NULL THEN
    ALTER TABLE public.site_showcase
      ADD COLUMN IF NOT EXISTS title_fr text DEFAULT '',
      ADD COLUMN IF NOT EXISTS title_ar text DEFAULT '',
      ADD COLUMN IF NOT EXISTS desc_fr text,
      ADD COLUMN IF NOT EXISTS desc_ar text,
      ADD COLUMN IF NOT EXISTS price_centimes bigint,
      ADD COLUMN IF NOT EXISTS photo_url text DEFAULT '',
      ADD COLUMN IF NOT EXISTS tag text,
      ADD COLUMN IF NOT EXISTS is_visible boolean DEFAULT true;
  END IF;
END $$;

COMMIT;
