-- Onboarding Answers & Per-User Preferences Persistence
-- Migration: 202612180003_onboarding_responses_and_user_preferences.sql
--
-- Creates two dedicated, RLS-hardened tables:
--   1. public.user_preferences       — cross-device personal UI preferences per auth user
--   2. public.onboarding_responses   — complete queryable record of every onboarding answer
--
-- Also extends public.onboard_owner_account so phone, address, wilaya, onboarding answers,
-- and user preferences are persisted atomically on workspace provisioning.

-- ============================================================================
-- 1. public.user_preferences (1 row per authenticated user)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id uuid REFERENCES public.accounts(id) ON DELETE SET NULL,
  language text NOT NULL DEFAULT 'fr'
    CHECK (language IN ('fr', 'en', 'ar')),
  language_mode text NOT NULL DEFAULT 'auto'
    CHECK (language_mode IN ('auto', 'manual')),
  theme_mode text NOT NULL DEFAULT 'dark'
    CHECK (theme_mode IN ('dark', 'light', 'auto')),
  palette text NOT NULL DEFAULT 'default',
  density text NOT NULL DEFAULT 'default'
    CHECK (density IN ('compact', 'default', 'comfortable')),
  motion_tier text
    CHECK (motion_tier IS NULL OR motion_tier IN ('full', 'lite', 'off')),
  sound_muted boolean,
  sound_volume numeric(4,3)
    CHECK (sound_volume IS NULL OR (sound_volume >= 0 AND sound_volume <= 1)),
  preferences_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_preferences_account
  ON public.user_preferences (account_id);

ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_preferences_self_select ON public.user_preferences;
CREATE POLICY user_preferences_self_select
  ON public.user_preferences
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_platform_admin());

DROP POLICY IF EXISTS user_preferences_self_insert ON public.user_preferences;
CREATE POLICY user_preferences_self_insert
  ON public.user_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS user_preferences_self_update ON public.user_preferences;
CREATE POLICY user_preferences_self_update
  ON public.user_preferences
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE ON public.user_preferences TO authenticated;

-- ============================================================================
-- 2. public.onboarding_responses (Every answer from Steps 0..11)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.onboarding_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE,
  business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,

  -- Step 0: Admin Identity (never stores plaintext password)
  full_name text,
  email text,
  phone text,

  -- Language & Appearance preferences captured during onboarding
  language text CHECK (language IS NULL OR language IN ('fr', 'en', 'ar')),
  language_mode text CHECK (language_mode IS NULL OR language_mode IN ('auto', 'manual')),
  theme_mode text CHECK (theme_mode IS NULL OR theme_mode IN ('dark', 'light', 'auto')),
  palette text,

  -- Steps 1..7: Discovery answers (typed columns for analytics & querying)
  primary_frustration text,
  selected_goal_id text,
  daily_workflow text,
  team_scale text CHECK (team_scale IS NULL OR team_scale IN ('solo', 'small', 'mid', 'large')),
  settlement_style text,
  selected_trade_id text,
  catalog_search_query text,
  referral_source text,
  skipped_discovery boolean NOT NULL DEFAULT false,

  -- Stage 08: Recommendation & final selected category
  recommended_category text,
  recommendation_confidence integer
    CHECK (recommendation_confidence IS NULL OR (recommendation_confidence >= 0 AND recommendation_confidence <= 100)),
  selected_category text NOT NULL,

  -- Stage 09: Business profile
  business_name text,
  branch_name text,
  branch_address text,
  wilaya_code text,

  -- Stage 10: Plan / trial choice (never stores raw license keys in plaintext)
  plan_tier text,
  billing_cycle text,
  is_trial boolean NOT NULL DEFAULT true,
  voucher_code_supplied boolean NOT NULL DEFAULT false,

  -- Full JSON snapshot for forward compatibility
  answers_json jsonb NOT NULL DEFAULT '{}'::jsonb,

  completed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT onboarding_responses_business_id_key UNIQUE (business_id)
);

CREATE INDEX IF NOT EXISTS idx_onboarding_responses_user
  ON public.onboarding_responses (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_onboarding_responses_account
  ON public.onboarding_responses (account_id, completed_at DESC);

CREATE INDEX IF NOT EXISTS idx_onboarding_responses_category
  ON public.onboarding_responses (selected_category, wilaya_code);

CREATE UNIQUE INDEX IF NOT EXISTS uq_onboarding_responses_user_draft
  ON public.onboarding_responses (user_id)
  WHERE business_id IS NULL;

ALTER TABLE public.onboarding_responses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS onboarding_responses_select ON public.onboarding_responses;
CREATE POLICY onboarding_responses_select
  ON public.onboarding_responses
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR (account_id = public.get_auth_account_id() AND public.is_tenant_admin())
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS onboarding_responses_insert ON public.onboarding_responses;
CREATE POLICY onboarding_responses_insert
  ON public.onboarding_responses
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (account_id IS NULL OR account_id = public.get_auth_account_id() OR account_id = auth.uid())
  );

