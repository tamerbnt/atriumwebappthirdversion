-- Forward-only migration: Fix is_tenant_owner() precedence, block staff owner-role
-- self-promotion via RLS + trigger, and enforce owner-only guards on tenant RPCs.

BEGIN;

-- 1. Fix public.is_tenant_owner():
--    - Real account owner (accounts.id = auth.uid()) is ALWAYS recognized as owner,
--      even if they also hold an active non-owner staff row.
--    - Co-owners (active staff rows with role = 'owner') are protected against
--      self-promotion by the staff RLS policies + trigger below.
CREATE OR REPLACE FUNCTION public.is_tenant_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    EXISTS (
      SELECT 1
      FROM public.accounts a
      WHERE a.id = (SELECT auth.uid())
        AND a.is_active = true
        AND a.deleted_at IS NULL
    )
    OR EXISTS (
      SELECT 1
      FROM public.staff s
      WHERE s.auth_user_id = (SELECT auth.uid())
        AND s.is_active = true
        AND s.deleted_at IS NULL
        AND COALESCE(lower(s.status), 'active') NOT IN ('frozen', 'terminated')
        AND lower(s.role) = 'owner'
    );
$function$;
REVOKE ALL ON FUNCTION public.is_tenant_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_tenant_owner() TO authenticated;

-- 2. Trigger preventing non-owners from creating, promoting, modifying, or hijacking
--    owner staff rows or escalating role/account_id/auth_user_id via direct writes.
--    service_role / SQL migrations (auth.uid() IS NULL) remain unrestricted.
--    onboard_owner_account inserts public.accounts before public.staff, so the
--    literal account owner check passes during initial onboarding.
CREATE OR REPLACE FUNCTION public.fn_guard_staff_owner_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_is_literal_account_owner boolean;
  v_is_owner boolean;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.accounts a
    WHERE a.id = v_uid
      AND a.id = NEW.account_id
      AND a.is_active = true
      AND a.deleted_at IS NULL
  ) INTO v_is_literal_account_owner;

  v_is_owner := v_is_literal_account_owner OR public.is_tenant_owner();

  IF TG_OP = 'INSERT' THEN
    IF lower(COALESCE(NEW.role, '')) = 'owner' AND NOT v_is_literal_account_owner THEN
      RAISE EXCEPTION 'OWNER_ROLE_RESTRICTED' USING ERRCODE = '42501';
    END IF;
    IF NEW.auth_user_id IS NOT NULL AND NEW.auth_user_id <> v_uid AND NOT v_is_owner THEN
      RAISE EXCEPTION 'STAFF_AUTH_LINK_RESTRICTED' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE guards
  IF NEW.account_id IS DISTINCT FROM OLD.account_id THEN
    RAISE EXCEPTION 'STAFF_ACCOUNT_IMMUTABLE' USING ERRCODE = '42501';
  END IF;

  IF (lower(COALESCE(OLD.role, '')) = 'owner' OR lower(COALESCE(NEW.role, '')) = 'owner')
     AND NOT v_is_literal_account_owner THEN
    IF lower(COALESCE(NEW.role, '')) IS DISTINCT FROM lower(COALESCE(OLD.role, ''))
       OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
       OR NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
      RAISE EXCEPTION 'OWNER_ROLE_RESTRICTED' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NOT v_is_owner THEN
    IF lower(COALESCE(NEW.role, '')) IS DISTINCT FROM lower(COALESCE(OLD.role, ''))
       OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
       OR NEW.branch_id IS DISTINCT FROM OLD.branch_id THEN
      RAISE EXCEPTION 'STAFF_PRIVILEGE_ESCALATION_BLOCKED' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_staff_owner_role ON public.staff;
CREATE TRIGGER trg_guard_staff_owner_role
  BEFORE INSERT OR UPDATE ON public.staff
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_guard_staff_owner_role();

