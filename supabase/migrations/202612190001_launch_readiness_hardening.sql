-- ============================================================================
-- Atrium ERP & CRM — Launch-Readiness Hardening Migration (Idempotent)
-- 1. Explicit size & MIME limits on storage.buckets ('site-assets')
-- 2. Targeted composite partial tenant/sort indexes for core tables
-- 3. RLS InitPlan (SELECT ...) wrappers on remaining unwrapped policies
-- 4. Atomic public reward voucher redeem/release RPCs (FOR UPDATE row lock)
-- ============================================================================

-- 1. Explicit bucket constraints for site-assets (matching client storageService.ts)
DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    UPDATE storage.buckets
    SET
      file_size_limit = 10485760, -- 10 MiB
      allowed_mime_types = ARRAY[
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/avif',
        'image/svg+xml'
      ]
    WHERE id = 'site-assets';
  END IF;
END $$;

-- 2. Targeted composite partial tenant/sort indexes
CREATE INDEX IF NOT EXISTS idx_businesses_account_updated_active
  ON public.businesses (account_id, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_branches_tenant_updated_active
  ON public.branches (account_id, business_id, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_staff_tenant_updated_active
  ON public.staff (account_id, business_id, branch_id, updated_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_reward_vouchers_biz_code_active
  ON public.reward_vouchers (business_id, UPPER(code_display))
  WHERE deleted_at IS NULL AND code_display IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_site_submissions_site_created_active
  ON public.site_submissions (site_id, created_at DESC)
  WHERE deleted_at IS NULL;

DO $$
BEGIN
  IF to_regclass('public.appointments') IS NOT NULL THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_appointments_tenant_updated_active ON public.appointments (account_id, business_id, branch_id, updated_at DESC) WHERE deleted_at IS NULL';
  END IF;
END $$;

-- 3. Wrap remaining unwrapped RLS auth helper calls in (SELECT ...) InitPlan form
DO $$
BEGIN
  IF to_regclass('public.appointments') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "appointments_tenant_isolation" ON public.appointments';
    EXECUTE 'CREATE POLICY "appointments_tenant_isolation" ON public.appointments FOR ALL TO authenticated USING (account_id = (SELECT public.get_auth_account_id())) WITH CHECK (account_id = (SELECT public.get_auth_account_id()))';
  END IF;

  IF to_regclass('public.platform_admins') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS platform_admins_self_read ON public.platform_admins';
    EXECUTE 'CREATE POLICY platform_admins_self_read ON public.platform_admins FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()) OR public.is_platform_admin())';
  END IF;

  IF to_regclass('public.voucher_redemption_attempts') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS voucher_attempts_tenant_select ON public.voucher_redemption_attempts';
    EXECUTE 'CREATE POLICY voucher_attempts_tenant_select ON public.voucher_redemption_attempts FOR SELECT TO authenticated USING (account_id = (SELECT public.get_auth_account_id()) OR public.is_platform_admin())';
  END IF;

  IF to_regclass('public.reward_ledger_entries') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS reward_ledger_tenant_select ON public.reward_ledger_entries';
    EXECUTE 'CREATE POLICY reward_ledger_tenant_select ON public.reward_ledger_entries FOR SELECT TO authenticated USING (account_id = (SELECT public.get_auth_account_id()))';
  END IF;

  IF to_regclass('public.accounts') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS accounts_owner_update ON public.accounts';
    EXECUTE 'CREATE POLICY accounts_owner_update ON public.accounts FOR UPDATE TO authenticated USING (id = (SELECT auth.uid()) OR public.is_platform_admin()) WITH CHECK (id = (SELECT auth.uid()) OR public.is_platform_admin())';
  END IF;

  IF to_regclass('public.account_subscriptions') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS account_subscriptions_select ON public.account_subscriptions';
    EXECUTE 'CREATE POLICY account_subscriptions_select ON public.account_subscriptions FOR SELECT TO authenticated USING (account_id = (SELECT public.get_auth_account_id()) OR public.is_platform_admin())';
  END IF;

  IF to_regclass('public.account_entitlement_overrides') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS account_entitlement_overrides_select ON public.account_entitlement_overrides';
    EXECUTE 'CREATE POLICY account_entitlement_overrides_select ON public.account_entitlement_overrides FOR SELECT TO authenticated USING (account_id = (SELECT public.get_auth_account_id()) OR public.is_platform_admin())';
  END IF;

  IF to_regclass('public.subscription_events') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS subscription_events_owner_select ON public.subscription_events';
    EXECUTE 'CREATE POLICY subscription_events_owner_select ON public.subscription_events FOR SELECT TO authenticated USING ((account_id = (SELECT public.get_auth_account_id()) AND public.is_tenant_owner()) OR public.is_platform_admin())';
  END IF;

  IF to_regclass('public.staff_invites') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS staff_invites_admin_select ON public.staff_invites';
    EXECUTE 'CREATE POLICY staff_invites_admin_select ON public.staff_invites FOR SELECT TO authenticated USING ((account_id = (SELECT public.get_auth_account_id()) AND public.is_tenant_admin()) OR public.is_platform_admin())';
  END IF;

  IF to_regclass('public.user_preferences') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS user_preferences_self_select ON public.user_preferences';
    EXECUTE 'CREATE POLICY user_preferences_self_select ON public.user_preferences FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()) OR public.is_platform_admin())';
    EXECUTE 'DROP POLICY IF EXISTS user_preferences_self_update ON public.user_preferences';
    EXECUTE 'CREATE POLICY user_preferences_self_update ON public.user_preferences FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()))';
  END IF;

  IF to_regclass('public.onboarding_responses') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS onboarding_responses_update ON public.onboarding_responses';
    EXECUTE 'CREATE POLICY onboarding_responses_update ON public.onboarding_responses FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()) AND (account_id IS NULL OR account_id = (SELECT public.get_auth_account_id()) OR account_id = (SELECT auth.uid())))';
  END IF;
END $$;

-- 4. Atomic public reward voucher redemption & compensating release (service_role only)
CREATE OR REPLACE FUNCTION public.redeem_public_reward_voucher(
  p_business_id uuid,
  p_code text,
  p_subtotal_centimes bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_code text := UPPER(BTRIM(COALESCE(p_code, '')));
  v_safe_sub bigint := GREATEST(0, COALESCE(p_subtotal_centimes, 0));
  v_row public.reward_vouchers%ROWTYPE;
  v_next_used integer;
  v_discount bigint := 0;
BEGIN
  IF p_business_id IS NULL OR v_clean_code = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'VOUCHER_CODE_REQUIRED');
  END IF;

  SELECT *
  INTO v_row
  FROM public.reward_vouchers
  WHERE business_id = p_business_id
    AND UPPER(code_display) = v_clean_code
    AND deleted_at IS NULL
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'VOUCHER_NOT_FOUND');
  END IF;

  IF COALESCE(v_row.status, 'active') <> 'active' OR COALESCE(v_row.used_count, 0) >= COALESCE(v_row.max_uses, 1) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'VOUCHER_ALREADY_USED');
  END IF;

  IF v_row.expires_at IS NOT NULL AND v_row.expires_at < now() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'VOUCHER_EXPIRED');
  END IF;

  IF v_row.reward_kind IN ('credit_centimes', 'discount_fixed_centimes') THEN
    v_discount := LEAST(v_safe_sub, GREATEST(0, ROUND(COALESCE(v_row.reward_value, 0))::bigint));
  ELSIF v_row.reward_kind = 'discount_percent' THEN
    v_discount := LEAST(v_safe_sub, ROUND(v_safe_sub * LEAST(100, GREATEST(0, COALESCE(v_row.reward_value, 0))) / 100.0)::bigint);
  END IF;

  v_next_used := COALESCE(v_row.used_count, 0) + 1;
  UPDATE public.reward_vouchers
  SET
    used_count = v_next_used,
    status = CASE WHEN v_next_used >= COALESCE(max_uses, 1) THEN 'reserved' ELSE 'active' END,
    updated_at = now()
  WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'ok', true,
    'voucherId', v_row.id,
    'codeDisplay', v_row.code_display,
    'rewardKind', v_row.reward_kind,
    'rewardValue', COALESCE(v_row.reward_value, 0),
    'discountCentimes', v_discount
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.release_public_reward_voucher(
  p_voucher_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_voucher_id IS NULL THEN
    RETURN false;
  END IF;

  UPDATE public.reward_vouchers
  SET
    used_count = GREATEST(0, COALESCE(used_count, 0) - 1),
    status = CASE
      WHEN status = 'reserved' AND GREATEST(0, COALESCE(used_count, 0) - 1) < COALESCE(max_uses, 1) THEN 'active'
      ELSE status
    END,
    updated_at = now()
  WHERE id = p_voucher_id
    AND deleted_at IS NULL;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_public_reward_voucher(uuid, text, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_public_reward_voucher(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_public_reward_voucher(uuid, text, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_public_reward_voucher(uuid) TO service_role;
