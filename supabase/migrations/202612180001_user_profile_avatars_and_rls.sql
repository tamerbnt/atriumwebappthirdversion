-- User Profile, Curated Vector Avatars, Accounts RLS Fix, and Scoped Self-Profile RPC
-- Migration: 202612180001_user_profile_avatars_and_rls.sql

-- 1. Dedicated avatar_id columns (never overload avatar_url used by public site SSR)
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS avatar_id text;

ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS avatar_id text;

-- 2. Explicit RLS policies on public.accounts (baseline catch-all sweep defaulted it to is_platform_admin())
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS accounts_tenant_isolation ON public.accounts;
DROP POLICY IF EXISTS accounts_self_or_tenant_select ON public.accounts;
DROP POLICY IF EXISTS accounts_owner_insert ON public.accounts;
DROP POLICY IF EXISTS accounts_owner_update ON public.accounts;

CREATE POLICY accounts_self_or_tenant_select
  ON public.accounts
  FOR SELECT
  TO authenticated
  USING (
    id = public.get_auth_account_id()
    OR id = auth.uid()
    OR public.is_platform_admin()
  );

CREATE POLICY accounts_owner_insert
  ON public.accounts
  FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid());

CREATE POLICY accounts_owner_update
  ON public.accounts
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid() OR public.is_platform_admin())
  WITH CHECK (id = auth.uid() OR public.is_platform_admin());