-- 3. Replace blanket FOR ALL policy on public.staff with per-command policies.
DROP POLICY IF EXISTS staff_tenant_isolation ON public.staff;
DROP POLICY IF EXISTS staff_select_policy ON public.staff;
DROP POLICY IF EXISTS staff_insert_admin_only ON public.staff;
DROP POLICY IF EXISTS staff_update_admin_only ON public.staff;
DROP POLICY IF EXISTS staff_delete_admin_only ON public.staff;

CREATE POLICY staff_select_policy ON public.staff
  FOR SELECT TO authenticated
  USING (
    account_id = (SELECT public.get_auth_account_id())
    AND (
      (SELECT public.is_tenant_admin())
      OR auth_user_id = (SELECT auth.uid())
      OR public.can_access_branch(branch_id)
    )
  );

CREATE POLICY staff_insert_admin_only ON public.staff
  FOR INSERT TO authenticated
  WITH CHECK (
    account_id = (SELECT public.get_auth_account_id())
    AND (SELECT public.is_tenant_admin())
    AND lower(COALESCE(role, '')) <> 'owner'
  );

CREATE POLICY staff_update_admin_only ON public.staff
  FOR UPDATE TO authenticated
  USING (
    account_id = (SELECT public.get_auth_account_id())
    AND (SELECT public.is_tenant_admin())
  )
  WITH CHECK (
    account_id = (SELECT public.get_auth_account_id())
    AND (SELECT public.is_tenant_admin())
  );

CREATE POLICY staff_delete_admin_only ON public.staff
  FOR DELETE TO authenticated
  USING (
    account_id = (SELECT public.get_auth_account_id())
    AND (SELECT public.is_tenant_owner())
  );

