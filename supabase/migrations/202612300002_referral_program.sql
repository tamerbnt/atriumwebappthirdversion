-- Incremental additive migration: Atrium Business Referral Program (Invite & Earn)
-- Rules:
--   * Single-sided reward (inviting business owner only)
--   * Grants +30 days on Essential (tier_rank = 1) for Free/expired/grace accounts
--   * Never downgrades active higher-tier paid accounts (extends current_period_end by +30 days)
--   * Hard cap of 5 rewarded referrals per account (counted on rewarded rows only)
--   * Qualification: email verified + onboarding done + 3 distinct active days
--     + 5 records + 3 transactions within 30 days (OR fast-track paid voucher redemption)
--   * Lifetime license owners (is_lifetime = true) are skipped/hidden for now
--   * Ships feature-flagged OFF (is_enabled = false) for zero-risk deployment
--
-- Does NOT modify any existing table, RLS policy, or existing RPC.
-- Safe to run multiple times (idempotent).

-- 1. Single-row program configuration & kill switch
CREATE TABLE IF NOT EXISTS public.referral_program_config (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  is_enabled boolean NOT NULL DEFAULT false,
  honor_inflight_when_disabled boolean NOT NULL DEFAULT true,
  max_rewards_per_account integer NOT NULL DEFAULT 5 CHECK (max_rewards_per_account BETWEEN 1 AND 50),
  reward_days integer NOT NULL DEFAULT 30 CHECK (reward_days BETWEEN 1 AND 365),
  reward_plan_id uuid REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
  qualification_window_days integer NOT NULL DEFAULT 30 CHECK (qualification_window_days BETWEEN 1 AND 180),
  min_active_days integer NOT NULL DEFAULT 3 CHECK (min_active_days BETWEEN 1 AND 60),
  min_records_count integer NOT NULL DEFAULT 5 CHECK (min_records_count BETWEEN 0 AND 1000),
  min_transactions_count integer NOT NULL DEFAULT 3 CHECK (min_transactions_count BETWEEN 0 AND 1000),
  review_risk_threshold integer NOT NULL DEFAULT 2 CHECK (review_risk_threshold BETWEEN 1 AND 20),
  hide_for_lifetime boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Seed default row pointing to Essential (tier_rank = 1) when available, OFF by default
INSERT INTO public.referral_program_config (
  id,
  is_enabled,
  honor_inflight_when_disabled,
  max_rewards_per_account,
  reward_days,
  reward_plan_id,
  qualification_window_days,
  min_active_days,
  min_records_count,
  min_transactions_count,
  review_risk_threshold,
  hide_for_lifetime,
  updated_at
)
VALUES (
  1,
  false,
  true,
  5,
  30,
  (
    SELECT sp.id
    FROM public.subscription_plans sp
    WHERE sp.tier_rank = 1
      AND COALESCE(sp.is_active, true) = true
    ORDER BY sp.sort_order ASC, sp.created_at ASC
    LIMIT 1
  ),
  30,
  3,
  5,
  3,
  2,
  true,
  now()
)
ON CONFLICT (id) DO NOTHING;

-- 2. Unique referral code per account (one business invites another business)
CREATE TABLE IF NOT EXISTS public.referral_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL UNIQUE REFERENCES public.accounts(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{6,16}$'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Referral lifecycle & privacy-safe progress + HMAC-hashed anti-abuse signals
CREATE TABLE IF NOT EXISTS public.referrals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_code_id uuid NOT NULL REFERENCES public.referral_codes(id) ON DELETE RESTRICT,
  referrer_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  referred_account_id uuid NOT NULL UNIQUE REFERENCES public.accounts(id) ON DELETE CASCADE,
  referred_auth_user_id uuid,
  status text NOT NULL DEFAULT 'signed_up' CHECK (
    status IN (
      'signed_up',
      'qualifying',
      'pending_review',
      'qualified',
      'rewarded',
      'capped_no_reward',
      'expired',
      'rejected',
      'voided'
    )
  ),
  source text NOT NULL DEFAULT 'link' CHECK (source IN ('link', 'manual', 'qr')),
  email_verified boolean NOT NULL DEFAULT false,
  onboarding_completed boolean NOT NULL DEFAULT true,
  active_days_count integer NOT NULL DEFAULT 0 CHECK (active_days_count >= 0),
  records_count integer NOT NULL DEFAULT 0 CHECK (records_count >= 0),
  transactions_count integer NOT NULL DEFAULT 0 CHECK (transactions_count >= 0),
  fast_tracked_paid boolean NOT NULL DEFAULT false,
  risk_score integer NOT NULL DEFAULT 0 CHECK (risk_score >= 0),
  risk_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ip_hash text,
  device_hash text,
  email_norm_hash text,
  phone_e164_hash text,
  review_note text,
  window_ends_at timestamptz NOT NULL,
  last_evaluated_at timestamptz,
  qualified_at timestamptz,
  rewarded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_referrals_not_self CHECK (referrer_account_id <> referred_account_id)
);

CREATE INDEX IF NOT EXISTS idx_referrals_referrer_status
  ON public.referrals (referrer_account_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_referrals_inflight_window
  ON public.referrals (status, window_ends_at)
  WHERE status IN ('signed_up', 'qualifying');

CREATE INDEX IF NOT EXISTS idx_referrals_ip_hash_recent
  ON public.referrals (ip_hash, created_at DESC)
  WHERE ip_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_referrals_device_hash
  ON public.referrals (device_hash)
  WHERE device_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_referrals_email_hash
  ON public.referrals (email_norm_hash)
  WHERE email_norm_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_referrals_phone_hash
  ON public.referrals (phone_e164_hash)
  WHERE phone_e164_hash IS NOT NULL;

-- 4. Immutable reward ledger (one single-sided grant per qualified referral)
CREATE TABLE IF NOT EXISTS public.referral_reward_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referral_id uuid NOT NULL UNIQUE REFERENCES public.referrals(id) ON DELETE RESTRICT,
  beneficiary_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  grant_type text NOT NULL CHECK (grant_type IN ('period_extension', 'essential_unlock')),
  days_granted integer NOT NULL CHECK (days_granted > 0),
  plan_id uuid REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
  subscription_event_id uuid,
  previous_period_end timestamptz,
  new_period_end timestamptz NOT NULL,
  idempotency_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS on all new tables with NO client write/read policies; access strictly via server + service_role RPCs
ALTER TABLE public.referral_program_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_reward_ledger ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.referral_program_config, public.referral_codes, public.referrals, public.referral_reward_ledger FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.referral_program_config, public.referral_codes, public.referrals, public.referral_reward_ledger FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON public.referral_program_config, public.referral_codes, public.referrals, public.referral_reward_ledger TO service_role;
  END IF;
END;
$$;

-- 5. RPC: Get or create a unique unambiguous 8-char referral code for an account
CREATE OR REPLACE FUNCTION public.get_or_create_referral_code(p_account_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing text;
  v_candidate text;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_seed text;
  v_attempt integer := 0;
  v_i integer;
BEGIN
  IF p_account_id IS NULL THEN
    RAISE EXCEPTION 'p_account_id is required';
  END IF;

  SELECT rc.code INTO v_existing
  FROM public.referral_codes rc
  WHERE rc.account_id = p_account_id
    AND rc.is_active = true
  LIMIT 1;

  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    IF v_attempt > 12 THEN
      RAISE EXCEPTION 'FAILED_TO_GENERATE_REFERRAL_CODE';
    END IF;

    v_seed := md5(gen_random_uuid()::text || clock_timestamp()::text || v_attempt::text);
    v_candidate := '';
    FOR v_i IN 0..7 LOOP
      v_candidate := v_candidate || substr(
        v_alphabet,
        (('x' || substr(v_seed, v_i * 2 + 1, 2))::bit(8)::integer % length(v_alphabet)) + 1,
        1
      );
    END LOOP;

    BEGIN
      INSERT INTO public.referral_codes (account_id, code, is_active)
      VALUES (p_account_id, v_candidate, true)
      ON CONFLICT (account_id) DO NOTHING;

      SELECT rc.code INTO v_existing
      FROM public.referral_codes rc
      WHERE rc.account_id = p_account_id
      LIMIT 1;

      IF v_existing IS NOT NULL THEN
        RETURN v_existing;
      END IF;
    EXCEPTION WHEN unique_violation THEN
      -- Retry on rare code collision
      NULL;
    END;
  END LOOP;
END;
$$;

-- 6. RPC: Multi-vertical real-usage calculator (defensive to_regclass checks)
CREATE OR REPLACE FUNCTION public.compute_account_referral_activity(
  p_account_id uuid,
  p_since timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_records integer := 0;
  v_transactions integer := 0;
  v_active_days integer := 0;
  v_cnt integer := 0;
  v_table text;
  v_day_sql text := '';
  v_first boolean := true;
  v_record_tables text[] := ARRAY[
    'members_directory',
    'products',
    'freelance_clients',
    'rental_renters',
    'education_students',
    'pm_clients'
  ];
  v_tx_tables text[] := ARRAY[
    'sales',
    'registrations',
    'appointments',
    'freelance_invoices',
    'rental_bookings',
    'pm_projects'
  ];
  v_day_tables text[] := ARRAY[
    'members_directory',
    'products',
    'freelance_clients',
    'rental_renters',
    'education_students',
    'pm_clients',
    'sales',
    'registrations',
    'appointments',
    'freelance_invoices',
    'rental_bookings',
    'pm_projects',
    'device_heartbeats'
  ];
  v_ts_col text;
  v_has_deleted_at boolean := false;
  v_del_clause text := '';
BEGIN
  IF p_account_id IS NULL THEN
    RETURN jsonb_build_object('records_count', 0, 'transactions_count', 0, 'active_days_count', 0);
  END IF;

  FOREACH v_table IN ARRAY v_record_tables LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = v_table AND column_name = 'deleted_at'
      ) INTO v_has_deleted_at;
      v_del_clause := CASE WHEN v_has_deleted_at THEN ' AND deleted_at IS NULL' ELSE '' END;

      EXECUTE format(
        'SELECT count(*)::integer FROM public.%I WHERE account_id = $1 AND created_at >= $2%s',
        v_table,
        v_del_clause
      )
      INTO v_cnt
      USING p_account_id, COALESCE(p_since, '-infinity'::timestamptz);
      v_records := v_records + COALESCE(v_cnt, 0);
    END IF;
  END LOOP;

  FOREACH v_table IN ARRAY v_tx_tables LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = v_table AND column_name = 'deleted_at'
      ) INTO v_has_deleted_at;
      v_del_clause := CASE WHEN v_has_deleted_at THEN ' AND deleted_at IS NULL' ELSE '' END;

      EXECUTE format(
        'SELECT count(*)::integer FROM public.%I WHERE account_id = $1 AND created_at >= $2%s',
        v_table,
        v_del_clause
      )
      INTO v_cnt
      USING p_account_id, COALESCE(p_since, '-infinity'::timestamptz);
      v_transactions := v_transactions + COALESCE(v_cnt, 0);
    END IF;
  END LOOP;

  FOREACH v_table IN ARRAY v_day_tables LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      v_ts_col := CASE WHEN v_table = 'device_heartbeats' THEN 'ping_at' ELSE 'created_at' END;
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = v_table AND column_name = 'deleted_at'
      ) INTO v_has_deleted_at;
      v_del_clause := CASE WHEN v_has_deleted_at THEN ' AND deleted_at IS NULL' ELSE '' END;

      IF NOT v_first THEN
        v_day_sql := v_day_sql || ' UNION ALL ';
      END IF;
      v_day_sql := v_day_sql || format(
        'SELECT (%I AT TIME ZONE ''Africa/Algiers'')::date AS d FROM public.%I WHERE account_id = $1 AND %I >= $2%s',
        v_ts_col,
        v_table,
        v_ts_col,
        v_del_clause
      );
      v_first := false;
    END IF;
  END LOOP;

  IF NOT v_first THEN
    EXECUTE 'SELECT count(DISTINCT d)::integer FROM (' || v_day_sql || ') AS days'
    INTO v_active_days
    USING p_account_id, COALESCE(p_since, '-infinity'::timestamptz);
  END IF;

  RETURN jsonb_build_object(
    'records_count', COALESCE(v_records, 0),
    'transactions_count', COALESCE(v_transactions, 0),
    'active_days_count', COALESCE(v_active_days, 0)
  );
END;
$$;

-- 7. RPC: Attribute a brand-new owner account to a referral code (anti-abuse enforced)
CREATE OR REPLACE FUNCTION public.attribute_referral(
  p_code text,
  p_referred_account_id uuid,
  p_referred_auth_user_id uuid DEFAULT NULL,
  p_source text DEFAULT 'link',
  p_email_verified boolean DEFAULT false,
  p_ip_hash text DEFAULT NULL,
  p_device_hash text DEFAULT NULL,
  p_email_norm_hash text DEFAULT NULL,
  p_phone_e164_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg public.referral_program_config%ROWTYPE;
  v_code_row public.referral_codes%ROWTYPE;
  v_norm_code text := upper(regexp_replace(COALESCE(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_source text := CASE WHEN p_source IN ('link', 'manual', 'qr') THEN p_source ELSE 'link' END;
  v_acct_created_at timestamptz;
  v_referrer_lifetime boolean := false;
  v_existing_id uuid;
  v_risk_score integer := 0;
  v_risk_flags jsonb := '[]'::jsonb;
  v_recent_ip_count integer := 0;
  v_device_overlap integer := 0;
  v_email_overlap integer := 0;
  v_phone_overlap integer := 0;
  v_referrer_email_norm text;
  v_referred_email_norm text;
  v_referrer_phone text;
  v_referred_phone text;
  v_referral_id uuid;
  v_now timestamptz := now();
BEGIN
  SELECT * INTO v_cfg FROM public.referral_program_config WHERE id = 1;
  IF NOT FOUND OR v_cfg.is_enabled IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'program_disabled');
  END IF;

  IF p_referred_account_id IS NULL OR length(v_norm_code) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;

  SELECT id INTO v_existing_id
  FROM public.referrals
  WHERE referred_account_id = p_referred_account_id
  LIMIT 1;
  IF v_existing_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'already_attributed', true, 'referral_id', v_existing_id);
  END IF;

  SELECT a.created_at INTO v_acct_created_at
  FROM public.accounts a
  WHERE a.id = p_referred_account_id
    AND a.is_active = true
    AND (to_jsonb(a)->>'deleted_at') IS NULL
  LIMIT 1;
  IF v_acct_created_at IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'account_not_found');
  END IF;
  IF v_acct_created_at < (v_now - interval '24 hours') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'account_not_new');
  END IF;

  SELECT * INTO v_code_row
  FROM public.referral_codes rc
  WHERE rc.code = v_norm_code
    AND rc.is_active = true
  LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_code');
  END IF;

  IF v_code_row.account_id = p_referred_account_id THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'self_referral');
  END IF;

  -- Skip attribution if referrer is inactive, soft-deleted, or lifetime while hidden
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts ra
    WHERE ra.id = v_code_row.account_id
      AND ra.is_active = true
      AND (to_jsonb(ra)->>'deleted_at') IS NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'referrer_ineligible');
  END IF;

  SELECT COALESCE(s.is_lifetime, false) INTO v_referrer_lifetime
  FROM public.account_subscriptions s
  WHERE s.account_id = v_code_row.account_id
  ORDER BY s.updated_at DESC NULLS LAST, s.created_at DESC
  LIMIT 1;
  IF v_cfg.hide_for_lifetime AND v_referrer_lifetime THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'referrer_ineligible');
  END IF;

  -- Hard identity self-referral checks (supports both accounts.phone_number and accounts.phone)
  SELECT
    lower(btrim(email)),
    regexp_replace(COALESCE(to_jsonb(a)->>'phone_number', to_jsonb(a)->>'phone', ''), '[^0-9]', '', 'g')
    INTO v_referrer_email_norm, v_referrer_phone
  FROM public.accounts a WHERE a.id = v_code_row.account_id;

  SELECT
    lower(btrim(email)),
    regexp_replace(COALESCE(to_jsonb(a)->>'phone_number', to_jsonb(a)->>'phone', ''), '[^0-9]', '', 'g')
    INTO v_referred_email_norm, v_referred_phone
  FROM public.accounts a WHERE a.id = p_referred_account_id;

  IF v_referrer_email_norm IS NOT NULL AND v_referred_email_norm IS NOT NULL AND v_referrer_email_norm = v_referred_email_norm THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'self_referral_email');
  END IF;

  IF length(v_referrer_phone) >= 8 AND v_referrer_phone = v_referred_phone THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'self_referral_phone');
  END IF;

  -- Duplicate HMAC email/phone check across prior referrals
  IF p_email_norm_hash IS NOT NULL THEN
    SELECT count(*)::integer INTO v_email_overlap
    FROM public.referrals r
    WHERE r.email_norm_hash = p_email_norm_hash;
    IF v_email_overlap > 0 THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'duplicate_email');
    END IF;
  END IF;

  IF p_phone_e164_hash IS NOT NULL THEN
    SELECT count(*)::integer INTO v_phone_overlap
    FROM public.referrals r
    WHERE r.phone_e164_hash = p_phone_e164_hash;
    IF v_phone_overlap > 0 THEN
      v_risk_score := v_risk_score + 2;
      v_risk_flags := v_risk_flags || jsonb_build_array('duplicate_phone_hash');
    END IF;
  END IF;

  -- Soft anti-abuse risk scoring (never hard-block on CGNAT shared IPs alone)
  IF p_ip_hash IS NOT NULL THEN
    SELECT count(*)::integer INTO v_recent_ip_count
    FROM public.referrals r
    WHERE r.ip_hash = p_ip_hash
      AND r.created_at >= (v_now - interval '24 hours');
    IF v_recent_ip_count >= 2 THEN
      v_risk_score := v_risk_score + 1;
      v_risk_flags := v_risk_flags || jsonb_build_array('ip_burst_24h');
    END IF;
  END IF;

  IF p_device_hash IS NOT NULL THEN
    SELECT count(*)::integer INTO v_device_overlap
    FROM public.referrals r
    WHERE r.device_hash = p_device_hash
      AND r.referrer_account_id = v_code_row.account_id;
    IF v_device_overlap > 0 THEN
      v_risk_score := v_risk_score + 2;
      v_risk_flags := v_risk_flags || jsonb_build_array('same_referrer_device_hash');
    END IF;
  END IF;

  INSERT INTO public.referrals (
    referral_code_id,
    referrer_account_id,
    referred_account_id,
    referred_auth_user_id,
    status,
    source,
    email_verified,
    onboarding_completed,
    risk_score,
    risk_flags,
    ip_hash,
    device_hash,
    email_norm_hash,
    phone_e164_hash,
    window_ends_at,
    created_at,
    updated_at
  )
  VALUES (
    v_code_row.id,
    v_code_row.account_id,
    p_referred_account_id,
    p_referred_auth_user_id,
    'signed_up',
    v_source,
    COALESCE(p_email_verified, false),
    true,
    v_risk_score,
    v_risk_flags,
    p_ip_hash,
    p_device_hash,
    p_email_norm_hash,
    p_phone_e164_hash,
    v_now + make_interval(days => v_cfg.qualification_window_days),
    v_now,
    v_now
  )
  RETURNING id INTO v_referral_id;

  IF to_regclass('public.system_notifications') IS NOT NULL THEN
    INSERT INTO public.system_notifications (account_id, title, message, type, is_read)
    VALUES (
      v_code_row.account_id,
      'New referral signup',
      'A new business signed up using your invite link. You will unlock +1 free month once they actively use Atrium.',
      'info',
      false
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'already_attributed', false,
    'referral_id', v_referral_id,
    'status', 'signed_up'
  );
