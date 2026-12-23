-- ============================================================================
-- Migration: 202612180002_dynamic_licensing_and_staff_auth.sql
-- Production-ready dynamic licensing, period anchoring, quota enforcement,
-- append-only ledger, RLS lockdown, and single-account staff email invites.
-- Forward-only, additive, and backward-compatible with flat plan columns.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. DYNAMIC SUBSCRIPTION PLANS CATALOG
-- ----------------------------------------------------------------------------
ALTER TABLE public.subscription_plans
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS catalog_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS limits jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS features jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS category_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS display_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS branch_website_included boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS custom_website_included boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS max_websites integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS monthly_price_dzd integer,
  ADD COLUMN IF NOT EXISTS yearly_price_dzd integer,
  ADD COLUMN IF NOT EXISTS lifetime_price_dzd integer,
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'DZD',
  ADD COLUMN IF NOT EXISTS lifetime_allowed boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS default_trial_days integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS grace_period_days integer NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_plans_code
  ON public.subscription_plans (code)
  WHERE code IS NOT NULL;

-- Drop rigid tier_rank unique constraint so retired legacy rows never block reordering
ALTER TABLE public.subscription_plans DROP CONSTRAINT IF EXISTS subscription_plans_tier_rank_key;

-- Keep legacy rows' FKs intact by renaming in-place where tier_rank matches 0..3
DO $$
DECLARE
  v_row record;
BEGIN
  -- Rank 0 -> Free Web
  SELECT * INTO v_row FROM public.subscription_plans
  WHERE code = 'free_web' OR lower(name) IN ('free web', 'free trial')
  ORDER BY (code = 'free_web') DESC, created_at ASC LIMIT 1;
  IF FOUND THEN
    UPDATE public.subscription_plans
    SET code = 'free_web',
        name = 'Free Web',
        tier_rank = 0,
        sort_order = 0,
        is_active = true,
        is_public = true,
        is_free_tier = true,
        max_businesses = 1,
        max_branches = 1,
        max_devices = 1,
        max_staff = 3,
        max_websites = 0,
        cross_branch_reports = false,
        shared_members = false,
        branch_website_included = false,
        custom_website_included = false,
        monthly_price_dzd = 0,
        yearly_price_dzd = 0,
        lifetime_price_dzd = NULL,
        currency = 'DZD',
        lifetime_allowed = false,
        default_trial_days = 0,
        grace_period_days = 7,
        trial_days = 0,
        price_label = 'Free',
        limits = jsonb_build_object('businesses', 1, 'branches', 1, 'devices', 1, 'staff', 3, 'websites', 0),
        features = jsonb_build_object('branch_website', false, 'custom_website', false, 'cross_branch_reports', false, 'shared_members', false),
        display_meta = jsonb_build_object('accent_hex', '#F2B632', 'badge_en', 'FREE WEB', 'badge_fr', 'WEB GRATUIT', 'badge_ar', 'النسخة المجانية'),
        updated_at = now()
    WHERE id = v_row.id;
  ELSE
    INSERT INTO public.subscription_plans (
      code, name, tier_rank, sort_order, is_active, is_public, is_free_tier,
      max_businesses, max_branches, max_devices, max_staff, max_websites,
      cross_branch_reports, shared_members, branch_website_included, custom_website_included,
      monthly_price_dzd, yearly_price_dzd, lifetime_price_dzd, currency, lifetime_allowed,
      default_trial_days, grace_period_days, trial_days, price_label, limits, features, display_meta
    ) VALUES (
      'free_web', 'Free Web', 0, 0, true, true, true,
      1, 1, 1, 3, 0,
      false, false, false, false,
      0, 0, NULL, 'DZD', false,
      0, 7, 0, 'Free',
      jsonb_build_object('businesses', 1, 'branches', 1, 'devices', 1, 'staff', 3, 'websites', 0),
      jsonb_build_object('branch_website', false, 'custom_website', false, 'cross_branch_reports', false, 'shared_members', false),
      jsonb_build_object('accent_hex', '#F2B632', 'badge_en', 'FREE WEB', 'badge_fr', 'WEB GRATUIT', 'badge_ar', 'النسخة المجانية')
    );
  END IF;

  -- Rank 1 -> Essential (maps legacy Starter)
  SELECT * INTO v_row FROM public.subscription_plans
  WHERE code = 'essential' OR lower(name) IN ('essential', 'starter')
  ORDER BY (code = 'essential') DESC, created_at ASC LIMIT 1;
  IF FOUND THEN
    UPDATE public.subscription_plans
    SET code = 'essential',
        name = 'Essential',
        tier_rank = 1,
        sort_order = 1,
        is_active = true,
        is_public = true,
        is_free_tier = false,
        max_businesses = 1,
        max_branches = 1,
        max_devices = 2,
        max_staff = 3,
        max_websites = 1,
        cross_branch_reports = false,
        shared_members = false,
        branch_website_included = true,
        custom_website_included = false,
        monthly_price_dzd = 4900,
        yearly_price_dzd = 49000,
        lifetime_price_dzd = 147000,
        currency = 'DZD',
        lifetime_allowed = true,
        default_trial_days = 14,
        grace_period_days = 7,
        trial_days = 14,
        price_label = '4,900 DZD/mo',
        limits = jsonb_build_object('businesses', 1, 'branches', 1, 'devices', 2, 'staff', 3, 'websites', 1),
        features = jsonb_build_object('branch_website', true, 'custom_website', false, 'cross_branch_reports', false, 'shared_members', false),
        display_meta = jsonb_build_object('accent_hex', '#49C79B', 'badge_en', 'ESSENTIAL', 'badge_fr', 'ESSENTIAL', 'badge_ar', 'أساسي'),
        updated_at = now()
    WHERE id = v_row.id;
  ELSE
    INSERT INTO public.subscription_plans (
      code, name, tier_rank, sort_order, is_active, is_public, is_free_tier,
      max_businesses, max_branches, max_devices, max_staff, max_websites,
      cross_branch_reports, shared_members, branch_website_included, custom_website_included,
      monthly_price_dzd, yearly_price_dzd, lifetime_price_dzd, currency, lifetime_allowed,
      default_trial_days, grace_period_days, trial_days, price_label, limits, features, display_meta
    ) VALUES (
      'essential', 'Essential', 1, 1, true, true, false,
      1, 1, 2, 3, 1,
      false, false, true, false,
      4900, 49000, 147000, 'DZD', true,
      14, 7, 14, '4,900 DZD/mo',
      jsonb_build_object('businesses', 1, 'branches', 1, 'devices', 2, 'staff', 3, 'websites', 1),
      jsonb_build_object('branch_website', true, 'custom_website', false, 'cross_branch_reports', false, 'shared_members', false),
      jsonb_build_object('accent_hex', '#49C79B', 'badge_en', 'ESSENTIAL', 'badge_fr', 'ESSENTIAL', 'badge_ar', 'أساسي')
    );
  END IF;

  -- Rank 2 -> Growth (maps legacy Pro)
  SELECT * INTO v_row FROM public.subscription_plans
  WHERE code = 'growth' OR lower(name) IN ('growth', 'pro')
  ORDER BY (code = 'growth') DESC, created_at ASC LIMIT 1;
  IF FOUND THEN
    UPDATE public.subscription_plans
    SET code = 'growth',
        name = 'Growth',
        tier_rank = 2,
        sort_order = 2,
        is_active = true,
        is_public = true,
        is_free_tier = false,
        max_businesses = 1,
        max_branches = 3,
        max_devices = 5,
        max_staff = 8,
        max_websites = 3,
        cross_branch_reports = true,
        shared_members = false,
        branch_website_included = true,
        custom_website_included = false,
        monthly_price_dzd = 9900,
        yearly_price_dzd = 99000,
        lifetime_price_dzd = 297000,
        currency = 'DZD',
        lifetime_allowed = true,
        default_trial_days = 14,
        grace_period_days = 7,
        trial_days = 14,
        price_label = '9,900 DZD/mo',
        limits = jsonb_build_object('businesses', 1, 'branches', 3, 'devices', 5, 'staff', 8, 'websites', 3),
        features = jsonb_build_object('branch_website', true, 'custom_website', false, 'cross_branch_reports', true, 'shared_members', false),
        display_meta = jsonb_build_object('accent_hex', '#F2B632', 'is_recommended', true, 'badge_en', 'GROWTH', 'badge_fr', 'GROWTH', 'badge_ar', 'نمو'),
        updated_at = now()
    WHERE id = v_row.id;
  ELSE
    INSERT INTO public.subscription_plans (
      code, name, tier_rank, sort_order, is_active, is_public, is_free_tier,
      max_businesses, max_branches, max_devices, max_staff, max_websites,
      cross_branch_reports, shared_members, branch_website_included, custom_website_included,
      monthly_price_dzd, yearly_price_dzd, lifetime_price_dzd, currency, lifetime_allowed,
      default_trial_days, grace_period_days, trial_days, price_label, limits, features, display_meta
    ) VALUES (
      'growth', 'Growth', 2, 2, true, true, false,
      1, 3, 5, 8, 3,
      true, false, true, false,
      9900, 99000, 297000, 'DZD', true,
      14, 7, 14, '9,900 DZD/mo',
      jsonb_build_object('businesses', 1, 'branches', 3, 'devices', 5, 'staff', 8, 'websites', 3),
      jsonb_build_object('branch_website', true, 'custom_website', false, 'cross_branch_reports', true, 'shared_members', false),
      jsonb_build_object('accent_hex', '#F2B632', 'is_recommended', true, 'badge_en', 'GROWTH', 'badge_fr', 'GROWTH', 'badge_ar', 'نمو')
    );
  END IF;

  -- Rank 3 -> Business (maps legacy Enterprise)
  SELECT * INTO v_row FROM public.subscription_plans
  WHERE code = 'business' OR lower(name) IN ('business', 'enterprise')
  ORDER BY (code = 'business') DESC, created_at ASC LIMIT 1;
  IF FOUND THEN
    UPDATE public.subscription_plans
    SET code = 'business',
        name = 'Business',
        tier_rank = 3,
        sort_order = 3,
        is_active = true,
        is_public = true,
        is_free_tier = false,
        max_businesses = 3,
        max_branches = 10,
        max_devices = 12,
        max_staff = 20,
        max_websites = 10,
        cross_branch_reports = true,
        shared_members = true,
        branch_website_included = true,
        custom_website_included = false,
        monthly_price_dzd = 19900,
        yearly_price_dzd = 199000,
        lifetime_price_dzd = 597000,
        currency = 'DZD',
        lifetime_allowed = true,
        default_trial_days = 14,
        grace_period_days = 7,
        trial_days = 14,
        price_label = '19,900 DZD/mo',
        limits = jsonb_build_object('businesses', 3, 'branches', 10, 'devices', 12, 'staff', 20, 'websites', 10),
        features = jsonb_build_object('branch_website', true, 'custom_website', false, 'cross_branch_reports', true, 'shared_members', true),
        display_meta = jsonb_build_object('accent_hex', '#4A9AE0', 'badge_en', 'BUSINESS', 'badge_fr', 'BUSINESS', 'badge_ar', 'أعمال'),
        updated_at = now()
    WHERE id = v_row.id;
  ELSE
    INSERT INTO public.subscription_plans (
      code, name, tier_rank, sort_order, is_active, is_public, is_free_tier,
      max_businesses, max_branches, max_devices, max_staff, max_websites,
      cross_branch_reports, shared_members, branch_website_included, custom_website_included,
      monthly_price_dzd, yearly_price_dzd, lifetime_price_dzd, currency, lifetime_allowed,
      default_trial_days, grace_period_days, trial_days, price_label, limits, features, display_meta
    ) VALUES (
      'business', 'Business', 3, 3, true, true, false,
      3, 10, 12, 20, 10,
      true, true, true, false,
      19900, 199000, 597000, 'DZD', true,
      14, 7, 14, '19,900 DZD/mo',
      jsonb_build_object('businesses', 3, 'branches', 10, 'devices', 12, 'staff', 20, 'websites', 10),
      jsonb_build_object('branch_website', true, 'custom_website', false, 'cross_branch_reports', true, 'shared_members', true),
      jsonb_build_object('accent_hex', '#4A9AE0', 'badge_en', 'BUSINESS', 'badge_fr', 'BUSINESS', 'badge_ar', 'أعمال')
    );
  END IF;

  -- Rank 4 -> Scale (monthly/yearly only, no lifetime)
  SELECT * INTO v_row FROM public.subscription_plans
  WHERE code = 'scale' OR lower(name) = 'scale'
  ORDER BY (code = 'scale') DESC, created_at ASC LIMIT 1;
  IF FOUND THEN
    UPDATE public.subscription_plans
    SET code = 'scale',
        name = 'Scale',
        tier_rank = 4,
        sort_order = 4,
        is_active = true,
        is_public = true,
        is_free_tier = false,
        max_businesses = 10,
        max_branches = 30,
        max_devices = 35,
        max_staff = 50,
        max_websites = 30,
        cross_branch_reports = true,
        shared_members = true,
        branch_website_included = true,
        custom_website_included = true,
        monthly_price_dzd = 39900,
        yearly_price_dzd = 399000,
        lifetime_price_dzd = NULL,
        currency = 'DZD',
        lifetime_allowed = false,
        default_trial_days = 14,
        grace_period_days = 7,
        trial_days = 14,
        price_label = '39,900 DZD/mo',
        limits = jsonb_build_object('businesses', 10, 'branches', 30, 'devices', 35, 'staff', 50, 'websites', 30),
        features = jsonb_build_object('branch_website', true, 'custom_website', true, 'cross_branch_reports', true, 'shared_members', true),
        display_meta = jsonb_build_object('accent_hex', '#C76CE0', 'badge_en', 'SCALE', 'badge_fr', 'SCALE', 'badge_ar', 'سكيل'),
        updated_at = now()
    WHERE id = v_row.id;
  ELSE
    INSERT INTO public.subscription_plans (
      code, name, tier_rank, sort_order, is_active, is_public, is_free_tier,
      max_businesses, max_branches, max_devices, max_staff, max_websites,
      cross_branch_reports, shared_members, branch_website_included, custom_website_included,
      monthly_price_dzd, yearly_price_dzd, lifetime_price_dzd, currency, lifetime_allowed,
      default_trial_days, grace_period_days, trial_days, price_label, limits, features, display_meta
    ) VALUES (
      'scale', 'Scale', 4, 4, true, true, false,
      10, 30, 35, 50, 30,
      true, true, true, true,
      39900, 399000, NULL, 'DZD', false,
      14, 7, 14, '39,900 DZD/mo',
      jsonb_build_object('businesses', 10, 'branches', 30, 'devices', 35, 'staff', 50, 'websites', 30),
      jsonb_build_object('branch_website', true, 'custom_website', true, 'cross_branch_reports', true, 'shared_members', true),
      jsonb_build_object('accent_hex', '#C76CE0', 'badge_en', 'SCALE', 'badge_fr', 'SCALE', 'badge_ar', 'سكيل')
    );
  END IF;

  -- Retire any other unknown legacy rows safely
  UPDATE public.subscription_plans
  SET is_active = false, is_public = false, updated_at = now()
  WHERE code IS NULL OR code NOT IN ('free_web', 'essential', 'growth', 'business', 'scale');
