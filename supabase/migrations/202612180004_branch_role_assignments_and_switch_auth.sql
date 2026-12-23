-- Per-branch role support for multi-branch / multi-business accounts where the same
-- email can hold different roles across branches or businesses.

ALTER TABLE public.staff_branch_assignments
  ADD COLUMN IF NOT EXISTS role text;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'regional_branch_assignments'
  ) THEN
    ALTER TABLE public.regional_branch_assignments
      ADD COLUMN IF NOT EXISTS role text;
  END IF;
END $$;

-- Drop the previous 0-arg overload so PostgREST resolves the default-arg version unambiguously.
DROP FUNCTION IF EXISTS public.resolve_auth_context();

CREATE OR REPLACE FUNCTION public.resolve_auth_context(p_target_branch_id uuid DEFAULT NULL)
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
  v_br_roles jsonb := '{}'::jsonb;
  v_effective_role text;
  v_effective_staff_id uuid;
  v_effective_branch_id uuid;
  v_eff jsonb;
  v_role_kind text;
  v_branch_row record;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'authenticated', false,
      'state', 'unauthenticated',
      'role_kind', 'unauthenticated',
      'server_now', now()
    );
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
      FROM public.businesses b
      WHERE b.account_id = v_staff.account_id AND b.deleted_at IS NULL;

      SELECT COALESCE(jsonb_agg(br.id), '[]'::jsonb) INTO v_br_ids
      FROM public.branches br
      WHERE br.account_id = v_staff.account_id AND br.deleted_at IS NULL;

      SELECT COALESCE(jsonb_object_agg(br.id::text, COALESCE(NULLIF(trim(sba.role), ''), v_staff.role)), '{}'::jsonb)
      INTO v_br_roles
      FROM public.branches br
      LEFT JOIN public.staff_branch_assignments sba
        ON sba.staff_id = v_staff.id AND sba.branch_id = br.id AND sba.deleted_at IS NULL
      WHERE br.account_id = v_staff.account_id AND br.deleted_at IS NULL;
    ELSE
      -- Collect all authorized branches & per-branch roles from:
      -- (a) primary staff row branch_id
      -- (b) explicit staff_branch_assignments (with optional per-branch role override)
      -- (c) additional active staff rows in the same account sharing the verified email
      WITH matched_roles AS (
        SELECT
          br.business_id,
          br.id AS branch_id,
          v_staff.id AS staff_id,
          v_staff.role AS resolved_role,
          2 AS prio
        FROM public.branches br
        WHERE br.account_id = v_staff.account_id
          AND br.deleted_at IS NULL
          AND br.id = v_staff.branch_id

        UNION ALL

        SELECT
          br.business_id,
          br.id AS branch_id,
          v_staff.id AS staff_id,
          COALESCE(NULLIF(trim(sba.role), ''), v_staff.role) AS resolved_role,
          1 AS prio
        FROM public.staff_branch_assignments sba
        JOIN public.branches br ON br.id = sba.branch_id AND br.deleted_at IS NULL
        WHERE sba.staff_id = v_staff.id
          AND sba.deleted_at IS NULL
          AND br.account_id = v_staff.account_id

        UNION ALL

        SELECT
          br.business_id,
          br.id AS branch_id,
          s2.id AS staff_id,
          s2.role AS resolved_role,
          0 AS prio
        FROM public.staff s2
        JOIN public.branches br ON br.id = s2.branch_id AND br.deleted_at IS NULL
        WHERE v_email <> ''
          AND s2.account_id = v_staff.account_id
          AND lower(trim(COALESCE(s2.email, ''))) = v_email
          AND s2.is_active = true
          AND s2.deleted_at IS NULL
          AND COALESCE(lower(s2.status), 'active') NOT IN ('frozen', 'terminated')
          AND br.account_id = v_staff.account_id
      ),
      dedup AS (
        SELECT DISTINCT ON (branch_id) business_id, branch_id, staff_id, resolved_role
        FROM matched_roles
        ORDER BY branch_id, prio ASC
      )
      SELECT
        COALESCE(jsonb_agg(DISTINCT business_id), '[]'::jsonb),
        COALESCE(jsonb_agg(DISTINCT branch_id), '[]'::jsonb),
        COALESCE(jsonb_object_agg(branch_id::text, resolved_role), '{}'::jsonb)
      INTO v_biz_ids, v_br_ids, v_br_roles
      FROM dedup;
    END IF;

    v_effective_staff_id := v_staff.id;
    v_effective_branch_id := v_staff.branch_id;
    v_effective_role := v_staff.role;

    IF p_target_branch_id IS NOT NULL AND (v_br_roles ? p_target_branch_id::text) THEN
      v_effective_branch_id := p_target_branch_id;
      v_effective_role := v_br_roles ->> p_target_branch_id::text;

      -- If a dedicated active staff row matches this email & branch, prefer its staff_id
      IF v_email <> '' THEN
        SELECT s_target.id, s_target.role INTO v_branch_row
        FROM public.staff s_target
        WHERE s_target.account_id = v_staff.account_id
          AND s_target.branch_id = p_target_branch_id
          AND lower(trim(COALESCE(s_target.email, ''))) = v_email
          AND s_target.is_active = true
          AND s_target.deleted_at IS NULL
          AND COALESCE(lower(s_target.status), 'active') NOT IN ('frozen', 'terminated')
        ORDER BY s_target.created_at ASC
        LIMIT 1;
        IF FOUND THEN
          v_effective_staff_id := v_branch_row.id;
          v_effective_role := COALESCE(NULLIF(trim(v_branch_row.role), ''), v_effective_role);
        END IF;
      END IF;
    END IF;

    v_role_kind := CASE WHEN lower(v_effective_role) = 'owner' THEN 'owner' ELSE 'staff' END;
    v_eff := public.get_effective_subscription(v_staff.account_id, NULL);
    RETURN jsonb_build_object(
      'authenticated', true,
      'state', v_role_kind,
      'role_kind', v_role_kind,
      'auth_user_id', v_uid,
      'account_id', v_staff.account_id,
      'staff_id', v_effective_staff_id,
      'role', v_effective_role,
      'staff_role', v_effective_role,
      'branch_id', v_effective_branch_id,
      'full_name', v_staff.full_name,
      'email', COALESCE(v_staff.email, v_email),
      'allowed_business_ids', v_biz_ids,
      'allowed_branch_ids', v_br_ids,
      'branch_roles', v_br_roles,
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
      'role', v_disabled_staff.role,
      'staff_role', v_disabled_staff.role,
      'reason', COALESCE(NULLIF(lower(v_disabled_staff.status), ''), 'inactive'),
      'server_now', now()
    );
  END IF;

  -- 2. Pending valid staff invite matching verified email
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

    SELECT COALESCE(jsonb_object_agg(br.id::text, 'owner'), '{}'::jsonb) INTO v_br_roles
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
      'branch_id', p_target_branch_id,
      'full_name', v_account.full_name,
      'email', v_account.email,
      'allowed_business_ids', v_biz_ids,
      'allowed_branch_ids', v_br_ids,
      'branch_roles', v_br_roles,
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

GRANT EXECUTE ON FUNCTION public.resolve_auth_context(uuid) TO authenticated;