-- 3. Update get_staff_for_sync to expose avatar_id and version
CREATE OR REPLACE FUNCTION public.get_staff_for_sync(
  p_account_id uuid,
  p_facility_id uuid DEFAULT NULL::uuid,
  p_updated_after timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_result jsonb;
  v_auth_acc uuid := COALESCE(public.get_auth_account_id(), auth.uid());
  v_is_admin boolean := public.is_tenant_admin();
  v_uid uuid := auth.uid();
BEGIN
  IF v_auth_acc IS NULL OR v_auth_acc <> p_account_id THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT jsonb_agg(jsonb_build_object(
    'id',                      s.id,
    'account_id',              s.account_id,
    'tenant_id',               s.account_id,
    'business_id',             s.business_id,
    'branch_id',               COALESCE(s.branch_id, sba.branch_id),
    'primary_facility_id',     COALESCE(
                                 s.branch_id,
                                 sba.branch_id,
                                 (SELECT b.id FROM public.branches b
                                  WHERE b.account_id = s.account_id AND b.is_main_branch = true LIMIT 1)
                               ),
    'full_name',               s.full_name,
    'email',                   s.email,
    'phone',                   s.phone,
    'avatar_id',               s.avatar_id,
    'role',                    s.role,
    'salary',                  CASE WHEN v_is_admin OR s.auth_user_id = v_uid THEN s.salary ELSE 0 END,
    'payment_day',             CASE WHEN v_is_admin OR s.auth_user_id = v_uid THEN s.payment_day ELSE 1 END,
    'ccp_number',              CASE WHEN v_is_admin OR s.auth_user_id = v_uid THEN s.ccp_number ELSE NULL END,
    'ccp_key',                 CASE WHEN v_is_admin OR s.auth_user_id = v_uid THEN s.ccp_key ELSE NULL END,
    'bank_rib',                CASE WHEN v_is_admin OR s.auth_user_id = v_uid THEN s.bank_rib ELSE NULL END,
    'payment_method',          s.payment_method,
    'card_id',                 s.card_id,
    'badge_token',             s.badge_token,
    'chair_or_studio',         s.chair_or_studio,
    'service_commission_rate', s.service_commission_rate,
    'retail_commission_rate',  s.retail_commission_rate,
    'status',                  s.status,
    'is_owner',                (s.role IN ('owner', 'agency_director')),
    'is_active',               s.is_active,
    'auth_user_id',            s.auth_user_id,
    'version',                 s.version,
    'created_at',              s.created_at,
    'updated_at',              s.updated_at
  ))
  INTO v_result
  FROM public.staff s
  LEFT JOIN public.staff_branch_assignments sba
    ON sba.staff_id = s.id AND sba.deleted_at IS NULL
  WHERE s.account_id = p_account_id
    AND s.deleted_at IS NULL
    AND s.is_active = true
    AND (p_updated_after IS NULL OR s.updated_at > p_updated_after)
    AND (p_facility_id IS NULL OR s.branch_id = p_facility_id OR sba.branch_id = p_facility_id OR (s.branch_id IS NULL AND sba.branch_id IS NULL));

  RETURN COALESCE(v_result, '[]'::jsonb);
END;
$function$;

-- 4. Scoped Self-Profile RPC (whitelist columns ONLY; never mutates role/salary/status/branch/is_active)
-- Authorization relies strictly on auth.uid(), public.get_auth_account_id(), s.auth_user_id = auth.uid(),
-- and public.is_tenant_admin() (shared owner terminal sessions switching active operator).
CREATE OR REPLACE FUNCTION public.update_my_profile(
  p_staff_id uuid DEFAULT NULL,
  p_full_name text DEFAULT NULL,
  p_email text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_avatar_id text DEFAULT NULL,
  p_update_account boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_auth_acc uuid := public.get_auth_account_id();
  v_is_admin boolean := public.is_tenant_admin();
  v_full_name text := btrim(COALESCE(p_full_name, ''));
  v_phone text := NULLIF(btrim(COALESCE(p_phone, '')), '');
  v_email text := NULLIF(lower(btrim(COALESCE(p_email, ''))), '');
  v_avatar_id text := NULLIF(btrim(COALESCE(p_avatar_id, '')), '');
  v_staff_row public.staff%ROWTYPE;
  v_updated_staff jsonb := NULL;
  v_updated_account jsonb := NULL;
BEGIN
  IF v_uid IS NULL OR v_auth_acc IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'UNAUTHORIZED');
  END IF;

  IF p_update_account AND v_uid <> v_auth_acc THEN
    RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN_ACCOUNT_UPDATE');
  END IF;

  IF char_length(v_full_name) < 2 OR char_length(v_full_name) > 80 THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_FULL_NAME');
  END IF;

  IF v_phone IS NOT NULL AND (char_length(v_phone) > 40 OR v_phone !~ '^[0-9+\-\s().]{6,40}$') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_PHONE');
  END IF;

  IF v_email IS NOT NULL AND (char_length(v_email) > 160 OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_EMAIL');
  END IF;

  IF v_avatar_id IS NOT NULL AND (char_length(v_avatar_id) > 64 OR v_avatar_id !~ '^preset:[a-z0-9_]+:[a-z0-9_]+$') THEN
    RETURN jsonb_build_object('success', false, 'error', 'INVALID_AVATAR_ID');
  END IF;

  -- Staff row self-update (whitelisted columns only)
  IF p_staff_id IS NOT NULL THEN
    SELECT *
    INTO v_staff_row
    FROM public.staff s
    WHERE s.id = p_staff_id
      AND s.account_id = v_auth_acc
      AND s.deleted_at IS NULL
    LIMIT 1;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('success', false, 'error', 'STAFF_NOT_FOUND');
    END IF;

    IF NOT (v_staff_row.auth_user_id = v_uid OR v_is_admin) THEN
      RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN_PROFILE_UPDATE');
    END IF;

    -- Auth-linked staff emails stay synced with auth.users; only non-auth contact emails update here
    UPDATE public.staff
    SET
      full_name = v_full_name,
      phone = v_phone,
      email = CASE
                WHEN v_staff_row.auth_user_id IS NULL THEN v_email
                ELSE v_staff_row.email
              END,
      avatar_id = v_avatar_id,
      updated_at = now()
    WHERE id = v_staff_row.id
      AND account_id = v_auth_acc
    RETURNING jsonb_build_object(
      'id', id,
      'account_id', account_id,
      'full_name', full_name,
      'email', email,
      'phone', phone,
      'avatar_id', avatar_id,
      'auth_user_id', auth_user_id,
      'version', version,
      'updated_at', updated_at
    )
    INTO v_updated_staff;
  END IF;

  -- Owner account update (strictly owner auth.uid() = v_auth_acc; email changes go through Supabase Auth)
  IF p_update_account THEN
    IF v_uid <> v_auth_acc THEN
      RETURN jsonb_build_object('success', false, 'error', 'FORBIDDEN_ACCOUNT_UPDATE');
    END IF;

    UPDATE public.accounts
    SET
      full_name = v_full_name,
      phone_number = v_phone,
      avatar_id = v_avatar_id,
      updated_at = now()
    WHERE id = v_auth_acc
    RETURNING jsonb_build_object(
      'id', id,
      'full_name', full_name,
      'email', email,
      'phone_number', phone_number,
      'avatar_id', avatar_id,
      'updated_at', updated_at
    )
    INTO v_updated_account;
  END IF;

  IF v_updated_staff IS NULL AND v_updated_account IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'NO_TARGET_UPDATED');
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'staff', v_updated_staff,
    'account', v_updated_account
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.update_my_profile(uuid, text, text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_my_profile(uuid, text, text, text, text, boolean) TO authenticated;