END $$;

-- Sync flat columns <-> JSONB limits/features & bump catalog_version automatically
CREATE OR REPLACE FUNCTION public.fn_sync_subscription_plan_catalog()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.limits IS DISTINCT FROM OLD.limits THEN
      IF NEW.limits ? 'businesses' THEN NEW.max_businesses := COALESCE((NEW.limits->>'businesses')::int, NEW.max_businesses); END IF;
      IF NEW.limits ? 'branches' THEN NEW.max_branches := COALESCE((NEW.limits->>'branches')::int, NEW.max_branches); END IF;
      IF NEW.limits ? 'devices' THEN NEW.max_devices := COALESCE((NEW.limits->>'devices')::int, NEW.max_devices); END IF;
      IF NEW.limits ? 'staff' THEN NEW.max_staff := COALESCE((NEW.limits->>'staff')::int, NEW.max_staff); END IF;
      IF NEW.limits ? 'websites' THEN NEW.max_websites := COALESCE((NEW.limits->>'websites')::int, NEW.max_websites); END IF;
    ELSE
      NEW.limits := COALESCE(NEW.limits, '{}'::jsonb) || jsonb_build_object(
        'businesses', NEW.max_businesses,
        'branches', NEW.max_branches,
        'devices', NEW.max_devices,
        'staff', NEW.max_staff,
        'websites', NEW.max_websites
      );
    END IF;

    IF NEW.features IS DISTINCT FROM OLD.features THEN
      IF NEW.features ? 'branch_website' THEN NEW.branch_website_included := COALESCE((NEW.features->>'branch_website')::boolean, NEW.branch_website_included); END IF;
      IF NEW.features ? 'custom_website' THEN NEW.custom_website_included := COALESCE((NEW.features->>'custom_website')::boolean, NEW.custom_website_included); END IF;
      IF NEW.features ? 'cross_branch_reports' THEN NEW.cross_branch_reports := COALESCE((NEW.features->>'cross_branch_reports')::boolean, NEW.cross_branch_reports); END IF;
      IF NEW.features ? 'shared_members' THEN NEW.shared_members := COALESCE((NEW.features->>'shared_members')::boolean, NEW.shared_members); END IF;
    ELSE
      NEW.features := COALESCE(NEW.features, '{}'::jsonb) || jsonb_build_object(
        'branch_website', NEW.branch_website_included,
        'custom_website', NEW.custom_website_included,
        'cross_branch_reports', NEW.cross_branch_reports,
        'shared_members', NEW.shared_members
      );
    END IF;
    NEW.catalog_version := COALESCE(OLD.catalog_version, 1) + 1;
  END IF;
  NEW.trial_days := COALESCE(NEW.default_trial_days, NEW.trial_days, 0);
  NEW.updated_at := now();
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_sync_subscription_plan_catalog ON public.subscription_plans;
CREATE TRIGGER trg_sync_subscription_plan_catalog
  BEFORE INSERT OR UPDATE ON public.subscription_plans
  FOR EACH ROW EXECUTE FUNCTION public.fn_sync_subscription_plan_catalog();