-- 4. Tighten privileged SECURITY DEFINER tenant mutation/inspection RPCs to owner-only.
CREATE OR REPLACE FUNCTION public.update_business_details(
  p_account_id uuid, p_business_id uuid, p_name text, p_display_name text DEFAULT NULL,
  p_address text DEFAULT NULL, p_phone text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_auth uuid := public.get_auth_account_id();
BEGIN
  IF v_auth IS NULL OR v_auth <> p_account_id OR NOT public.is_tenant_owner() THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  UPDATE public.businesses
  SET name = COALESCE(NULLIF(trim(p_name), ''), name),
      display_name = COALESCE(p_display_name, display_name),
      address = COALESCE(p_address, address),
      phone = COALESCE(p_phone, phone),
      updated_at = now()
  WHERE id = p_business_id AND account_id = p_account_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'BUSINESS_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('business_id', p_business_id, 'success', true);
END;
$$;
REVOKE ALL ON FUNCTION public.update_business_details(uuid, uuid, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_business_details(uuid, uuid, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_branch_details(
  p_account_id uuid, p_branch_id uuid, p_name text, p_code text DEFAULT NULL,
  p_address text DEFAULT NULL, p_phone text DEFAULT NULL, p_operational_status text DEFAULT NULL,
  p_capacity_unit text DEFAULT NULL, p_capacity_count integer DEFAULT NULL, p_set_main boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_auth uuid := public.get_auth_account_id();
  v_biz uuid;
BEGIN
  IF v_auth IS NULL OR v_auth <> p_account_id OR NOT public.is_tenant_owner() THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  SELECT business_id INTO v_biz
  FROM public.branches
  WHERE id = p_branch_id AND account_id = p_account_id
  FOR UPDATE;

  IF v_biz IS NULL THEN
    RAISE EXCEPTION 'BRANCH_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(p_set_main, false) THEN
    UPDATE public.branches
    SET is_main_branch = false, updated_at = now()
    WHERE business_id = v_biz AND account_id = p_account_id AND id <> p_branch_id;
  END IF;

  UPDATE public.branches
  SET name = COALESCE(NULLIF(trim(p_name), ''), name),
      code = COALESCE(p_code, code),
      address = COALESCE(p_address, address),
      phone = COALESCE(p_phone, phone),
      operational_status = COALESCE(p_operational_status, operational_status),
      capacity_unit = COALESCE(p_capacity_unit, capacity_unit),
      capacity_count = COALESCE(p_capacity_count, capacity_count),
      is_main_branch = CASE WHEN COALESCE(p_set_main, false) THEN true ELSE is_main_branch END,
      updated_at = now()
  WHERE id = p_branch_id AND account_id = p_account_id;

  RETURN jsonb_build_object('branch_id', p_branch_id, 'success', true);
END;
$$;
REVOKE ALL ON FUNCTION public.update_branch_details(uuid, uuid, text, text, text, text, text, text, integer, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_branch_details(uuid, uuid, text, text, text, text, text, text, integer, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.inspect_tenant_deletion_impact(
  p_account_id uuid, p_entity_type text, p_entity_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_auth uuid := public.get_auth_account_id();
  v_branches integer := 0;
  v_staff integer := 0;
BEGIN
  IF v_auth IS NULL OR v_auth <> p_account_id OR NOT public.is_tenant_owner() THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF p_entity_type = 'business' THEN
    SELECT count(*) INTO v_branches
    FROM public.branches
    WHERE business_id = p_entity_id AND account_id = p_account_id AND deleted_at IS NULL;

    SELECT count(*) INTO v_staff
    FROM public.staff s
    JOIN public.branches b ON b.id = s.branch_id
    WHERE b.business_id = p_entity_id
      AND b.account_id = p_account_id
      AND s.account_id = p_account_id
      AND s.deleted_at IS NULL;
  ELSIF p_entity_type = 'branch' THEN
    SELECT count(*) INTO v_staff
    FROM public.staff
    WHERE branch_id = p_entity_id AND account_id = p_account_id AND deleted_at IS NULL;
  END IF;

  RETURN jsonb_build_object(
    'entity_type', p_entity_type,
    'entity_id', p_entity_id,
    'branches', v_branches,
    'staff', v_staff,
    'can_hard_delete', (v_branches = 0 AND v_staff = 0)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.inspect_tenant_deletion_impact(uuid, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.inspect_tenant_deletion_impact(uuid, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.archive_or_delete_tenant_entity(
  p_account_id uuid, p_entity_type text, p_entity_id uuid, p_mode text DEFAULT 'archive'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_auth uuid := public.get_auth_account_id();
BEGIN
  IF v_auth IS NULL OR v_auth <> p_account_id OR NOT public.is_tenant_owner() THEN
    RAISE EXCEPTION 'UNAUTHORIZED' USING ERRCODE = '42501';
  END IF;

  IF p_entity_type = 'business' THEN
    UPDATE public.businesses SET deleted_at = now(), updated_at = now()
    WHERE id = p_entity_id AND account_id = p_account_id;
    UPDATE public.branches SET deleted_at = now(), updated_at = now()
    WHERE business_id = p_entity_id AND account_id = p_account_id;
  ELSIF p_entity_type = 'branch' THEN
    UPDATE public.branches SET deleted_at = now(), updated_at = now()
    WHERE id = p_entity_id AND account_id = p_account_id;
  ELSE
    RAISE EXCEPTION 'INVALID_ENTITY_TYPE' USING ERRCODE = '22023';
  END IF;

  RETURN jsonb_build_object(
    'entity_type', p_entity_type,
    'entity_id', p_entity_id,
    'mode', COALESCE(p_mode, 'archive'),
    'success', true
  );
END;
$$;
REVOKE ALL ON FUNCTION public.archive_or_delete_tenant_entity(uuid, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_or_delete_tenant_entity(uuid, text, uuid, text) TO authenticated;

-- 5. Also ensure create_branch_atomic rejects cross-account UUID collisions even if
--    202612230001 was already applied before the collision check was added.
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

COMMIT;