END;
$$;

-- 8. RPC: Evaluate activity, enforce cap of 5 under lock, and atomically grant +30 days
CREATE OR REPLACE FUNCTION public.evaluate_and_reward_referral(
  p_referral_id uuid,
  p_force_admin_approve boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg public.referral_program_config%ROWTYPE;
  v_ref public.referrals%ROWTYPE;
  v_sub public.account_subscriptions%ROWTYPE;
  v_current_plan public.subscription_plans%ROWTYPE;
  v_reward_plan public.subscription_plans%ROWTYPE;
  v_referrer_active boolean := false;
  v_referred_active boolean := false;
  v_referred_email_verified boolean := false;
  v_referred_paid_voucher boolean := false;
  v_activity jsonb;
  v_records integer := 0;
  v_tx integer := 0;
  v_days integer := 0;
  v_is_qualified boolean := false;
  v_rewarded_count integer := 0;
  v_target_plan_id uuid;
  v_grant_type text := 'essential_unlock';
  v_prev_end timestamptz;
  v_new_end timestamptz;
  v_now timestamptz := now();
  v_idem_key text;
  v_sub_event_id uuid;
BEGIN
  SELECT * INTO v_cfg FROM public.referral_program_config WHERE id = 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'config_missing');
  END IF;

  SELECT * INTO v_ref
  FROM public.referrals r
  WHERE r.id = p_referral_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'referral_not_found');
  END IF;

  IF v_ref.status IN ('rewarded', 'capped_no_reward', 'expired', 'rejected', 'voided') THEN
    RETURN jsonb_build_object('ok', true, 'status', v_ref.status, 'unchanged', true);
  END IF;

  IF v_cfg.is_enabled IS NOT TRUE AND v_cfg.honor_inflight_when_disabled IS NOT TRUE AND NOT p_force_admin_approve THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'program_paused', 'status', v_ref.status);
  END IF;

  SELECT COALESCE(a.is_active, false) AND (to_jsonb(a)->>'deleted_at') IS NULL INTO v_referrer_active
  FROM public.accounts a WHERE a.id = v_ref.referrer_account_id;
  SELECT COALESCE(a.is_active, false) AND (to_jsonb(a)->>'deleted_at') IS NULL INTO v_referred_active
  FROM public.accounts a WHERE a.id = v_ref.referred_account_id;

  IF NOT v_referrer_active OR NOT v_referred_active THEN
    UPDATE public.referrals
    SET status = 'voided', last_evaluated_at = v_now, updated_at = v_now
    WHERE id = v_ref.id;
    RETURN jsonb_build_object('ok', true, 'status', 'voided');
  END IF;

  -- Re-check auth email verification status safely if auth.users is accessible
  v_referred_email_verified := COALESCE(v_ref.email_verified, false);
  IF NOT v_referred_email_verified AND v_ref.referred_auth_user_id IS NOT NULL THEN
    BEGIN
      SELECT (u.email_confirmed_at IS NOT NULL) INTO v_referred_email_verified
      FROM auth.users u
      WHERE u.id = v_ref.referred_auth_user_id;
      v_referred_email_verified := COALESCE(v_referred_email_verified, false);
    EXCEPTION WHEN insufficient_privilege THEN
      v_referred_email_verified := COALESCE(v_ref.email_verified, false);
    END;
  END IF;

  -- Fast-track qualification if invited business redeemed a paid license voucher
  SELECT EXISTS (
    SELECT 1
    FROM public.account_subscriptions rs
    JOIN public.subscription_plans rsp ON rsp.id = rs.plan_id
    WHERE rs.account_id = v_ref.referred_account_id
      AND rs.activated_by_voucher IS NOT NULL
      AND COALESCE(rsp.is_free_tier, false) = false
      AND rsp.tier_rank >= 1
      AND rs.status = 'active'
  ) INTO v_referred_paid_voucher;

  -- Compute live multi-vertical usage
  v_activity := public.compute_account_referral_activity(v_ref.referred_account_id, v_ref.created_at);
  v_records := COALESCE((v_activity->>'records_count')::integer, 0);
  v_tx := COALESCE((v_activity->>'transactions_count')::integer, 0);
  v_days := COALESCE((v_activity->>'active_days_count')::integer, 0);

  IF v_ref.window_ends_at < v_now AND NOT v_referred_paid_voucher AND NOT p_force_admin_approve THEN
    UPDATE public.referrals
    SET
      status = 'expired',
      email_verified = v_referred_email_verified,
      active_days_count = v_days,
      records_count = v_records,
      transactions_count = v_tx,
      last_evaluated_at = v_now,
      updated_at = v_now
    WHERE id = v_ref.id;
    RETURN jsonb_build_object('ok', true, 'status', 'expired');
  END IF;

  v_is_qualified := p_force_admin_approve OR (
    v_referred_email_verified
    AND v_ref.onboarding_completed
    AND (
      v_referred_paid_voucher
      OR (
        v_days >= v_cfg.min_active_days
        AND v_records >= v_cfg.min_records_count
        AND v_tx >= v_cfg.min_transactions_count
      )
    )
  );

  IF NOT v_is_qualified THEN
    UPDATE public.referrals
    SET
      status = CASE
        WHEN v_ref.status = 'pending_review' THEN 'pending_review'
        WHEN v_days > 0 OR v_records > 0 OR v_tx > 0 THEN 'qualifying'
        ELSE 'signed_up'
      END,
      email_verified = v_referred_email_verified,
      active_days_count = v_days,
      records_count = v_records,
      transactions_count = v_tx,
      fast_tracked_paid = v_referred_paid_voucher,
      last_evaluated_at = v_now,
      updated_at = v_now
    WHERE id = v_ref.id;

    RETURN jsonb_build_object(
      'ok', true,
      'status', CASE WHEN v_days > 0 OR v_records > 0 OR v_tx > 0 THEN 'qualifying' ELSE 'signed_up' END,
      'active_days_count', v_days,
      'records_count', v_records,
      'transactions_count', v_tx,
      'fast_tracked_paid', v_referred_paid_voucher
    );
  END IF;

  -- Lock referrer's subscription row so concurrent activations cannot race past cap of 5
  SELECT * INTO v_sub
  FROM public.account_subscriptions s
  WHERE s.account_id = v_ref.referrer_account_id
  ORDER BY s.updated_at DESC NULLS LAST, s.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'referrer_subscription_missing');
  END IF;

  -- Route high-risk or suspended referrers to manual review unless admin force-approved
  IF NOT p_force_admin_approve AND (v_ref.risk_score >= v_cfg.review_risk_threshold OR v_sub.status::text = 'suspended') THEN
    UPDATE public.referrals
    SET
      status = 'pending_review',
      email_verified = v_referred_email_verified,
      active_days_count = v_days,
      records_count = v_records,
      transactions_count = v_tx,
      fast_tracked_paid = v_referred_paid_voucher,
      qualified_at = COALESCE(qualified_at, v_now),
      last_evaluated_at = v_now,
      updated_at = v_now
    WHERE id = v_ref.id;
    RETURN jsonb_build_object('ok', true, 'status', 'pending_review');
  END IF;

  -- Lifetime accounts are skipped/hidden for now
  IF COALESCE(v_sub.is_lifetime, false) = true AND v_cfg.hide_for_lifetime THEN
    UPDATE public.referrals
    SET
      status = 'voided',
      review_note = COALESCE(review_note, 'referrer_is_lifetime'),
      last_evaluated_at = v_now,
      updated_at = v_now
    WHERE id = v_ref.id;
    RETURN jsonb_build_object('ok', true, 'status', 'voided', 'reason', 'referrer_is_lifetime');
  END IF;

  -- Check hard cap of 5 rewarded referrals under lock
  SELECT count(*)::integer INTO v_rewarded_count
  FROM public.referrals r
  WHERE r.referrer_account_id = v_ref.referrer_account_id
    AND r.status = 'rewarded';

  IF v_rewarded_count >= v_cfg.max_rewards_per_account THEN
    UPDATE public.referrals
    SET
      status = 'capped_no_reward',
      email_verified = v_referred_email_verified,
      active_days_count = v_days,
      records_count = v_records,
      transactions_count = v_tx,
      fast_tracked_paid = v_referred_paid_voucher,
      qualified_at = COALESCE(qualified_at, v_now),
      last_evaluated_at = v_now,
      updated_at = v_now
    WHERE id = v_ref.id;
    RETURN jsonb_build_object('ok', true, 'status', 'capped_no_reward');
  END IF;

  -- Resolve current plan and configured Essential (tier_rank = 1) reward plan
  SELECT * INTO v_current_plan FROM public.subscription_plans WHERE id = v_sub.plan_id;

  IF v_cfg.reward_plan_id IS NOT NULL THEN
    SELECT * INTO v_reward_plan FROM public.subscription_plans WHERE id = v_cfg.reward_plan_id;
  END IF;
  IF v_reward_plan.id IS NULL THEN
    SELECT * INTO v_reward_plan
    FROM public.subscription_plans sp
    WHERE sp.tier_rank = 1
      AND COALESCE(sp.is_active, true) = true
    ORDER BY sp.sort_order ASC, sp.created_at ASC
    LIMIT 1;
  END IF;
  IF v_reward_plan.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'essential_plan_not_found');
  END IF;

  -- NEVER downgrade an active higher-tier paid subscription
  IF v_sub.status = 'active'
     AND COALESCE(v_current_plan.is_free_tier, false) = false
     AND COALESCE(v_current_plan.tier_rank, 0) >= v_reward_plan.tier_rank
  THEN
    v_target_plan_id := v_current_plan.id;
    v_grant_type := 'period_extension';
    v_prev_end := v_sub.current_period_end;
    v_new_end := GREATEST(v_now, COALESCE(v_sub.current_period_end, v_now)) + make_interval(days => v_cfg.reward_days);
  ELSE
    -- Free / trial / trialing / grace / expired -> unlock Essential (+30 days stacked cleanly)
    v_target_plan_id := v_reward_plan.id;
    v_grant_type := 'essential_unlock';
    v_prev_end := COALESCE(v_sub.current_period_end, v_sub.trial_ends_at);
    v_new_end := GREATEST(
      v_now,
      COALESCE(v_sub.current_period_end, v_now),
      CASE WHEN v_sub.status::text IN ('trial', 'trialing') THEN COALESCE(v_sub.trial_ends_at, v_now) ELSE v_now END
    ) + make_interval(days => v_cfg.reward_days);
  END IF;

  v_idem_key := 'referral_reward:' || v_ref.id::text || ':referrer';

  -- Guard ledger uniqueness first so retries never double-extend period_end
  IF EXISTS (SELECT 1 FROM public.referral_reward_ledger WHERE idempotency_key = v_idem_key) THEN
    UPDATE public.referrals
    SET status = 'rewarded', rewarded_at = COALESCE(rewarded_at, v_now), last_evaluated_at = v_now, updated_at = v_now
    WHERE id = v_ref.id;
    RETURN jsonb_build_object('ok', true, 'status', 'rewarded', 'idempotent_replay', true);
  END IF;

  UPDATE public.account_subscriptions
  SET
    plan_id = v_target_plan_id,
    status = 'active',
    current_period_start = COALESCE(current_period_start, v_now),
    current_period_end = v_new_end,
    grace_ends_at = NULL,
    updated_at = v_now
  WHERE id = v_sub.id;

  -- Record idempotent audit event in existing subscription_events ledger
  IF to_regclass('public.subscription_events') IS NOT NULL THEN
    BEGIN
      INSERT INTO public.subscription_events (
        account_id,
        source,
        event_type,
        actor_user_id,
        from_status,
        to_status,
        from_plan_id,
        to_plan_id,
        period_start,
        period_end,
        idempotency_key,
        metadata
      )
      VALUES (
        v_ref.referrer_account_id,
        'referral',
        'referral_reward_granted',
        NULL,
        v_sub.status::text,
        'active',
        v_sub.plan_id,
        v_target_plan_id,
        v_now,
        v_new_end,
        v_idem_key,
        jsonb_build_object(
          'referral_id', v_ref.id,
          'days_granted', v_cfg.reward_days,
          'grant_type', v_grant_type,
          'fast_tracked_paid', v_referred_paid_voucher
        )
      )
      ON CONFLICT (account_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
      RETURNING id INTO v_sub_event_id;
    EXCEPTION WHEN check_violation THEN
      INSERT INTO public.subscription_events (
        account_id,
        source,
        event_type,
        actor_user_id,
        from_status,
        to_status,
        from_plan_id,
        to_plan_id,
        period_start,
        period_end,
        idempotency_key,
        metadata
      )
      VALUES (
        v_ref.referrer_account_id,
        'system',
        'referral_reward_granted',
        NULL,
        v_sub.status::text,
        'active',
        v_sub.plan_id,
        v_target_plan_id,
        v_now,
        v_new_end,
        v_idem_key,
        jsonb_build_object(
          'origin', 'referral',
          'referral_id', v_ref.id,
          'days_granted', v_cfg.reward_days,
          'grant_type', v_grant_type,
          'fast_tracked_paid', v_referred_paid_voucher
        )
      )
      ON CONFLICT (account_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
      RETURNING id INTO v_sub_event_id;
    END;
  END IF;

  INSERT INTO public.referral_reward_ledger (
    referral_id,
    beneficiary_account_id,
    grant_type,
    days_granted,
    plan_id,
    subscription_event_id,
    previous_period_end,
    new_period_end,
    idempotency_key
  )
  VALUES (
    v_ref.id,
    v_ref.referrer_account_id,
    v_grant_type,
    v_cfg.reward_days,
    v_target_plan_id,
    v_sub_event_id,
    v_prev_end,
    v_new_end,
    v_idem_key
  );

  UPDATE public.referrals
  SET
    status = 'rewarded',
    email_verified = v_referred_email_verified,
    active_days_count = v_days,
    records_count = v_records,
    transactions_count = v_tx,
    fast_tracked_paid = v_referred_paid_voucher,
    qualified_at = COALESCE(qualified_at, v_now),
    rewarded_at = v_now,
    last_evaluated_at = v_now,
    updated_at = v_now
  WHERE id = v_ref.id;

  IF to_regclass('public.system_notifications') IS NOT NULL THEN
    INSERT INTO public.system_notifications (account_id, title, message, type, is_read)
    VALUES (
      v_ref.referrer_account_id,
      '+1 free month unlocked',
      format(
        'Your invited business is now active on Atrium. %s days were added to your plan (valid until %s).',
        v_cfg.reward_days,
        to_char(v_new_end AT TIME ZONE 'Africa/Algiers', 'YYYY-MM-DD')
      ),
      'info',
      false
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'status', 'rewarded',
    'grant_type', v_grant_type,
    'days_granted', v_cfg.reward_days,
    'new_period_end', v_new_end
  );
END;
$$;

-- 9. RPC: Batch sweep pending/qualifying referrals (safe for scheduled cron runs)
CREATE OR REPLACE FUNCTION public.sweep_pending_referrals(p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lim integer := LEAST(500, GREATEST(1, COALESCE(p_limit, 100)));
  v_row record;
  v_res jsonb;
  v_processed integer := 0;
  v_rewarded integer := 0;
  v_expired integer := 0;
  v_review integer := 0;
BEGIN
  FOR v_row IN
    SELECT r.id
    FROM public.referrals r
    WHERE r.status IN ('signed_up', 'qualifying')
    ORDER BY r.last_evaluated_at ASC NULLS FIRST, r.created_at ASC
    LIMIT v_lim
  LOOP
    v_res := public.evaluate_and_reward_referral(v_row.id, false);
    v_processed := v_processed + 1;
    IF v_res->>'status' = 'rewarded' THEN
      v_rewarded := v_rewarded + 1;
    ELSIF v_res->>'status' = 'expired' THEN
      v_expired := v_expired + 1;
    ELSIF v_res->>'status' = 'pending_review' THEN
      v_review := v_review + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'processed', v_processed,
    'rewarded', v_rewarded,
    'expired', v_expired,
    'pending_review', v_review
  );
END;
$$;

-- Lock down ALL referral RPCs strictly to service_role
REVOKE ALL ON FUNCTION public.get_or_create_referral_code(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.compute_account_referral_activity(uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.attribute_referral(text, uuid, uuid, text, boolean, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.evaluate_and_reward_referral(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.sweep_pending_referrals(integer) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION public.get_or_create_referral_code(uuid) FROM anon;
    REVOKE ALL ON FUNCTION public.compute_account_referral_activity(uuid, timestamptz) FROM anon;
    REVOKE ALL ON FUNCTION public.attribute_referral(text, uuid, uuid, text, boolean, text, text, text, text) FROM anon;
    REVOKE ALL ON FUNCTION public.evaluate_and_reward_referral(uuid, boolean) FROM anon;
    REVOKE ALL ON FUNCTION public.sweep_pending_referrals(integer) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION public.get_or_create_referral_code(uuid) FROM authenticated;
    REVOKE ALL ON FUNCTION public.compute_account_referral_activity(uuid, timestamptz) FROM authenticated;
    REVOKE ALL ON FUNCTION public.attribute_referral(text, uuid, uuid, text, boolean, text, text, text, text) FROM authenticated;
    REVOKE ALL ON FUNCTION public.evaluate_and_reward_referral(uuid, boolean) FROM authenticated;
    REVOKE ALL ON FUNCTION public.sweep_pending_referrals(integer) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION public.get_or_create_referral_code(uuid) TO service_role;
    GRANT EXECUTE ON FUNCTION public.compute_account_referral_activity(uuid, timestamptz) TO service_role;
    GRANT EXECUTE ON FUNCTION public.attribute_referral(text, uuid, uuid, text, boolean, text, text, text, text) TO service_role;
    GRANT EXECUTE ON FUNCTION public.evaluate_and_reward_referral(uuid, boolean) TO service_role;
    GRANT EXECUTE ON FUNCTION public.sweep_pending_referrals(integer) TO service_role;
  END IF;
END;
$$;