-- ----------------------------------------------------------------------------
-- 2. ACCOUNT SUBSCRIPTIONS (Canonical status, anchor day, integrity checks)
-- ----------------------------------------------------------------------------
ALTER TABLE public.account_subscriptions
  ADD COLUMN IF NOT EXISTS billing_cycle text NOT NULL DEFAULT 'free',
  ADD COLUMN IF NOT EXISTS trial_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS current_period_start timestamptz,
  ADD COLUMN IF NOT EXISTS period_anchor_day smallint,
  ADD COLUMN IF NOT EXISTS grace_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS pending_plan_id uuid REFERENCES public.subscription_plans(id),
  ADD COLUMN IF NOT EXISTS pending_billing_cycle text,
  ADD COLUMN IF NOT EXISTS pending_effective_at timestamptz;

-- Normalize legacy status strings before enforcing CHECK constraint
UPDATE public.account_subscriptions SET status = 'trialing' WHERE status = 'trial';
UPDATE public.account_subscriptions SET status = 'grace_period' WHERE status = 'grace';

-- Backfill billing_cycle and period columns cleanly so integrity checks pass
UPDATE public.account_subscriptions
SET billing_cycle = CASE
      WHEN is_lifetime = true THEN 'lifetime'
      WHEN status = 'trialing' THEN 'trial'
      WHEN current_period_end IS NOT NULL THEN
        CASE WHEN (current_period_end - COALESCE(current_period_start, created_at)) > interval '60 days' THEN 'yearly' ELSE 'monthly' END
      ELSE 'free'
    END,
    trial_started_at = CASE WHEN status = 'trialing' AND trial_started_at IS NULL THEN created_at ELSE trial_started_at END,
    trial_ends_at = CASE WHEN status = 'trialing' AND trial_ends_at IS NULL THEN created_at + interval '14 days' ELSE trial_ends_at END,
    current_period_end = CASE WHEN is_lifetime = true THEN NULL ELSE current_period_end END,
    current_period_start = CASE
      WHEN is_lifetime = false AND current_period_end IS NOT NULL AND current_period_start IS NULL
      THEN LEAST(created_at, current_period_end - interval '1 second')
      ELSE current_period_start
    END,
    period_anchor_day = CASE
      WHEN is_lifetime = false AND current_period_end IS NOT NULL AND period_anchor_day IS NULL
      THEN EXTRACT(DAY FROM COALESCE(current_period_start, created_at) AT TIME ZONE 'UTC')::smallint
      ELSE period_anchor_day
    END;

ALTER TABLE public.account_subscriptions DROP CONSTRAINT IF EXISTS chk_status;
ALTER TABLE public.account_subscriptions
  ADD CONSTRAINT chk_status CHECK (status IN ('trialing', 'active', 'grace_period', 'expired', 'suspended', 'cancelled'));

ALTER TABLE public.account_subscriptions DROP CONSTRAINT IF EXISTS chk_sub_billing_cycle;
ALTER TABLE public.account_subscriptions
  ADD CONSTRAINT chk_sub_billing_cycle CHECK (billing_cycle IN ('free', 'trial', 'monthly', 'yearly', 'lifetime'));

ALTER TABLE public.account_subscriptions DROP CONSTRAINT IF EXISTS chk_sub_anchor_day;
ALTER TABLE public.account_subscriptions
  ADD CONSTRAINT chk_sub_anchor_day CHECK (period_anchor_day IS NULL OR (period_anchor_day >= 1 AND period_anchor_day <= 31));

ALTER TABLE public.account_subscriptions DROP CONSTRAINT IF EXISTS chk_sub_lifetime_integrity;
ALTER TABLE public.account_subscriptions
  ADD CONSTRAINT chk_sub_lifetime_integrity CHECK (
    (is_lifetime = false) OR (current_period_end IS NULL AND billing_cycle = 'lifetime')
  );

ALTER TABLE public.account_subscriptions DROP CONSTRAINT IF EXISTS chk_sub_paid_period_integrity;
ALTER TABLE public.account_subscriptions
  ADD CONSTRAINT chk_sub_paid_period_integrity CHECK (
    (billing_cycle NOT IN ('monthly', 'yearly'))
    OR (current_period_start IS NOT NULL AND current_period_end IS NOT NULL AND current_period_end > current_period_start)
  );

ALTER TABLE public.account_subscriptions DROP CONSTRAINT IF EXISTS chk_sub_trial_integrity;
ALTER TABLE public.account_subscriptions
  ADD CONSTRAINT chk_sub_trial_integrity CHECK (
    (billing_cycle <> 'trial') OR (trial_ends_at IS NOT NULL)
  );

-- ----------------------------------------------------------------------------
-- 3. ACCOUNT ENTITLEMENT OVERRIDES (VIP / Custom deals / Category add-ons)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.account_entitlement_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  override_type text NOT NULL CHECK (override_type IN ('limit', 'feature', 'category_addon')),
  key text NOT NULL,
  value jsonb NOT NULL,
  category text,
  expires_at timestamptz,
  reason text NOT NULL DEFAULT '',
  created_by uuid,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_acc_ent_overrides_account
  ON public.account_entitlement_overrides (account_id)
  WHERE revoked_at IS NULL;
ALTER TABLE public.account_entitlement_overrides ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 4. SUBSCRIPTION EVENTS (Append-only immutable audit ledger)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  actor_user_id uuid,
  source text NOT NULL CHECK (source IN ('onboarding', 'voucher', 'admin', 'cron', 'system')),
  event_type text NOT NULL CHECK (event_type IN (
    'trial_started', 'voucher_redeemed', 'renewed', 'upgraded',
    'downgraded_scheduled', 'downgraded_applied', 'grace_entered',
    'expired', 'suspended', 'reactivated', 'cancelled', 'admin_override'
  )),
  from_plan_id uuid REFERENCES public.subscription_plans(id),
  to_plan_id uuid REFERENCES public.subscription_plans(id),
  from_status text,
  to_status text,
  billing_cycle text,
  voucher_id uuid,
  period_start timestamptz,
  period_end timestamptz,
  credit_dzd integer NOT NULL DEFAULT 0,
  idempotency_key text UNIQUE,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_subscription_events_account
  ON public.subscription_events (account_id, created_at DESC);
ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 5. LICENSE VOUCHERS & REDEMPTION ATTEMPTS HARDENING
-- ----------------------------------------------------------------------------
ALTER TABLE public.license_vouchers
  ADD COLUMN IF NOT EXISTS billing_cycle text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'available',
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_reason text,
  ADD COLUMN IF NOT EXISTS batch_id uuid,
  ADD COLUMN IF NOT EXISTS issued_to_email text,
  ADD COLUMN IF NOT EXISTS amount_paid_dzd integer,
  ADD COLUMN IF NOT EXISTS payment_ref text,
  ADD COLUMN IF NOT EXISTS code_hash text;

UPDATE public.license_vouchers
SET redeemed_by_account_id = COALESCE(redeemed_by_account_id, redeemed_by),
    billing_cycle = CASE
      WHEN billing_cycle IN ('monthly', 'yearly', 'lifetime') THEN billing_cycle
      WHEN duration_months = -1 THEN 'lifetime'
      WHEN duration_months >= 12 THEN 'yearly'
      ELSE 'monthly'
    END,
    status = CASE
      WHEN is_redeemed = true THEN 'redeemed'
      WHEN revoked_at IS NOT NULL THEN 'revoked'
      WHEN expires_at IS NOT NULL AND expires_at < now() THEN 'expired'
      ELSE 'available'
    END,
    code_hash = COALESCE(code_hash, encode(digest(upper(trim(code)), 'sha256'), 'hex'));

ALTER TABLE public.license_vouchers ALTER COLUMN billing_cycle SET NOT NULL;
ALTER TABLE public.license_vouchers DROP CONSTRAINT IF EXISTS chk_voucher_billing_cycle;
ALTER TABLE public.license_vouchers
  ADD CONSTRAINT chk_voucher_billing_cycle CHECK (billing_cycle IN ('monthly', 'yearly', 'lifetime'));
ALTER TABLE public.license_vouchers DROP CONSTRAINT IF EXISTS chk_voucher_status;
ALTER TABLE public.license_vouchers
  ADD CONSTRAINT chk_voucher_status CHECK (status IN ('available', 'reserved', 'redeemed', 'revoked', 'expired'));
ALTER TABLE public.license_vouchers DROP CONSTRAINT IF EXISTS chk_duration;
ALTER TABLE public.license_vouchers
  ADD CONSTRAINT chk_duration CHECK (
    (billing_cycle = 'lifetime' AND duration_months = -1)
    OR (billing_cycle IN ('monthly', 'yearly') AND duration_months > 0)
  );

