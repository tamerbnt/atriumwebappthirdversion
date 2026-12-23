-- Rollback for 202612230001_owner_only_tenant_mutations_and_branch_rls.sql

DROP POLICY IF EXISTS businesses_select_policy ON public.businesses;
DROP POLICY IF EXISTS businesses_insert_owner_only ON public.businesses;
DROP POLICY IF EXISTS businesses_update_owner_only ON public.businesses;
DROP POLICY IF EXISTS businesses_delete_owner_only ON public.businesses;
DROP POLICY IF EXISTS businesses_tenant_isolation ON public.businesses;

CREATE POLICY businesses_tenant_isolation ON public.businesses
  FOR ALL TO authenticated
  USING (account_id = public.get_auth_account_id())
  WITH CHECK (account_id = public.get_auth_account_id());

DROP POLICY IF EXISTS branches_select_policy ON public.branches;
DROP POLICY IF EXISTS branches_insert_owner_only ON public.branches;
DROP POLICY IF EXISTS branches_update_owner_only ON public.branches;
DROP POLICY IF EXISTS branches_delete_owner_only ON public.branches;
DROP POLICY IF EXISTS branches_tenant_isolation ON public.branches;

CREATE POLICY branches_tenant_isolation ON public.branches
  FOR ALL TO authenticated
  USING (account_id = public.get_auth_account_id())
  WITH CHECK (account_id = public.get_auth_account_id());

CREATE OR REPLACE FUNCTION public.can_access_business(p_business_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  SELECT p_business_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = p_business_id AND b.account_id = public.get_auth_account_id() AND b.deleted_at IS NULL
  );
$$;
GRANT EXECUTE ON FUNCTION public.can_access_business(uuid) TO authenticated;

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
