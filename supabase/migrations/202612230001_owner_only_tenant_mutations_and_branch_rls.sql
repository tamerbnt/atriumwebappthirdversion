-- Forward-only migration: Enforce literal owner-only mutations on businesses/branches
-- and scope non-owner SELECT visibility on businesses/branches to authorized spaces.

BEGIN;

-- 1. Tighten public.create_branch_atomic so ONLY the literal organization owner can create branches.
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
  IF v_auth IS NULL OR v_auth <> p_account_id OR NOT public.is_tenant_owner() THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || p_account_id::text));

  SELECT category INTO v_cat
  FROM public.businesses
  WHERE id = p_business_id AND account_id = p_account_id AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'BUSINESS_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (SELECT 1 FROM public.branches WHERE id = v_br AND account_id <> p_account_id) THEN
    RAISE EXCEPTION 'BRANCH_ID_CONFLICT' USING ERRCODE = '23505';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.branches WHERE id = v_br AND account_id = p_account_id) THEN
    v_br_ent := public.check_account_license_entitlement(p_account_id, 'branches', NULL, v_cat);
    IF NOT COALESCE((v_br_ent->>'allowed')::boolean, false) THEN
      RAISE EXCEPTION '%', v_br_ent->>'reason' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.branches
    WHERE business_id = p_business_id AND is_main_branch = true AND deleted_at IS NULL
  ) INTO v_has_main;

  INSERT INTO public.branches (
    id, account_id, business_id, name, code, address, phone,
    is_main_branch, is_active, operational_status, capacity_unit, capacity_count,
    created_at, updated_at
  )
  VALUES (
    v_br, p_account_id, p_business_id, trim(p_name), p_code, p_address, p_phone,
    NOT v_has_main, true, COALESCE(p_operational_status, 'active'), p_capacity_unit, p_capacity_count,
    now(), now()
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN jsonb_build_object('branch_id', v_br, 'success', true);
END; $$;
REVOKE ALL ON FUNCTION public.create_branch_atomic(uuid, uuid, text, text, text, text, text, text, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_branch_atomic(uuid, uuid, text, text, text, text, text, text, integer, uuid) TO authenticated;

-- 2. Tighten public.can_access_business(uuid):
--    - Owners can access all non-deleted businesses belonging to their account.
--    - Non-owner staff can ONLY access businesses containing at least one branch
--      authorized by public.can_access_branch(br.id) (includes multi-branch email assignments).
CREATE OR REPLACE FUNCTION public.can_access_business(p_business_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT p_business_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.account_id = (SELECT public.get_auth_account_id())
      AND b.deleted_at IS NULL
      AND (
        (SELECT public.is_tenant_owner())
        OR EXISTS (
          SELECT 1
          FROM public.branches br
          WHERE br.business_id = b.id
            AND br.account_id = b.account_id
            AND br.deleted_at IS NULL
            AND br.is_active = true
            AND public.can_access_branch(br.id)
        )
      )
  );
$$;
REVOKE ALL ON FUNCTION public.can_access_business(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_business(uuid) TO authenticated;

-- 3. Replace blanket FOR ALL tenant policies on public.businesses and public.branches
--    with per-command policies:
--    - SELECT: owners see all rows in their account (including archived for restore);
--              non-owner staff only see businesses/branches they are assigned to.
--    - INSERT / UPDATE / DELETE: strictly literal organization owner only.

DROP POLICY IF EXISTS businesses_tenant_isolation ON public.businesses;
DROP POLICY IF EXISTS businesses_select_policy ON public.businesses;
DROP POLICY IF EXISTS businesses_insert_owner_only ON public.businesses;
DROP POLICY IF EXISTS businesses_update_owner_only ON public.businesses;
DROP POLICY IF EXISTS businesses_delete_owner_only ON public.businesses;

CREATE POLICY businesses_select_policy ON public.businesses
  FOR SELECT TO authenticated
  USING (
    account_id = (SELECT public.get_auth_account_id())
    AND (
      (SELECT public.is_tenant_owner())
      OR public.can_access_business(id)
    )
  );

CREATE POLICY businesses_insert_owner_only ON public.businesses
  FOR INSERT TO authenticated
  WITH CHECK (
    account_id = (SELECT public.get_auth_account_id())
    AND (SELECT public.is_tenant_owner())
  );

CREATE POLICY businesses_update_owner_only ON public.businesses
  FOR UPDATE TO authenticated
  USING (
    account_id = (SELECT public.get_auth_account_id())
    AND (SELECT public.is_tenant_owner())
  )
  WITH CHECK (
    account_id = (SELECT public.get_auth_account_id())
    AND (SELECT public.is_tenant_owner())
  );

CREATE POLICY businesses_delete_owner_only ON public.businesses
  FOR DELETE TO authenticated
  USING (
    account_id = (SELECT public.get_auth_account_id())
    AND (SELECT public.is_tenant_owner())
  );

DROP POLICY IF EXISTS branches_tenant_isolation ON public.branches;
DROP POLICY IF EXISTS branches_select_policy ON public.branches;
DROP POLICY IF EXISTS branches_insert_owner_only ON public.branches;
DROP POLICY IF EXISTS branches_update_owner_only ON public.branches;
DROP POLICY IF EXISTS branches_delete_owner_only ON public.branches;

CREATE POLICY branches_select_policy ON public.branches
  FOR SELECT TO authenticated
  USING (
    account_id = (SELECT public.get_auth_account_id())
    AND (
      (SELECT public.is_tenant_owner())
      OR public.can_access_branch(id)
    )
  );

CREATE POLICY branches_insert_owner_only ON public.branches
  FOR INSERT TO authenticated
  WITH CHECK (
    account_id = (SELECT public.get_auth_account_id())
    AND (SELECT public.is_tenant_owner())
  );

CREATE POLICY branches_update_owner_only ON public.branches
  FOR UPDATE TO authenticated
  USING (
    account_id = (SELECT public.get_auth_account_id())
    AND (SELECT public.is_tenant_owner())
  )
  WITH CHECK (
    account_id = (SELECT public.get_auth_account_id())
    AND (SELECT public.is_tenant_owner())
  );

CREATE POLICY branches_delete_owner_only ON public.branches
  FOR DELETE TO authenticated
  USING (
    account_id = (SELECT public.get_auth_account_id())
    AND (SELECT public.is_tenant_owner())
  );

COMMIT;