CREATE OR REPLACE FUNCTION public.fn_guard_voucher_lifetime_allowed()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_allowed boolean;
BEGIN
  IF NEW.billing_cycle = 'lifetime' OR NEW.duration_months = -1 THEN
    SELECT lifetime_allowed INTO v_allowed FROM public.subscription_plans WHERE id = NEW.plan_id LIMIT 1;
    IF NOT COALESCE(v_allowed, false) THEN
      RAISE EXCEPTION 'LIFETIME_NOT_ALLOWED_FOR_PLAN' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  NEW.code_hash := encode(digest(upper(trim(NEW.code)), 'sha256'), 'hex');
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_guard_voucher_lifetime_allowed ON public.license_vouchers;
CREATE TRIGGER trg_guard_voucher_lifetime_allowed
  BEFORE INSERT OR UPDATE ON public.license_vouchers
  FOR EACH ROW EXECUTE FUNCTION public.fn_guard_voucher_lifetime_allowed();

-- Clean up voucher_redemption_attempts (remove plaintext codes & redundant success column)
ALTER TABLE public.voucher_redemption_attempts
  ADD COLUMN IF NOT EXISTS voucher_suffix text;
UPDATE public.voucher_redemption_attempts
SET voucher_suffix = COALESCE(voucher_suffix, CASE WHEN voucher_code IS NOT NULL THEN right(upper(trim(voucher_code)), 4) ELSE NULL END),
    voucher_code = NULL,
    succeeded = COALESCE(succeeded, success, false)
WHERE voucher_code IS NOT NULL OR voucher_suffix IS NULL;
ALTER TABLE public.voucher_redemption_attempts DROP COLUMN IF EXISTS success;
CREATE INDEX IF NOT EXISTS idx_voucher_attempts_account_time
  ON public.voucher_redemption_attempts (account_id, attempted_at DESC);
CREATE INDEX IF NOT EXISTS idx_voucher_attempts_user_time
  ON public.voucher_redemption_attempts (attempted_by_user_id, attempted_at DESC);

