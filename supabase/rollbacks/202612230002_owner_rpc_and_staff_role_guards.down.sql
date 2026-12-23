-- Rollback for 202612230002_owner_rpc_and_staff_role_guards.sql

BEGIN;

DROP TRIGGER IF EXISTS trg_guard_staff_owner_role ON public.staff;
DROP FUNCTION IF EXISTS public.fn_guard_staff_owner_role();

DROP POLICY IF EXISTS staff_select_policy ON public.staff;
DROP POLICY IF EXISTS staff_insert_admin_only ON public.staff;
DROP POLICY IF EXISTS staff_update_admin_only ON public.staff;
DROP POLICY IF EXISTS staff_delete_admin_only ON public.staff;
DROP POLICY IF EXISTS staff_tenant_isolation ON public.staff;

CREATE POLICY staff_tenant_isolation ON public.staff
  FOR ALL TO authenticated
  USING (account_id = public.get_auth_account_id())
  WITH CHECK (account_id = public.get_auth_account_id());

CREATE OR REPLACE FUNCTION public.is_tenant_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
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

CREATE OR REPLACE FUNCTION public.update_business_details(
  p_account_id uuid, p_business_id uuid, p_name text, p_display_name text DEFAULT NULL,
  p_address text DEFAULT NULL, p_phone text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF COALESCE(public.get_auth_account_id(), auth.uid()) <> p_account_id OR NOT public.can_access_business(p_business_id) THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501'; END IF;
  UPDATE public.businesses SET name = COALESCE(NULLIF(trim(p_name), ''), name),
    display_name = COALESCE(p_display_name, display_name), address = COALESCE(p_address, address),
    phone = COALESCE(p_phone, phone), updated_at = now()
  WHERE id = p_business_id AND account_id = p_account_id;
  RETURN jsonb_build_object('business_id', p_business_id, 'success', true);
END; $$;

CREATE OR REPLACE FUNCTION public.update_branch_details(
  p_account_id uuid, p_branch_id uuid, p_name text, p_code text DEFAULT NULL,
  p_address text DEFAULT NULL, p_phone text DEFAULT NULL, p_operational_status text DEFAULT NULL,
  p_capacity_unit text DEFAULT NULL, p_capacity_count integer DEFAULT NULL, p_set_main boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_biz uuid;
BEGIN
  IF COALESCE(public.get_auth_account_id(), auth.uid()) <> p_account_id THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501'; END IF;
  SELECT business_id INTO v_biz FROM public.branches WHERE id = p_branch_id AND account_id = p_account_id FOR UPDATE;
  IF v_biz IS NULL THEN RAISE EXCEPTION 'BRANCH_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF COALESCE(p_set_main, false) THEN
    UPDATE public.branches SET is_main_branch = false, updated_at = now() WHERE business_id = v_biz AND id <> p_branch_id;
  END IF;
  UPDATE public.branches SET name = COALESCE(NULLIF(trim(p_name), ''), name),
    code = COALESCE(p_code, code), address = COALESCE(p_address, address), phone = COALESCE(p_phone, phone),
    operational_status = COALESCE(p_operational_status, operational_status),
    capacity_unit = COALESCE(p_capacity_unit, capacity_unit), capacity_count = COALESCE(p_capacity_count, capacity_count),
    is_main_branch = CASE WHEN COALESCE(p_set_main, false) THEN true ELSE is_main_branch END, updated_at = now()
  WHERE id = p_branch_id;
  RETURN jsonb_build_object('branch_id', p_branch_id, 'success', true);
END; $$;

CREATE OR REPLACE FUNCTION public.inspect_tenant_deletion_impact(p_account_id uuid, p_entity_type text, p_entity_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_branches integer := 0; v_staff integer := 0;
BEGIN
  IF COALESCE(public.get_auth_account_id(), auth.uid()) <> p_account_id THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501'; END IF;
  IF p_entity_type = 'business' THEN
    SELECT count(*) INTO v_branches FROM public.branches WHERE business_id = p_entity_id AND deleted_at IS NULL;
    SELECT count(*) INTO v_staff FROM public.staff s JOIN public.branches b ON b.id = s.branch_id WHERE b.business_id = p_entity_id AND s.deleted_at IS NULL;
  ELSIF p_entity_type = 'branch' THEN
    SELECT count(*) INTO v_staff FROM public.staff WHERE branch_id = p_entity_id AND deleted_at IS NULL;
  END IF;
  RETURN jsonb_build_object('entity_type', p_entity_type, 'entity_id', p_entity_id, 'branches', v_branches, 'staff', v_staff, 'can_hard_delete', (v_branches = 0 AND v_staff = 0));
END; $$;

CREATE OR REPLACE FUNCTION public.archive_or_delete_tenant_entity(p_account_id uuid, p_entity_type text, p_entity_id uuid, p_mode text DEFAULT 'archive')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF COALESCE(public.get_auth_account_id(), auth.uid()) <> p_account_id OR NOT public.is_tenant_admin() THEN RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501'; END IF;
  IF p_entity_type = 'business' THEN
    UPDATE public.businesses SET deleted_at = now(), updated_at = now() WHERE id = p_entity_id AND account_id = p_account_id;
    UPDATE public.branches SET deleted_at = now(), updated_at = now() WHERE business_id = p_entity_id AND account_id = p_account_id;
  ELSIF p_entity_type = 'branch' THEN
    UPDATE public.branches SET deleted_at = now(), updated_at = now() WHERE id = p_entity_id AND account_id = p_account_id;
  ELSE RAISE EXCEPTION 'INVALID_ENTITY_TYPE' USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('entity_type', p_entity_type, 'entity_id', p_entity_id, 'mode', COALESCE(p_mode, 'archive'), 'success', true);
END; $$;

COMMIT;