DROP POLICY IF EXISTS onboarding_responses_update ON public.onboarding_responses;
CREATE POLICY onboarding_responses_update
  ON public.onboarding_responses
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND (account_id IS NULL OR account_id = public.get_auth_account_id() OR account_id = auth.uid())
  );

GRANT SELECT, INSERT, UPDATE ON public.onboarding_responses TO authenticated;

-- ============================================================================
-- 3. Optional wilaya_code column on public.businesses for structured reporting
-- ============================================================================
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS wilaya_code text;

-- ============================================================================
-- 4. Extend public.onboard_owner_account to persist all onboarding data atomically
-- ============================================================================
DROP FUNCTION IF EXISTS public.onboard_owner_account(
  uuid, text, text, text, text, text, text, text, jsonb, text, text
);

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
  p_plan_code text DEFAULT 'essential'::text,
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
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_now timestamptz := now();
  v_uid uuid := auth.uid();
  v_caller_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_account_id uuid;
  v_business_id uuid;
  v_branch_id uuid;
  v_plan record;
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
BEGIN
  -- Require authenticated caller (or service_role) — never accept spoofed p_owner_id!
  IF v_caller_role <> 'service_role' THEN
    IF v_uid IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
    END IF;
    v_account_id := v_uid;
  ELSE
    v_account_id := COALESCE(p_owner_id, gen_random_uuid());
  END IF;

  -- Prevent existing staff members from accidentally creating a separate ghost owner account
  IF EXISTS (
    SELECT 1 FROM public.staff s
    WHERE s.auth_user_id = v_account_id
      AND s.deleted_at IS NULL
      AND lower(s.role) <> 'owner'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'STAFF_ACCOUNT_ALREADY_LINKED');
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

  PERFORM pg_advisory_xact_lock(hashtext('account:' || v_account_id::text));

  -- Resolve requested plan dynamically from live catalog
  SELECT * INTO v_plan FROM public.subscription_plans
  WHERE is_active = true AND code = lower(trim(COALESCE(p_plan_code, 'essential')))
  LIMIT 1;
  IF NOT FOUND THEN
    SELECT * INTO v_plan FROM public.subscription_plans
    WHERE is_active = true AND (is_free_tier = true OR code = 'free_web')
    ORDER BY sort_order ASC LIMIT 1;
  END IF;

  IF v_plan.is_free_tier OR v_cycle = 'free' THEN
    v_status := 'active';
    v_cycle := 'free';
    v_trial_ends := NULL;
  ELSE
    v_status := 'trialing';
    v_cycle := 'trial';
    v_trial_ends := v_now + make_interval(days => GREATEST(1, COALESCE(v_plan.default_trial_days, 14)));
  END IF;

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
    v_account_id, v_plan.id, v_status, v_cycle, false,
    CASE WHEN v_status = 'trialing' THEN v_now ELSE NULL END,
    v_trial_ends,
    v_now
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
  ON CONFLICT DO NOTHING;

  -- Persist initial business_configs row atomically with onboarding_context & business_size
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

  -- Persist cross-device personal user preferences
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

    -- Persist complete queryable onboarding responses record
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
      lower(trim(COALESCE(p_plan_code, 'essential'))),
      v_cycle,
      (v_status = 'trialing'),
      (p_voucher_code IS NOT NULL AND trim(p_voucher_code) <> ''),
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
    v_account_id, v_uid, 'onboarding',
    CASE WHEN v_status = 'trialing' THEN 'trial_started' ELSE 'reactivated' END,
    v_plan.id, v_status, v_cycle, v_now, v_trial_ends,
    'onboard:' || v_account_id::text
  ) ON CONFLICT (idempotency_key) DO NOTHING;

  -- If voucher code was supplied, fail explicitly instead of silently succeeding!
  IF p_voucher_code IS NOT NULL AND trim(p_voucher_code) <> '' THEN
    v_voucher_res := public.redeem_license_voucher(v_account_id, p_voucher_code, 'onboard_voucher:' || v_account_id::text);
    IF NOT COALESCE((v_voucher_res->>'success')::boolean, false) THEN
      RAISE EXCEPTION 'ONBOARD_VOUCHER_INVALID: %', COALESCE(v_voucher_res->>'message', 'Invalid voucher') USING ERRCODE = 'P0001';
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

GRANT EXECUTE ON FUNCTION public.onboard_owner_account(
  uuid, text, text, text, text, text, text, text, jsonb, text, text, text, text, text, jsonb, jsonb
) TO authenticated;