-- ----------------------------------------------------------------------------
-- 6. STAFF INVITES & PARTIAL UNIQUE ACTIVE AUTH LINK
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.staff_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  business_id uuid REFERENCES public.businesses(id) ON DELETE CASCADE,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  staff_id uuid REFERENCES public.staff(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'staff',
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  accepted_by_user_id uuid,
  revoked_at timestamptz,
  invited_by_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_invites_open_email
  ON public.staff_invites (account_id, lower(trim(email)))
  WHERE accepted_at IS NULL AND revoked_at IS NULL;
ALTER TABLE public.staff_invites ENABLE ROW LEVEL SECURITY;

-- Replace global unique constraint so soft-deleted staff can be cleanly re-hired/re-linked
ALTER TABLE public.staff DROP CONSTRAINT IF EXISTS uq_staff_auth_user;
CREATE UNIQUE INDEX IF NOT EXISTS uq_staff_auth_user_active
  ON public.staff (auth_user_id)
  WHERE auth_user_id IS NOT NULL AND deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 7. IDENTITY & ACCESS HELPERS (Staff-first, status-checked, anti-split-brain)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_auth_account_id()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(
    (
      SELECT s.account_id
      FROM public.staff s
      WHERE s.auth_user_id = (SELECT auth.uid())
        AND s.is_active = true
        AND s.deleted_at IS NULL
        AND COALESCE(lower(s.status), 'active') NOT IN ('frozen', 'terminated')
      ORDER BY (lower(s.role) = 'owner') DESC, s.created_at ASC
      LIMIT 1
    ),
    (
      SELECT a.id
      FROM public.accounts a
      WHERE a.id = (SELECT auth.uid())
        AND a.is_active = true
        AND a.deleted_at IS NULL
      LIMIT 1
    )
  );
$function$;

CREATE OR REPLACE FUNCTION public.get_auth_staff_id()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT s.id
  FROM public.staff s
  WHERE s.auth_user_id = (SELECT auth.uid())
    AND s.is_active = true
    AND s.deleted_at IS NULL
    AND COALESCE(lower(s.status), 'active') NOT IN ('frozen', 'terminated')
  ORDER BY s.created_at ASC
  LIMIT 1;
$function$;

CREATE OR REPLACE FUNCTION public.is_tenant_owner()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    EXISTS (
      SELECT 1 FROM public.staff s
      WHERE s.auth_user_id = (SELECT auth.uid())
        AND s.is_active = true
        AND s.deleted_at IS NULL
        AND COALESCE(lower(s.status), 'active') NOT IN ('frozen', 'terminated')
        AND lower(s.role) = 'owner'
    )
    OR (
      EXISTS (
        SELECT 1 FROM public.accounts a
        WHERE a.id = (SELECT auth.uid())
          AND a.is_active = true
          AND a.deleted_at IS NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.staff s
        WHERE s.auth_user_id = (SELECT auth.uid())
          AND s.is_active = true
          AND s.deleted_at IS NULL
          AND COALESCE(lower(s.status), 'active') NOT IN ('frozen', 'terminated')
          AND lower(s.role) <> 'owner'
      )
    );
$function$;

CREATE OR REPLACE FUNCTION public.is_tenant_admin()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    public.is_tenant_owner()
    OR EXISTS (
      SELECT 1 FROM public.staff s
      WHERE s.auth_user_id = (SELECT auth.uid())
        AND s.is_active = true
        AND s.deleted_at IS NULL
        AND COALESCE(lower(s.status), 'active') NOT IN ('frozen', 'terminated')
        AND lower(s.role) IN ('manager', 'agency_director')
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_access_branch(p_branch_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    p_branch_id IS NOT NULL AND (
      (
        public.is_tenant_owner()
        AND EXISTS (
          SELECT 1 FROM public.branches b
          WHERE b.id = p_branch_id
            AND b.account_id = public.get_auth_account_id()
            AND b.deleted_at IS NULL
            AND b.is_active = true
        )
      )
      OR EXISTS (
        SELECT 1
        FROM public.staff s
        JOIN public.branches b ON b.account_id = s.account_id
        WHERE b.id = p_branch_id
          AND b.deleted_at IS NULL
          AND b.is_active = true
          AND s.auth_user_id = (SELECT auth.uid())
          AND s.is_active = true
          AND s.deleted_at IS NULL
          AND COALESCE(lower(s.status), 'active') NOT IN ('frozen', 'terminated')
          AND (
            lower(s.role) IN ('owner', 'agency_director')
            OR s.branch_id = p_branch_id
            OR EXISTS (
              SELECT 1 FROM public.staff_branch_assignments sba
              WHERE sba.staff_id = s.id AND sba.branch_id = p_branch_id AND sba.deleted_at IS NULL
            )
          )
      )
    );
$function$;

-- ----------------------------------------------------------------------------
-- 8. ANCHORED CALENDAR PERIOD MATH & EFFECTIVE ENTITLEMENT RESOLVER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.add_anchored_months(
  p_base timestamptz,
  p_months integer,
  p_anchor_day smallint DEFAULT NULL
)
RETURNS timestamptz
LANGUAGE plpgsql
IMMUTABLE
AS $function$
DECLARE
  v_utc timestamp := p_base AT TIME ZONE 'UTC';
  v_anchor int := COALESCE(p_anchor_day, EXTRACT(DAY FROM v_utc)::int);
  v_target_month timestamp;
  v_last_day int;
  v_clamped_day int;
BEGIN
  v_target_month := date_trunc('month', v_utc) + make_interval(months => GREATEST(0, p_months));
  v_last_day := EXTRACT(DAY FROM (v_target_month + interval '1 month' - interval '1 day'))::int;
  v_clamped_day := LEAST(GREATEST(1, v_anchor), v_last_day);
  RETURN (
    date_trunc('month', v_target_month)
    + make_interval(days => v_clamped_day - 1)
    + (v_utc - date_trunc('day', v_utc))
  ) AT TIME ZONE 'UTC';
END;
$function$;

CREATE OR REPLACE FUNCTION public.count_account_usage(p_account_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'businesses', (
      SELECT count(*)::int FROM public.businesses b
      WHERE b.account_id = p_account_id
        AND b.deleted_at IS NULL
        AND COALESCE(b.is_active, true) = true
        AND b.archived_at IS NULL
    ),
    'branches', (
      SELECT count(*)::int FROM public.branches br
      WHERE br.account_id = p_account_id
        AND br.deleted_at IS NULL
        AND COALESCE(br.is_active, true) = true
        AND br.archived_at IS NULL
        AND COALESCE(lower(br.operational_status), 'active') <> 'archived'
    ),
    'devices', (
      SELECT count(*)::int FROM public.devices d
      WHERE d.account_id = p_account_id
        AND d.deleted_at IS NULL
        AND COALESCE(d.is_active, true) = true
        AND d.revoked_at IS NULL
    ),
    'staff', (
      SELECT count(*)::int FROM public.staff s
      WHERE s.account_id = p_account_id
        AND s.deleted_at IS NULL
        AND COALESCE(s.is_active, true) = true
        AND COALESCE(lower(s.status), 'active') NOT IN ('frozen', 'terminated')
    ),
    'websites', (
      SELECT count(*)::int FROM public.sites si
      WHERE si.account_id = p_account_id
        AND si.deleted_at IS NULL
        AND COALESCE(lower(si.status), 'draft') NOT IN ('archived', 'disabled', 'suspended')
    )
  );
$function$;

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

  -- Dynamic status calculation (immediate enforcement before cron runs)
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

  -- Merge Layer 1 base limits & features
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

  -- Merge optional category override
  IF p_category IS NOT NULL AND v_sub.plan_category_overrides ? p_category THEN
    v_cat_override := v_sub.plan_category_overrides -> p_category;
    IF v_cat_override ? 'limits' THEN
      v_limits := v_limits || (v_cat_override -> 'limits');
    END IF;
    IF v_cat_override ? 'features' THEN
      v_features := v_features || (v_cat_override -> 'features');
    END IF;
  END IF;

  -- Merge active per-account overrides (VIP / custom add-ons)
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

-- Server-authoritative entitlement check (ignores client-supplied p_current_count!)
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
  v_caller_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_eff jsonb;
  v_status text;
  v_limit int;
  v_used int := 0;
  v_allowed boolean := false;
  v_reason text := 'OK';
  v_feature_val jsonb;
BEGIN
  IF v_caller_role <> 'service_role' AND (v_auth IS NULL OR v_auth <> p_account_id) THEN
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

CREATE OR REPLACE FUNCTION public.check_account_license_entitlement(p_account_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  SELECT public.check_account_license_entitlement(p_account_id, 'businesses', NULL, NULL);
$$;

-- Device status check now uses get_effective_subscription (fixes unpaid/expired active plans!)
CREATE OR REPLACE FUNCTION public.check_subscription_status(p_hardware_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_device record;
  v_eff jsonb;
BEGIN
  SELECT d.account_id INTO v_device
  FROM public.devices d
  WHERE d.hardware_id = p_hardware_id
    AND d.is_active = true
    AND d.deleted_at IS NULL
    AND d.revoked_at IS NULL
  LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'device_not_found');
  END IF;
  v_eff := public.get_effective_subscription(v_device.account_id, NULL);
  IF NOT COALESCE((v_eff->>'found')::boolean, false) THEN
    RETURN jsonb_build_object('status', 'no_subscription');
  END IF;
  RETURN jsonb_build_object(
    'status', v_eff->>'status',
    'billing_cycle', v_eff->>'billing_cycle',
    'is_lifetime', COALESCE((v_eff->>'is_lifetime')::boolean, false),
    'plan_code', v_eff->>'plan_code',
    'plan_name', v_eff->>'plan_name',
    'tier_rank', COALESCE((v_eff->>'tier_rank')::int, 0),
    'days_remaining', v_eff->'days_remaining',
    'trial_ends_at', v_eff->'trial_ends_at',
    'current_period_end', v_eff->'current_period_end',
    'grace_ends_at', v_eff->'grace_ends_at',
    'max_businesses', COALESCE(((v_eff->'limits')->>'businesses')::int, 1),
    'max_branches', COALESCE(((v_eff->'limits')->>'branches')::int, 1),
    'max_devices', COALESCE(((v_eff->'limits')->>'devices')::int, 1),
    'max_staff', COALESCE(((v_eff->'limits')->>'staff')::int, 3),
    'max_websites', COALESCE(((v_eff->'limits')->>'websites')::int, 0),
    'cross_branch_reports', COALESCE(((v_eff->'features')->>'cross_branch_reports')::boolean, false),
    'shared_members', COALESCE(((v_eff->'features')->>'shared_members')::boolean, false),
    'server_now', v_eff->'server_now'
  );
END; $$;

-- ----------------------------------------------------------------------------
-- 9. AUTH CONTEXT & STAFF INVITE CLAIM (Anti-split-brain guarantee)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_auth_context()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_email text := lower(trim(COALESCE(auth.jwt() ->> 'email', '')));
  v_staff record;
  v_disabled_staff record;
  v_account record;
  v_invite record;
  v_biz_ids jsonb := '[]'::jsonb;
  v_br_ids jsonb := '[]'::jsonb;
  v_eff jsonb;
  v_role_kind text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('authenticated', false, 'state', 'unauthenticated', 'role_kind', 'unauthenticated', 'server_now', now());
  END IF;

  -- 1. Active non-owner OR owner staff binding ALWAYS resolves to employer account_id
  SELECT * INTO v_staff
  FROM public.staff s
  WHERE s.auth_user_id = v_uid
    AND s.is_active = true
    AND s.deleted_at IS NULL
    AND COALESCE(lower(s.status), 'active') NOT IN ('frozen', 'terminated')
  ORDER BY (lower(s.role) = 'owner') DESC, s.created_at ASC
  LIMIT 1;

  IF FOUND THEN
    IF lower(v_staff.role) IN ('owner', 'agency_director') THEN
      SELECT COALESCE(jsonb_agg(b.id), '[]'::jsonb) INTO v_biz_ids
      FROM public.businesses b WHERE b.account_id = v_staff.account_id AND b.deleted_at IS NULL;
      SELECT COALESCE(jsonb_agg(br.id), '[]'::jsonb) INTO v_br_ids
      FROM public.branches br WHERE br.account_id = v_staff.account_id AND br.deleted_at IS NULL;
    ELSE
      SELECT COALESCE(jsonb_agg(DISTINCT br.business_id), '[]'::jsonb),
             COALESCE(jsonb_agg(DISTINCT br.id), '[]'::jsonb)
      INTO v_biz_ids, v_br_ids
      FROM public.branches br
      WHERE br.account_id = v_staff.account_id
        AND br.deleted_at IS NULL
        AND (
          br.id = v_staff.branch_id
          OR EXISTS (
            SELECT 1 FROM public.staff_branch_assignments sba
            WHERE sba.staff_id = v_staff.id AND sba.branch_id = br.id AND sba.deleted_at IS NULL
          )
        );
    END IF;

    v_role_kind := CASE WHEN lower(v_staff.role) = 'owner' THEN 'owner' ELSE 'staff' END;
    v_eff := public.get_effective_subscription(v_staff.account_id, NULL);
    RETURN jsonb_build_object(
      'authenticated', true,
      'state', v_role_kind,
      'role_kind', v_role_kind,
      'auth_user_id', v_uid,
      'account_id', v_staff.account_id,
      'staff_id', v_staff.id,
      'role', v_staff.role,
      'staff_role', v_staff.role,
      'branch_id', v_staff.branch_id,
      'full_name', v_staff.full_name,
      'email', COALESCE(v_staff.email, v_email),
      'allowed_business_ids', v_biz_ids,
      'allowed_branch_ids', v_br_ids,
      'effective_subscription', v_eff,
      'server_now', now()
    );
  END IF;

  -- 1b. Suspended / frozen / terminated staff binding MUST return disabled (never fall through to onboarding!)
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
      'role', v_disabled_staff.role,
      'staff_role', v_disabled_staff.role,
      'reason', COALESCE(NULLIF(lower(v_disabled_staff.status), ''), 'inactive'),
      'server_now', now()
    );
  END IF;

  -- 2. Pending valid staff invite matching verified email (never create a separate owner account!)
  IF v_email <> '' THEN
    SELECT i.id, i.account_id, i.business_id, i.branch_id, i.role, i.email, i.expires_at, b.name AS business_name
    INTO v_invite
    FROM public.staff_invites i
    LEFT JOIN public.businesses b ON b.id = i.business_id
    WHERE lower(trim(i.email)) = v_email
      AND i.accepted_at IS NULL
      AND i.revoked_at IS NULL
      AND i.expires_at > now()
    ORDER BY i.created_at DESC
    LIMIT 1;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'authenticated', true,
        'state', 'invite_pending',
        'role_kind', 'invite_pending',
        'auth_user_id', v_uid,
        'account_id', v_invite.account_id,
        'invite_id', v_invite.id,
        'role', v_invite.role,
        'branch_id', v_invite.branch_id,
        'email', v_invite.email,
        'account_name', v_invite.business_name,
        'pending_invite', jsonb_build_object(
          'id', v_invite.id,
          'business_name', v_invite.business_name,
          'role', v_invite.role,
          'branch_id', v_invite.branch_id,
          'email', v_invite.email,
          'expires_at', v_invite.expires_at
        ),
        'server_now', now()
      );
    END IF;
  END IF;

  -- 3. Existing Owner account
  SELECT * INTO v_account
  FROM public.accounts a
  WHERE a.id = v_uid AND a.is_active = true AND a.deleted_at IS NULL
  LIMIT 1;
  IF FOUND THEN
    SELECT COALESCE(jsonb_agg(b.id), '[]'::jsonb) INTO v_biz_ids
    FROM public.businesses b WHERE b.account_id = v_account.id AND b.deleted_at IS NULL;
    SELECT COALESCE(jsonb_agg(br.id), '[]'::jsonb) INTO v_br_ids
    FROM public.branches br WHERE br.account_id = v_account.id AND br.deleted_at IS NULL;
    v_eff := public.get_effective_subscription(v_account.id, NULL);
    RETURN jsonb_build_object(
      'authenticated', true,
      'state', 'owner',
      'role_kind', 'owner',
      'auth_user_id', v_uid,
      'account_id', v_account.id,
      'staff_id', NULL,
      'role', 'owner',
      'staff_role', 'owner',
      'branch_id', NULL,
      'full_name', v_account.full_name,
      'email', v_account.email,
      'allowed_business_ids', v_biz_ids,
      'allowed_branch_ids', v_br_ids,
      'effective_subscription', v_eff,
      'server_now', now()
    );
  END IF;

  -- 4. Brand-new user eligible for Owner onboarding
  RETURN jsonb_build_object(
    'authenticated', true,
    'state', 'onboarding_required',
    'role_kind', 'onboarding_required',
    'auth_user_id', v_uid,
    'account_id', NULL,
    'email', v_email,
    'server_now', now()
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.claim_staff_invite(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_email text := lower(trim(COALESCE(auth.jwt() ->> 'email', '')));
  v_hash text := encode(digest(trim(COALESCE(p_token, '')), 'sha256'), 'hex');
  v_inv record;
  v_staff_id uuid;
  v_ent jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED', 'message', 'Please sign in before claiming this invitation.');
  END IF;
  IF trim(COALESCE(p_token, '')) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'EMPTY_TOKEN', 'message', 'Invitation token is required.');
  END IF;

  -- Lock invite row
  SELECT * INTO v_inv
  FROM public.staff_invites
  WHERE token_hash = v_hash
    AND accepted_at IS NULL
    AND revoked_at IS NULL
    AND expires_at > now()
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_OR_EXPIRED_INVITE', 'message', 'This invitation is invalid, revoked, or expired.');
  END IF;

  IF v_email <> '' AND lower(trim(v_inv.email)) <> v_email THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVITE_EMAIL_MISMATCH', 'message', 'Please sign in with the email address that received this invitation.');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || v_inv.account_id::text));

  -- Ensure staff user isn't already actively linked elsewhere
  IF EXISTS (
    SELECT 1 FROM public.staff s
    WHERE s.auth_user_id = v_uid AND s.deleted_at IS NULL AND s.account_id <> v_inv.account_id
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'ALREADY_LINKED_TO_ANOTHER_ACCOUNT', 'message', 'This email is already linked to another organization.');
  END IF;

  IF v_inv.staff_id IS NOT NULL THEN
    UPDATE public.staff
    SET auth_user_id = v_uid,
        email = lower(trim(v_inv.email)),
        is_active = true,
        status = 'active',
        updated_at = now()
    WHERE id = v_inv.staff_id
      AND account_id = v_inv.account_id
      AND deleted_at IS NULL
    RETURNING id INTO v_staff_id;
  END IF;

  IF v_staff_id IS NULL THEN
    v_ent := public.check_account_license_entitlement(v_inv.account_id, 'staff', NULL, NULL);
    IF NOT COALESCE((v_ent->>'allowed')::boolean, false) THEN
      RETURN jsonb_build_object('success', false, 'error', v_ent->>'reason', 'message', 'The organization has reached its user limit.');
    END IF;
    INSERT INTO public.staff (
      account_id, business_id, branch_id, auth_user_id, full_name, email, role, is_active, status
    ) VALUES (
      v_inv.account_id, v_inv.business_id, v_inv.branch_id, v_uid,
      split_part(v_inv.email, '@', 1), lower(trim(v_inv.email)), v_inv.role, true, 'active'
    )
    RETURNING id INTO v_staff_id;
  END IF;

  UPDATE public.staff_invites
  SET accepted_at = now(), accepted_by_user_id = v_uid, staff_id = v_staff_id, updated_at = now()
  WHERE id = v_inv.id;

  -- Deliberately DO NOT insert into public.accounts!
  RETURN jsonb_build_object(
    'success', true,
    'account_id', v_inv.account_id,
    'staff_id', v_staff_id,
    'branch_id', v_inv.branch_id,
    'role', v_inv.role,
    'effective_subscription', public.get_effective_subscription(v_inv.account_id, NULL)
  );
END;
$function$;

-- ----------------------------------------------------------------------------
-- 10. HARDENED VOUCHER GENERATION, VERIFICATION & REDEMPTION
-- ----------------------------------------------------------------------------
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
SET search_path TO 'public', 'pg_temp'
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
  v_code text;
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
    v_code := 'ATR-' || v_plan_code || '-' || v_cycle_tok || '-'
      || upper(substring(encode(gen_random_bytes(2), 'hex'), 1, 4))
      || '-'
      || upper(substring(encode(gen_random_bytes(2), 'hex'), 1, 4));
    WHILE EXISTS (SELECT 1 FROM public.license_vouchers WHERE upper(code) = upper(v_code)) LOOP
      v_code := 'ATR-' || v_plan_code || '-' || v_cycle_tok || '-'
        || upper(substring(encode(gen_random_bytes(2), 'hex'), 1, 4))
        || '-'
        || upper(substring(encode(gen_random_bytes(2), 'hex'), 1, 4));
    END LOOP;

    INSERT INTO public.license_vouchers (
      code, code_hash, plan_id, billing_cycle, duration_months, is_redeemed, status, batch_id, created_by_note
    ) VALUES (
      v_code, encode(digest(upper(v_code), 'sha256'), 'hex'),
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

CREATE OR REPLACE FUNCTION public.redeem_license_voucher(
  p_account_id uuid,
  p_voucher_code text,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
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
  -- Strictly Owner (or service_role) only!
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

  -- Idempotent replay check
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
  WHERE upper(trim(code)) = v_code_norm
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

  -- Strictly disallow misconfigured duration_months = 0 or NULL (never grant accidental lifetime!)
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

  -- Load existing subscription for upgrade/downgrade & stacking rules
  SELECT s.*, p.sort_order AS cur_sort_order
  INTO v_existing
  FROM public.account_subscriptions s
  JOIN public.subscription_plans p ON p.id = s.plan_id
  WHERE s.account_id = p_account_id
  FOR UPDATE;
  v_has_existing := FOUND;

  IF v_has_existing THEN
    v_existing_rank := COALESCE(v_existing.cur_sort_order, 0);
    -- Never let a lower-tier voucher silently downgrade an active paid/lifetime plan
    IF v_existing.status IN ('active', 'grace_period') AND v_existing.billing_cycle <> 'free' THEN
      IF v_plan.sort_order < v_existing_rank AND (v_existing.is_lifetime OR COALESCE(v_existing.current_period_end, v_now) > v_now) THEN
        RETURN jsonb_build_object('success', false, 'code', 'DOWNGRADE_BLOCKED', 'message', 'Cannot redeem a lower-tier voucher while a higher plan is active.');
      END IF;
      -- Never let a time-limited voucher overwrite a lifetime license of equal/higher tier
      IF v_existing.is_lifetime AND NOT v_is_lifetime AND v_plan.sort_order <= v_existing_rank THEN
        RETURN jsonb_build_object('success', false, 'code', 'LIFETIME_ACTIVE', 'message', 'Account already has an active lifetime license for this tier.');
      END IF;
    END IF;
  END IF;

  -- Period math: stack same-tier paid renewals from GREATEST(current_period_end, now())
  IF v_is_lifetime THEN
    v_period_start := v_now;
    v_period_end := NULL;
    v_anchor_day := NULL;
  ELSIF v_has_existing AND v_existing.plan_id = v_voucher.plan_id AND v_existing.status IN ('active', 'grace_period') AND v_existing.current_period_end IS NOT NULL THEN
    v_anchor_day := COALESCE(v_existing.period_anchor_day, EXTRACT(DAY FROM v_existing.current_period_end AT TIME ZONE 'UTC')::smallint);
    v_period_start := COALESCE(v_existing.current_period_start, v_now);
    v_period_end := public.add_anchored_months(GREATEST(v_existing.current_period_end, v_now), v_voucher.duration_months, v_anchor_day);
  ELSE
    -- Trial -> Paid or Upgrade starts fresh paid cycle immediately today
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
      redeemed_by_account_id = p_account_id,
      redeemed_by = p_account_id,
      redeemed_at = v_now
  WHERE id = v_voucher.id;

  INSERT INTO public.account_subscriptions (
    account_id, plan_id, status, billing_cycle, is_lifetime,
    trial_ends_at, grace_started_at, grace_ends_at,
    current_period_start, current_period_end, period_anchor_day,
    activated_by_voucher, last_verified_at, created_at, updated_at
  ) VALUES (
    p_account_id, v_voucher.plan_id, 'active', v_cycle, v_is_lifetime,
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
    account_id, attempted_by_user_id, voucher_code_hash, voucher_suffix, succeeded, attempted_at
  ) VALUES (
    p_account_id, auth.uid(), v_code_hash, v_suffix, true, v_now
  );

  RETURN jsonb_build_object(
    'success', true,
    'event_type', v_event_type,
    'plan', jsonb_build_object(
      'code', v_plan.code,
      'name', v_plan.name,
      'tier_rank', v_plan.tier_rank,
      'is_lifetime', v_is_lifetime,
      'billing_cycle', v_cycle,
      'current_period_start', v_period_start,
      'current_period_end', v_period_end
    ),
    'effective_subscription', public.get_effective_subscription(p_account_id, NULL),
    'message', 'License activated successfully!'
  );
END;
$function$;

-- Stop leaking tenant UUIDs in verification RPCs
CREATE OR REPLACE FUNCTION public.verify_license_key(p_lookup_key text, p_hardware_id text, p_label text DEFAULT NULL::text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_voucher record;
  v_clean_key text := upper(trim(COALESCE(p_lookup_key, '')));
BEGIN
  IF v_clean_key = '' THEN
    RETURN jsonb_build_object('valid', false, 'message', 'License key cannot be empty.');
  END IF;
  SELECT v.id, v.is_redeemed, v.status, v.billing_cycle, v.revoked_at, v.expires_at,
         p.code AS plan_code, p.name AS plan_name
  INTO v_voucher
  FROM public.license_vouchers v
  LEFT JOIN public.subscription_plans p ON p.id = v.plan_id
  WHERE upper(trim(v.code)) = v_clean_key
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
END; $$;

CREATE OR REPLACE FUNCTION public.verify_voucher_code(p_voucher_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_voucher record;
BEGIN
  IF p_voucher_code IS NULL OR trim(p_voucher_code) = '' THEN
    RETURN jsonb_build_object('success', false, 'error', 'EMPTY_CODE');
  END IF;
  SELECT v.billing_cycle, v.duration_months, v.is_redeemed, v.status, v.revoked_at, v.expires_at, p.code AS plan_code
  INTO v_voucher
  FROM public.license_vouchers v
  LEFT JOIN public.subscription_plans p ON p.id = v.plan_id
  WHERE upper(trim(v.code)) = upper(trim(p_voucher_code));
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_VOUCHER_CODE');
  END IF;
  RETURN jsonb_build_object(
    'success', true,
    'is_valid', (v_voucher.status = 'available' AND v_voucher.revoked_at IS NULL AND (v_voucher.expires_at IS NULL OR v_voucher.expires_at >= now())),
    'is_redeemed', v_voucher.is_redeemed,
    'status', v_voucher.status,
    'plan_code', v_voucher.plan_code,
    'billing_cycle', v_voucher.billing_cycle,
    'duration', v_voucher.duration_months
  );
END; $$;

-- ----------------------------------------------------------------------------
-- 11. HARDENED ONBOARDING, DEVICE REGISTRATION, BIZ/BRANCH/RESTORE & TRIGGERS
-- ----------------------------------------------------------------------------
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
  p_billing_cycle text DEFAULT 'trial'::text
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
    v_account_id, v_plan.id, v_status, v_cycle, false,
    CASE WHEN v_status = 'trialing' THEN v_now ELSE NULL END,
    v_trial_ends,
    v_now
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

CREATE OR REPLACE FUNCTION public.register_device(
  p_account_id uuid,
  p_branch_id uuid,
  p_hardware_id text,
  p_label text DEFAULT 'New PC'::text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_now timestamptz := now();
  v_auth uuid := public.get_auth_account_id();
  v_caller_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_ent jsonb;
  v_device_id uuid;
BEGIN
  IF v_caller_role <> 'service_role' AND (v_auth IS NULL OR v_auth <> p_account_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || p_account_id::text));

  IF EXISTS (
    SELECT 1 FROM public.devices
    WHERE hardware_id = p_hardware_id AND deleted_at IS NULL AND is_active = true
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'DEVICE_ALREADY_REGISTERED');
  END IF;

  v_ent := public.check_account_license_entitlement(p_account_id, 'devices', NULL, NULL);
  IF NOT COALESCE((v_ent->>'allowed')::boolean, false) THEN
    RETURN jsonb_build_object('success', false, 'error', v_ent->>'reason', 'entitlement', v_ent);
  END IF;

  INSERT INTO public.devices (account_id, branch_id, hardware_id, label, is_active, last_seen_at, registered_at)
  VALUES (p_account_id, p_branch_id, p_hardware_id, p_label, true, v_now, v_now)
  RETURNING id INTO v_device_id;

  RETURN jsonb_build_object('success', true, 'device_id', v_device_id, 'account_id', p_account_id, 'branch_id', p_branch_id);
END; $$;

CREATE OR REPLACE FUNCTION public.create_business_atomic(
  p_account_id uuid, p_name text, p_category text DEFAULT 'pos_inventory',
  p_address text DEFAULT NULL, p_phone text DEFAULT NULL, p_main_branch_name text DEFAULT 'Main Branch',
  p_main_branch_code text DEFAULT 'MAIN', p_business_id uuid DEFAULT NULL, p_branch_id uuid DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_auth uuid := public.get_auth_account_id();
  v_biz uuid := COALESCE(p_business_id, gen_random_uuid());
  v_br uuid := COALESCE(p_branch_id, gen_random_uuid());
  v_biz_ent jsonb;
  v_br_ent jsonb;
BEGIN
  IF v_auth IS NULL OR v_auth <> p_account_id OR NOT public.is_tenant_owner() THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || p_account_id::text));

  IF NOT EXISTS (SELECT 1 FROM public.businesses WHERE id = v_biz AND account_id = p_account_id) THEN
    v_biz_ent := public.check_account_license_entitlement(p_account_id, 'businesses', NULL, p_category);
    IF NOT COALESCE((v_biz_ent->>'allowed')::boolean, false) THEN
      RAISE EXCEPTION '%', v_biz_ent->>'reason' USING ERRCODE = 'P0001';
    END IF;
    v_br_ent := public.check_account_license_entitlement(p_account_id, 'branches', NULL, p_category);
    IF NOT COALESCE((v_br_ent->>'allowed')::boolean, false) THEN
      RAISE EXCEPTION '%', v_br_ent->>'reason' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  INSERT INTO public.businesses (id, account_id, name, category, address, phone, is_active, created_at, updated_at)
  VALUES (v_biz, p_account_id, trim(p_name), COALESCE(p_category, 'pos_inventory'), p_address, p_phone, true, now(), now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.branches (id, account_id, business_id, name, code, address, phone, is_main_branch, is_active, operational_status, created_at, updated_at)
  VALUES (v_br, p_account_id, v_biz, COALESCE(NULLIF(trim(p_main_branch_name), ''), 'Main Branch'), COALESCE(NULLIF(trim(p_main_branch_code), ''), 'MAIN'), p_address, p_phone, true, true, 'active', now(), now())
  ON CONFLICT (id) DO NOTHING;

  RETURN jsonb_build_object('business_id', v_biz, 'branch_id', v_br, 'success', true);
END; $$;

CREATE OR REPLACE FUNCTION public.create_branch_atomic(
  p_account_id uuid, p_business_id uuid, p_name text, p_code text DEFAULT NULL,
  p_address text DEFAULT NULL, p_phone text DEFAULT NULL, p_operational_status text DEFAULT 'active',
  p_capacity_unit text DEFAULT NULL, p_capacity_count integer DEFAULT NULL, p_branch_id uuid DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_auth uuid := public.get_auth_account_id();
  v_br uuid := COALESCE(p_branch_id, gen_random_uuid());
  v_has_main boolean;
  v_cat text;
  v_br_ent jsonb;
BEGIN
  IF v_auth IS NULL OR v_auth <> p_account_id OR NOT public.is_tenant_admin() OR NOT public.can_access_business(p_business_id) THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || p_account_id::text));

  SELECT category INTO v_cat FROM public.businesses WHERE id = p_business_id AND account_id = p_account_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'BUSINESS_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;

  IF NOT EXISTS (SELECT 1 FROM public.branches WHERE id = v_br AND account_id = p_account_id) THEN
    v_br_ent := public.check_account_license_entitlement(p_account_id, 'branches', NULL, v_cat);
    IF NOT COALESCE((v_br_ent->>'allowed')::boolean, false) THEN
      RAISE EXCEPTION '%', v_br_ent->>'reason' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.branches WHERE business_id = p_business_id AND is_main_branch = true AND deleted_at IS NULL) INTO v_has_main;
  INSERT INTO public.branches (id, account_id, business_id, name, code, address, phone, is_main_branch, is_active, operational_status, capacity_unit, capacity_count, created_at, updated_at)
  VALUES (v_br, p_account_id, p_business_id, trim(p_name), p_code, p_address, p_phone, NOT v_has_main, true, COALESCE(p_operational_status, 'active'), p_capacity_unit, p_capacity_count, now(), now())
  ON CONFLICT (id) DO NOTHING;

  RETURN jsonb_build_object('branch_id', v_br, 'success', true);
END; $$;

CREATE OR REPLACE FUNCTION public.restore_tenant_entity(p_account_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_auth uuid := public.get_auth_account_id();
  v_eff jsonb;
  v_used_biz int;
  v_lim_biz int;
  v_used_br int;
  v_lim_br int;
  v_child_br_count int := 0;
BEGIN
  IF v_auth IS NULL OR v_auth <> p_account_id OR NOT public.is_tenant_owner() THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || p_account_id::text));

  v_eff := public.get_effective_subscription(p_account_id, NULL);
  IF NOT COALESCE((v_eff->>'write_allowed')::boolean, false) THEN
    RAISE EXCEPTION 'SUBSCRIPTION_INACTIVE' USING ERRCODE = 'P0001';
  END IF;

  v_used_biz := COALESCE(((v_eff->'usage')->>'businesses')::int, 0);
  v_lim_biz := COALESCE(((v_eff->'limits')->>'businesses')::int, 1);
  v_used_br := COALESCE(((v_eff->'usage')->>'branches')::int, 0);
  v_lim_br := COALESCE(((v_eff->'limits')->>'branches')::int, 1);

  IF p_entity_type = 'business' THEN
    IF v_lim_biz >= 0 AND v_used_biz >= v_lim_biz THEN
      RAISE EXCEPTION 'BUSINESSES_LIMIT_REACHED' USING ERRCODE = 'P0001';
    END IF;
    -- Count all archived child branches that will be reactivated with this business!
    SELECT count(*)::int INTO v_child_br_count
    FROM public.branches
    WHERE business_id = p_entity_id AND account_id = p_account_id
      AND (deleted_at IS NOT NULL OR COALESCE(is_active, true) = false OR archived_at IS NOT NULL OR COALESCE(lower(operational_status), 'active') = 'archived');
    IF v_lim_br >= 0 AND (v_used_br + v_child_br_count) > v_lim_br THEN
      RAISE EXCEPTION 'BRANCHES_LIMIT_REACHED' USING ERRCODE = 'P0001';
    END IF;

    UPDATE public.businesses SET deleted_at = NULL, is_active = true, archived_at = NULL, updated_at = now()
    WHERE id = p_entity_id AND account_id = p_account_id;
    UPDATE public.branches SET deleted_at = NULL, is_active = true, archived_at = NULL, operational_status = 'active', updated_at = now()
    WHERE business_id = p_entity_id AND account_id = p_account_id;
  ELSIF p_entity_type = 'branch' THEN
    IF v_lim_br >= 0 AND v_used_br >= v_lim_br THEN
      RAISE EXCEPTION 'BRANCHES_LIMIT_REACHED' USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.branches SET deleted_at = NULL, is_active = true, archived_at = NULL, operational_status = 'active', updated_at = now()
    WHERE id = p_entity_id AND account_id = p_account_id;
  ELSE
    RAISE EXCEPTION 'INVALID_ENTITY_TYPE' USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object('entity_type', p_entity_type, 'entity_id', p_entity_id, 'restored', true);
END; $$;

-- Universal BEFORE INSERT OR UPDATE trigger guarding direct REST API quota/reactivation bypasses
CREATE OR REPLACE FUNCTION public.fn_enforce_license_quota_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_resource text := TG_ARGV[0];
  v_activating boolean := false;
  v_ent jsonb;
  v_cat text := NULL;
BEGIN
  IF current_setting('app.bypass_license_trigger', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF NEW.account_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_activating := (NEW.deleted_at IS NULL);
  ELSIF TG_OP = 'UPDATE' THEN
    IF v_resource = 'businesses' THEN
      v_activating := (OLD.deleted_at IS NOT NULL OR COALESCE(OLD.is_active, true) = false OR OLD.archived_at IS NOT NULL)
                      AND (NEW.deleted_at IS NULL AND COALESCE(NEW.is_active, true) = true AND NEW.archived_at IS NULL);
    ELSIF v_resource = 'branches' THEN
      v_activating := (OLD.deleted_at IS NOT NULL OR COALESCE(OLD.is_active, true) = false OR OLD.archived_at IS NOT NULL OR COALESCE(lower(OLD.operational_status), 'active') = 'archived')
                      AND (NEW.deleted_at IS NULL AND COALESCE(NEW.is_active, true) = true AND NEW.archived_at IS NULL AND COALESCE(lower(NEW.operational_status), 'active') <> 'archived');
    ELSIF v_resource = 'staff' THEN
      v_activating := (OLD.deleted_at IS NOT NULL OR COALESCE(OLD.is_active, true) = false OR COALESCE(lower(OLD.status), 'active') IN ('frozen', 'terminated'))
                      AND (NEW.deleted_at IS NULL AND COALESCE(NEW.is_active, true) = true AND COALESCE(lower(NEW.status), 'active') NOT IN ('frozen', 'terminated'));
    ELSIF v_resource = 'devices' THEN
      v_activating := (OLD.deleted_at IS NOT NULL OR COALESCE(OLD.is_active, true) = false OR OLD.revoked_at IS NOT NULL)
                      AND (NEW.deleted_at IS NULL AND COALESCE(NEW.is_active, true) = true AND NEW.revoked_at IS NULL);
    ELSIF v_resource = 'websites' THEN
      v_activating := (OLD.deleted_at IS NOT NULL OR COALESCE(lower(OLD.status), 'draft') IN ('archived', 'disabled', 'suspended'))
                      AND (NEW.deleted_at IS NULL AND COALESCE(lower(NEW.status), 'draft') NOT IN ('archived', 'disabled', 'suspended'));
    END IF;
  END IF;

  IF NOT v_activating THEN
    RETURN NEW;
  END IF;

  -- Skip quota check for the very first owner record during onboarding
  IF v_resource = 'staff' AND lower(COALESCE(NEW.role, '')) = 'owner' AND NOT EXISTS (
    SELECT 1 FROM public.staff s WHERE s.account_id = NEW.account_id AND s.deleted_at IS NULL
  ) THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || NEW.account_id::text));

  IF v_resource = 'businesses' THEN
    v_cat := NEW.category;
  END IF;

  v_ent := public.check_account_license_entitlement(NEW.account_id, v_resource, NULL, v_cat);
  -- Allow initial onboarding before subscription row exists
  IF (v_ent->>'reason') = 'NO_SUBSCRIPTION' THEN
    RETURN NEW;
  END IF;
  IF NOT COALESCE((v_ent->>'allowed')::boolean, false) THEN
    RAISE EXCEPTION '%', v_ent->>'reason' USING ERRCODE = 'P0001';
  END IF;

  IF v_resource = 'websites' THEN
    -- Also check branch_website feature gate
    IF NOT COALESCE(((public.check_account_license_entitlement(NEW.account_id, 'branch_website', NULL, NULL))->>'allowed')::boolean, false) THEN
      RAISE EXCEPTION 'PLAN_FEATURE_LOCKED' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_quota_businesses ON public.businesses;
CREATE TRIGGER trg_quota_businesses BEFORE INSERT OR UPDATE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_license_quota_trigger('businesses');

DROP TRIGGER IF EXISTS trg_quota_branches ON public.branches;
CREATE TRIGGER trg_quota_branches BEFORE INSERT OR UPDATE ON public.branches
  FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_license_quota_trigger('branches');

DROP TRIGGER IF EXISTS trg_quota_staff ON public.staff;
CREATE TRIGGER trg_quota_staff BEFORE INSERT OR UPDATE ON public.staff
  FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_license_quota_trigger('staff');

DROP TRIGGER IF EXISTS trg_quota_devices ON public.devices;
CREATE TRIGGER trg_quota_devices BEFORE INSERT OR UPDATE ON public.devices
  FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_license_quota_trigger('devices');

DROP TRIGGER IF EXISTS trg_quota_sites ON public.sites;
CREATE TRIGGER trg_quota_sites BEFORE INSERT OR UPDATE ON public.sites
  FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_license_quota_trigger('websites');

-- ----------------------------------------------------------------------------
-- 12. STRICT RLS LOCKDOWN (Revoke tenant self-upgrades & voucher access)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS account_subscriptions_tenant_isolation ON public.account_subscriptions;
DROP POLICY IF EXISTS account_subscriptions_select ON public.account_subscriptions;
CREATE POLICY account_subscriptions_select ON public.account_subscriptions
  FOR SELECT TO authenticated
  USING (account_id = public.get_auth_account_id() OR public.is_platform_admin());

DROP POLICY IF EXISTS account_entitlement_overrides_tenant_isolation ON public.account_entitlement_overrides;
DROP POLICY IF EXISTS account_entitlement_overrides_select ON public.account_entitlement_overrides;
CREATE POLICY account_entitlement_overrides_select ON public.account_entitlement_overrides
  FOR SELECT TO authenticated
  USING (account_id = public.get_auth_account_id() OR public.is_platform_admin());

DROP POLICY IF EXISTS license_vouchers_tenant_isolation ON public.license_vouchers;
DROP POLICY IF EXISTS license_vouchers_admin_only ON public.license_vouchers;
CREATE POLICY license_vouchers_admin_only ON public.license_vouchers
  FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS subscription_events_tenant_isolation ON public.subscription_events;
DROP POLICY IF EXISTS subscription_events_owner_select ON public.subscription_events;
CREATE POLICY subscription_events_owner_select ON public.subscription_events
  FOR SELECT TO authenticated
  USING ((account_id = public.get_auth_account_id() AND public.is_tenant_owner()) OR public.is_platform_admin());

DROP POLICY IF EXISTS staff_invites_tenant_isolation ON public.staff_invites;
DROP POLICY IF EXISTS staff_invites_admin_select ON public.staff_invites;
CREATE POLICY staff_invites_admin_select ON public.staff_invites
  FOR SELECT TO authenticated
  USING ((account_id = public.get_auth_account_id() AND public.is_tenant_admin()) OR public.is_platform_admin());

-- Explicit grants
GRANT SELECT ON public.subscription_plans TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_auth_context() TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_staff_invite(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_effective_subscription(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_account_license_entitlement(uuid, text, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_license_voucher(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.onboard_owner_account(uuid, text, text, text, text, text, text, text, jsonb, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_device(uuid, uuid, text, text) TO authenticated;
