-- Forward-only migration: Consolidate onboard_owner_account into a single
-- idempotent, hardened 16-arg RPC and upgrade resolve_auth_context for
-- verified-email staff auto-linking, multi-business + multi-branch spaces,
-- and must_change_password enforcement.
--
-- Migration: 202612240001_consolidate_auth_onboarding_multitenant.sql

BEGIN;

-- ============================================================================
-- 1. Drop legacy conflicting 11-arg overload of public.onboard_owner_account
--    so only ONE canonical 16-arg signature exists going forward.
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
        'onboard_voucher:' || v_account_id::text
      );
      IF NOT COALESCE((v_voucher_res->>'success')::boolean, false) THEN
        RAISE EXCEPTION 'ONBOARD_VOUCHER_INVALID: %', COALESCE(v_voucher_res->>'message', 'Invalid voucher')
          USING ERRCODE = 'P0001';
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

-- ============================================================================
-- 2. Upgrade public.resolve_auth_context:
--    - Auto-link unlinked public.staff rows ONLY when auth email is verified
--    - Resolve spaces across ALL employer accounts (multi-business + multi-branch)
--    - Surface must_change_password and authoritative has_password
--    - Keep agency_director classification consistent
-- ============================================================================
CREATE OR REPLACE FUNCTION public.resolve_auth_context(p_target_branch_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_email text := lower(trim(COALESCE(auth.jwt() ->> 'email', '')));
  v_email_verified boolean := false;
  v_has_password boolean := false;
  v_staff record;
  v_disabled_staff record;
  v_invite record;
  v_account record;
  v_available_spaces jsonb := '[]'::jsonb;
  v_biz_ids jsonb := '[]'::jsonb;
  v_br_ids jsonb := '[]'::jsonb;
  v_br_roles jsonb := '{}'::jsonb;
  v_effective_account_id uuid;
  v_effective_role text;
  v_effective_role_key text;
  v_effective_custom_title text;
  v_effective_staff_id uuid;
  v_effective_branch_id uuid;
  v_must_change_password boolean := false;
  v_eff jsonb;
  v_role_kind text;
  v_has_other_email_login boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'authenticated', false,
      'state', 'unauthenticated',
      'role_kind', 'unauthenticated',
      'has_password', false,
      'must_change_password', false,
      'available_spaces', '[]'::jsonb,
      'server_now', now()
    );
  END IF;

  SELECT
    COALESCE(u.encrypted_password IS NOT NULL AND btrim(u.encrypted_password) <> '', false),
    (u.email_confirmed_at IS NOT NULL),
    COALESCE(NULLIF(lower(trim(u.email)), ''), v_email)
  INTO v_has_password, v_email_verified, v_email
  FROM auth.users u
  WHERE u.id = v_uid
  LIMIT 1;
  v_has_password := COALESCE(v_has_password, false);
  v_email_verified := COALESCE(v_email_verified, false);

  -- 0. Verified-email auto-linking for unlinked active staff rows
  --    Never links unverified emails and never steals rows linked to another auth user.
  IF v_email_verified AND v_email <> '' THEN
    UPDATE public.staff s
       SET auth_user_id = v_uid,
           updated_at = now()
     WHERE s.auth_user_id IS NULL
       AND s.deleted_at IS NULL
       AND s.is_active = true
       AND COALESCE(s.can_login_email, true) = true
       AND COALESCE(lower(s.status), 'active') NOT IN ('frozen', 'terminated')
       AND lower(trim(COALESCE(s.email, ''))) = v_email;
  END IF;

  -- 1. Build ALL active spaces across ALL employer accounts & owned businesses
  WITH my_staff_rows AS (
    SELECT s.*
      FROM public.staff s
     WHERE s.deleted_at IS NULL
       AND s.is_active = true
       AND COALESCE(lower(s.status), 'active') NOT IN ('frozen', 'terminated')
       AND (
         s.auth_user_id = v_uid
         OR (
           v_email_verified
           AND v_email <> ''
           AND lower(trim(COALESCE(s.email, ''))) = v_email
           AND COALESCE(s.can_login_email, true) = true
         )
       )
  ),
  direct_and_all_branch_spaces AS (
    -- Owner / agency_director rows unlock all active branches of their account
    SELECT
      br.account_id,
      b.id AS business_id,
      COALESCE(NULLIF(trim(b.display_name), ''), b.name) AS business_name,
      b.category AS business_category,
      b.logo_url AS business_logo_url,
      br.id AS branch_id,
      br.name AS branch_name,
      br.code AS branch_code,
      br.address AS branch_address,
      COALESCE(br.is_main_branch, false) AS is_main_branch,
      sr.id AS staff_id,
      COALESCE(NULLIF(trim(sba.role), ''), sr.role) AS role,
      COALESCE(NULLIF(trim(sba.role), ''), NULLIF(trim(sr.role_key), ''), sr.role) AS role_key,
      NULLIF(trim(sr.custom_job_title), '') AS custom_job_title,
      COALESCE(sr.must_change_password, false) AS must_change_password,
      1 AS prio
    FROM my_staff_rows sr
    JOIN public.branches br
      ON br.account_id = sr.account_id
     AND br.deleted_at IS NULL
     AND COALESCE(br.is_active, true) = true
     AND br.archived_at IS NULL
     AND COALESCE(lower(br.operational_status), 'active') <> 'archived'
    JOIN public.businesses b
      ON b.id = br.business_id
     AND b.deleted_at IS NULL
     AND COALESCE(b.is_active, true) = true
     AND b.archived_at IS NULL
    LEFT JOIN public.staff_branch_assignments sba
      ON sba.staff_id = sr.id
     AND sba.branch_id = br.id
     AND sba.deleted_at IS NULL
    WHERE lower(sr.role) IN ('owner', 'agency_director')

    UNION ALL

    -- Assigned branch rows via staff_branch_assignments
    SELECT
      br.account_id,
      b.id AS business_id,
      COALESCE(NULLIF(trim(b.display_name), ''), b.name) AS business_name,
      b.category AS business_category,
      b.logo_url AS business_logo_url,
      br.id AS branch_id,
      br.name AS branch_name,
      br.code AS branch_code,
      br.address AS branch_address,
      COALESCE(br.is_main_branch, false) AS is_main_branch,
      sr.id AS staff_id,
      COALESCE(NULLIF(trim(sba.role), ''), sr.role) AS role,
      COALESCE(NULLIF(trim(sba.role), ''), NULLIF(trim(sr.role_key), ''), sr.role) AS role_key,
      NULLIF(trim(sr.custom_job_title), '') AS custom_job_title,
      COALESCE(sr.must_change_password, false) AS must_change_password,
      2 AS prio
    FROM my_staff_rows sr
    JOIN public.staff_branch_assignments sba
      ON sba.staff_id = sr.id
     AND sba.deleted_at IS NULL
    JOIN public.branches br
      ON br.id = sba.branch_id
     AND br.account_id = sr.account_id
     AND br.deleted_at IS NULL
     AND COALESCE(br.is_active, true) = true
     AND br.archived_at IS NULL
     AND COALESCE(lower(br.operational_status), 'active') <> 'archived'
    JOIN public.businesses b
      ON b.id = br.business_id
     AND b.deleted_at IS NULL
     AND COALESCE(b.is_active, true) = true
     AND b.archived_at IS NULL

    UNION ALL

    -- Direct home branch rows on public.staff
    SELECT
      br.account_id,
      b.id AS business_id,
      COALESCE(NULLIF(trim(b.display_name), ''), b.name) AS business_name,
      b.category AS business_category,
      b.logo_url AS business_logo_url,
      br.id AS branch_id,
      br.name AS branch_name,
      br.code AS branch_code,
      br.address AS branch_address,
      COALESCE(br.is_main_branch, false) AS is_main_branch,
      sr.id AS staff_id,
      sr.role AS role,
      COALESCE(NULLIF(trim(sr.role_key), ''), sr.role) AS role_key,
      NULLIF(trim(sr.custom_job_title), '') AS custom_job_title,
      COALESCE(sr.must_change_password, false) AS must_change_password,
      3 AS prio
    FROM my_staff_rows sr
    JOIN public.branches br
      ON br.id = sr.branch_id
     AND br.account_id = sr.account_id
     AND br.deleted_at IS NULL
     AND COALESCE(br.is_active, true) = true
     AND br.archived_at IS NULL
     AND COALESCE(lower(br.operational_status), 'active') <> 'archived'
    JOIN public.businesses b
      ON b.id = br.business_id
     AND b.deleted_at IS NULL
     AND COALESCE(b.is_active, true) = true
     AND b.archived_at IS NULL
    WHERE COALESCE(sr.can_login_email, true) = true
  ),
  dedup_spaces AS (
    SELECT DISTINCT ON (branch_id)
      account_id, business_id, business_name, business_category, business_logo_url,
      branch_id, branch_name, branch_code, branch_address, is_main_branch,
      staff_id, role, role_key, custom_job_title, must_change_password
    FROM direct_and_all_branch_spaces
    ORDER BY branch_id, (lower(role) = 'owner') DESC, prio ASC
  )
  SELECT
    COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'account_id', d.account_id,
          'business_id', d.business_id,
          'business_name', d.business_name,
          'business_category', d.business_category,
          'business_logo_url', d.business_logo_url,
          'branch_id', d.branch_id,
          'branch_name', d.branch_name,
          'branch_code', d.branch_code,
          'branch_address', d.branch_address,
          'is_main_branch', d.is_main_branch,
          'staff_id', d.staff_id,
          'role', d.role,
          'role_key', d.role_key,
          'custom_job_title', d.custom_job_title,
          'must_change_password', d.must_change_password
        )
        ORDER BY d.is_main_branch DESC, d.business_name ASC, d.branch_name ASC
      ),
      '[]'::jsonb
    ),
    COALESCE(jsonb_agg(DISTINCT d.business_id), '[]'::jsonb),
    COALESCE(jsonb_agg(DISTINCT d.branch_id), '[]'::jsonb),
    COALESCE(jsonb_object_agg(d.branch_id::text, d.role), '{}'::jsonb),
    COALESCE(bool_or(d.must_change_password), false)
  INTO v_available_spaces, v_biz_ids, v_br_ids, v_br_roles, v_must_change_password
  FROM dedup_spaces d;

  SELECT s.*
  INTO v_staff
  FROM public.staff s
  WHERE s.auth_user_id = v_uid
    AND s.is_active = true
    AND s.deleted_at IS NULL
    AND COALESCE(lower(s.status), 'active') NOT IN ('frozen', 'terminated')
  ORDER BY (lower(s.role) = 'owner') DESC, COALESCE(s.can_login_email, true) DESC, s.created_at ASC
  LIMIT 1;

  IF FOUND AND jsonb_array_length(v_available_spaces) > 0 THEN
    -- Select target branch space if provided & authorized, else first space if only 1
    IF p_target_branch_id IS NOT NULL THEN
      SELECT
        (elem ->> 'account_id')::uuid,
        (elem ->> 'branch_id')::uuid,
        (elem ->> 'staff_id')::uuid,
        NULLIF(trim(elem ->> 'role'), ''),
        NULLIF(trim(elem ->> 'role_key'), ''),
        NULLIF(trim(elem ->> 'custom_job_title'), ''),
        COALESCE((elem ->> 'must_change_password')::boolean, false)
      INTO
        v_effective_account_id,
        v_effective_branch_id,
        v_effective_staff_id,
        v_effective_role,
        v_effective_role_key,
        v_effective_custom_title,
        v_must_change_password
      FROM jsonb_array_elements(v_available_spaces) AS elem
      WHERE (elem ->> 'branch_id')::uuid = p_target_branch_id
      LIMIT 1;
    END IF;

    IF v_effective_branch_id IS NULL AND jsonb_array_length(v_available_spaces) = 1 THEN
      v_effective_account_id := (v_available_spaces -> 0 ->> 'account_id')::uuid;
      v_effective_branch_id := (v_available_spaces -> 0 ->> 'branch_id')::uuid;
      v_effective_staff_id := COALESCE((v_available_spaces -> 0 ->> 'staff_id')::uuid, v_staff.id);
      v_effective_role := COALESCE(NULLIF(trim(v_available_spaces -> 0 ->> 'role'), ''), v_staff.role);
      v_effective_role_key := COALESCE(NULLIF(trim(v_available_spaces -> 0 ->> 'role_key'), ''), v_effective_role);
      v_effective_custom_title := NULLIF(trim(v_available_spaces -> 0 ->> 'custom_job_title'), '');
      v_must_change_password := COALESCE((v_available_spaces -> 0 ->> 'must_change_password')::boolean, false);
    END IF;

    v_effective_account_id := COALESCE(v_effective_account_id, v_staff.account_id);
    v_effective_staff_id := COALESCE(v_effective_staff_id, v_staff.id);
    v_effective_role := COALESCE(v_effective_role, v_staff.role);
    v_effective_role_key := COALESCE(v_effective_role_key, NULLIF(trim(v_staff.role_key), ''), v_effective_role);
    v_role_kind := CASE WHEN lower(v_effective_role) IN ('owner', 'agency_director') THEN 'owner' ELSE 'staff' END;
    v_eff := public.get_effective_subscription(v_effective_account_id, NULL);

    RETURN jsonb_build_object(
      'authenticated', true,
      'state', v_role_kind,
      'role_kind', v_role_kind,
      'auth_user_id', v_uid,
      'account_id', v_effective_account_id,
      'staff_id', v_effective_staff_id,
      'role', v_effective_role,
      'role_key', v_effective_role_key,
      'staff_role', v_effective_role,
      'custom_job_title', v_effective_custom_title,
      'branch_id', v_effective_branch_id,
      'full_name', v_staff.full_name,
      'email', COALESCE(v_staff.email, v_email),
      'has_password', v_has_password,
      'must_change_password', v_must_change_password,
      'allowed_business_ids', v_biz_ids,
      'allowed_branch_ids', v_br_ids,
      'branch_roles', v_br_roles,
      'available_spaces', v_available_spaces,
      'effective_subscription', v_eff,
      'server_now', now()
    );
  END IF;

  -- 1b. Suspended / frozen / terminated staff binding MUST return disabled
  SELECT s.id, s.account_id, s.role, s.status, s.is_active
  INTO v_disabled_staff
  FROM public.staff s
  WHERE s.auth_user_id = v_uid
    AND s.deleted_at IS NULL
    AND (s.is_active = false OR COALESCE(lower(s.status), 'active') IN ('frozen', 'terminated'))
    AND NOT EXISTS (
      SELECT 1 FROM public.accounts a
      WHERE a.id = v_uid AND a.is_active = true AND a.deleted_at IS NULL
    )
  ORDER BY s.updated_at DESC NULLS LAST, s.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'authenticated', false,
      'state', 'disabled',
      'role_kind', 'disabled',
      'auth_user_id', v_uid,
      'account_id', v_disabled_staff.account_id,
      'staff_id', v_disabled_staff.id,
      'reason', COALESCE(NULLIF(lower(v_disabled_staff.status), ''), 'inactive'),
      'has_password', v_has_password,
      'must_change_password', false,
      'available_spaces', '[]'::jsonb,
      'server_now', now()
    );
  END IF;

  -- 2. Pending unaccepted staff invitation matching verified email
  IF v_email <> '' THEN
    SELECT si.*, a.full_name AS account_name
    INTO v_invite
    FROM public.staff_invites si
    LEFT JOIN public.accounts a ON a.id = si.account_id
    WHERE lower(trim(si.email)) = v_email
      AND si.accepted_at IS NULL
      AND si.revoked_at IS NULL
      AND si.expires_at > now()
    ORDER BY si.created_at DESC
    LIMIT 1;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'authenticated', true,
        'state', 'invite_pending',
        'role_kind', 'invite_pending',
        'auth_user_id', v_uid,
        'account_id', v_invite.account_id,
        'account_name', v_invite.account_name,
        'invite_id', v_invite.id,
        'email', v_invite.email,
        'role', v_invite.role,
        'branch_id', v_invite.branch_id,
        'has_password', v_has_password,
        'must_change_password', false,
        'available_spaces', '[]'::jsonb,
        'server_now', now()
      );
    END IF;
  END IF;

  -- 3. Own active owner account (if businesses exist or account row exists)
  SELECT * INTO v_account
  FROM public.accounts a
  WHERE a.id = v_uid AND a.deleted_at IS NULL
  LIMIT 1;

  IF FOUND THEN
    IF NOT COALESCE(v_account.is_active, true) THEN
      RETURN jsonb_build_object(
        'authenticated', false,
        'state', 'disabled',
        'role_kind', 'disabled',
        'auth_user_id', v_uid,
        'account_id', v_account.id,
        'reason', 'account_disabled',
        'has_password', v_has_password,
        'must_change_password', false,
        'available_spaces', '[]'::jsonb,
        'server_now', now()
      );
    END IF;

    -- Require onboarding if account row exists with zero active businesses
    IF NOT EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.account_id = v_account.id AND b.deleted_at IS NULL
    ) THEN
      RETURN jsonb_build_object(
        'authenticated', true,
        'state', 'onboarding_required',
        'role_kind', 'onboarding_required',
        'auth_user_id', v_uid,
        'account_id', NULL,
        'email', v_email,
        'has_password', v_has_password,
        'must_change_password', false,
        'available_spaces', '[]'::jsonb,
        'server_now', now()
      );
    END IF;

    v_eff := public.get_effective_subscription(v_account.id, NULL);
    RETURN jsonb_build_object(
      'authenticated', true,
      'state', 'owner',
      'role_kind', 'owner',
      'auth_user_id', v_uid,
      'account_id', v_account.id,
      'full_name', v_account.full_name,
      'email', COALESCE(v_account.email, v_email),
      'role', 'owner',
      'role_key', 'owner',
      'has_password', v_has_password,
      'must_change_password', false,
      'allowed_business_ids', v_biz_ids,
      'allowed_branch_ids', v_br_ids,
      'branch_roles', v_br_roles,
      'available_spaces', v_available_spaces,
      'effective_subscription', v_eff,
      'server_now', now()
    );
  END IF;

  -- 4. Email login disabled check
  SELECT EXISTS (
    SELECT 1 FROM public.staff s
    WHERE lower(trim(COALESCE(s.email, ''))) = v_email
      AND v_email <> ''
      AND s.deleted_at IS NULL
      AND s.is_active = true
      AND COALESCE(s.can_login_email, true) = false
  ) INTO v_has_other_email_login;

  IF v_has_other_email_login THEN
    RETURN jsonb_build_object(
      'authenticated', false,
      'state', 'disabled',
      'role_kind', 'disabled',
      'auth_user_id', v_uid,
      'reason', 'email_login_disabled',
      'has_password', v_has_password,
      'must_change_password', false,
      'available_spaces', '[]'::jsonb,
      'server_now', now()
    );
  END IF;

  -- 5. Brand-new authenticated user -> onboarding_required
  RETURN jsonb_build_object(
    'authenticated', true,
    'state', 'onboarding_required',
    'role_kind', 'onboarding_required',
    'auth_user_id', v_uid,
    'account_id', NULL,
    'email', v_email,
    'has_password', v_has_password,
    'must_change_password', false,
    'available_spaces', '[]'::jsonb,
    'server_now', now()
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.resolve_auth_context(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolve_auth_context(uuid) TO authenticated, service_role;

COMMIT;
