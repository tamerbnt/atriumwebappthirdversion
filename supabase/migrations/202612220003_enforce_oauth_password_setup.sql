-- ============================================================================
-- Migration: 202612220003_enforce_oauth_password_setup.sql
-- Purpose: Authoritative password-presence detection for Google OAuth (and any
--          passwordless) accounts so the app can enforce password creation for
--          both owners and staff without trusting client-editable user_metadata
--          or unreliable app_metadata.providers checks.
-- Forward-only, idempotent. No tables dropped; no existing RLS weakened.
-- ============================================================================

BEGIN;

-- 1. Optional audit/display column on public.accounts (never sole enforcement source)
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS password_set_at timestamptz;

-- 2. Dedicated SECURITY DEFINER RPC: checks auth.users.encrypted_password for auth.uid() ONLY.
--    Takes no p_user_id argument so no user can probe another user's password status.
--    Never exposes the password hash itself.
CREATE OR REPLACE FUNCTION public.get_my_auth_password_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_has_password boolean := false;
  v_providers jsonb := '[]'::jsonb;
  v_password_set_at timestamptz := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'authenticated', false,
      'has_password', false,
      'providers', '[]'::jsonb,
      'password_set_at', NULL
    );
  END IF;

  SELECT
    (u.encrypted_password IS NOT NULL AND btrim(u.encrypted_password) <> ''),
    COALESCE(u.raw_app_meta_data -> 'providers', '[]'::jsonb)
  INTO v_has_password, v_providers
  FROM auth.users u
  WHERE u.id = v_uid
  LIMIT 1;

  SELECT a.password_set_at
  INTO v_password_set_at
  FROM public.accounts a
  WHERE a.id = v_uid
  LIMIT 1;

  RETURN jsonb_build_object(
    'authenticated', true,
    'has_password', COALESCE(v_has_password, false),
    'providers', COALESCE(v_providers, '[]'::jsonb),
    'password_set_at', v_password_set_at
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_my_auth_password_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_auth_password_status() TO authenticated, service_role;

-- 3. Include authoritative has_password flag in resolve_auth_context(uuid)
--    so login/session-restore checks require zero extra round trips.
CREATE OR REPLACE FUNCTION public.resolve_auth_context(p_target_branch_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_email text := lower(trim(COALESCE(auth.jwt() ->> 'email', '')));
  v_has_password boolean := false;
  v_staff record;
  v_disabled_staff record;
  v_account record;
  v_invite record;
  v_biz_ids jsonb := '[]'::jsonb;
  v_br_ids jsonb := '[]'::jsonb;
  v_br_roles jsonb := '{}'::jsonb;
  v_available_spaces jsonb := '[]'::jsonb;
  v_effective_role text;
  v_effective_role_key text;
  v_effective_custom_title text;
  v_effective_staff_id uuid;
  v_effective_branch_id uuid;
  v_eff jsonb;
  v_role_kind text;
  v_branch_row record;
  v_has_other_email_login boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'authenticated', false,
      'state', 'unauthenticated',
      'role_kind', 'unauthenticated',
      'has_password', false,
      'available_spaces', '[]'::jsonb,
      'server_now', now()
    );
  END IF;

  SELECT COALESCE(u.encrypted_password IS NOT NULL AND btrim(u.encrypted_password) <> '', false)
  INTO v_has_password
  FROM auth.users u
  WHERE u.id = v_uid
  LIMIT 1;
  v_has_password := COALESCE(v_has_password, false);

  -- 1. Active owner or staff binding ALWAYS resolves to employer account_id
  SELECT * INTO v_staff
  FROM public.staff s
  WHERE s.auth_user_id = v_uid
    AND s.is_active = true
    AND s.deleted_at IS NULL
    AND COALESCE(lower(s.status), 'active') NOT IN ('frozen', 'terminated')
  ORDER BY (lower(s.role) = 'owner') DESC, COALESCE(s.can_login_email, true) DESC, s.created_at ASC
  LIMIT 1;

  IF FOUND THEN
    IF lower(v_staff.role) IN ('owner', 'agency_director') THEN
      WITH owner_spaces AS (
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
          v_staff.id AS staff_id,
          COALESCE(NULLIF(trim(sba.role), ''), v_staff.role) AS resolved_role,
          CASE
            WHEN NULLIF(trim(sba.role), '') IS NOT NULL THEN NULLIF(trim(sba.role), '')
            ELSE COALESCE(NULLIF(trim(v_staff.role_key), ''), v_staff.role)
          END AS resolved_role_key,
          NULLIF(trim(v_staff.custom_job_title), '') AS custom_job_title
        FROM public.branches br
        JOIN public.businesses b
          ON b.id = br.business_id
         AND b.deleted_at IS NULL
         AND COALESCE(b.is_active, true) = true
         AND b.archived_at IS NULL
        LEFT JOIN public.staff_branch_assignments sba
          ON sba.staff_id = v_staff.id
         AND sba.branch_id = br.id
         AND sba.deleted_at IS NULL
        WHERE br.account_id = v_staff.account_id
          AND br.deleted_at IS NULL
          AND COALESCE(br.is_active, true) = true
          AND br.archived_at IS NULL
          AND COALESCE(lower(br.operational_status), 'active') <> 'archived'
      )
      SELECT
        COALESCE(jsonb_agg(DISTINCT business_id), '[]'::jsonb),
        COALESCE(jsonb_agg(DISTINCT branch_id), '[]'::jsonb),
        COALESCE(jsonb_object_agg(branch_id::text, resolved_role), '{}'::jsonb),
        COALESCE(
          jsonb_agg(
            jsonb_build_object(
              'account_id', account_id,
              'business_id', business_id,
              'business_name', business_name,
              'business_category', business_category,
              'business_logo_url', business_logo_url,
              'branch_id', branch_id,
              'branch_name', branch_name,
              'branch_code', branch_code,
              'branch_address', branch_address,
              'is_main_branch', is_main_branch,
              'staff_id', staff_id,
              'role', resolved_role,
              'role_key', resolved_role_key,
              'custom_job_title', custom_job_title
            )
            ORDER BY is_main_branch DESC, business_name ASC, branch_name ASC
          ),
          '[]'::jsonb
        )
      INTO v_biz_ids, v_br_ids, v_br_roles, v_available_spaces
      FROM owner_spaces;
    ELSE
      WITH matched_roles AS (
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
          v_staff.id AS staff_id,
          v_staff.role AS resolved_role,
          COALESCE(NULLIF(trim(v_staff.role_key), ''), v_staff.role) AS resolved_role_key,
          NULLIF(trim(v_staff.custom_job_title), '') AS custom_job_title,
          2 AS prio
        FROM public.branches br
        JOIN public.businesses b
          ON b.id = br.business_id
         AND b.deleted_at IS NULL
         AND COALESCE(b.is_active, true) = true
         AND b.archived_at IS NULL
        WHERE br.account_id = v_staff.account_id
          AND br.deleted_at IS NULL
          AND COALESCE(br.is_active, true) = true
          AND br.archived_at IS NULL
          AND COALESCE(lower(br.operational_status), 'active') <> 'archived'
          AND br.id = v_staff.branch_id
          AND COALESCE(v_staff.can_login_email, true) = true

        UNION ALL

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
          v_staff.id AS staff_id,
          COALESCE(NULLIF(trim(sba.role), ''), v_staff.role) AS resolved_role,
          CASE
            WHEN NULLIF(trim(sba.role), '') IS NOT NULL THEN NULLIF(trim(sba.role), '')
            ELSE COALESCE(NULLIF(trim(v_staff.role_key), ''), v_staff.role)
          END AS resolved_role_key,
          NULLIF(trim(v_staff.custom_job_title), '') AS custom_job_title,
          1 AS prio
        FROM public.staff_branch_assignments sba
        JOIN public.branches br
          ON br.id = sba.branch_id
         AND br.deleted_at IS NULL
         AND COALESCE(br.is_active, true) = true
         AND br.archived_at IS NULL
         AND COALESCE(lower(br.operational_status), 'active') <> 'archived'
        JOIN public.businesses b
          ON b.id = br.business_id
         AND b.deleted_at IS NULL
         AND COALESCE(b.is_active, true) = true
         AND b.archived_at IS NULL
        WHERE sba.staff_id = v_staff.id
          AND sba.deleted_at IS NULL
          AND br.account_id = v_staff.account_id
          AND COALESCE(v_staff.can_login_email, true) = true

        UNION ALL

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
          s2.id AS staff_id,
          s2.role AS resolved_role,
          COALESCE(NULLIF(trim(s2.role_key), ''), s2.role) AS resolved_role_key,
          NULLIF(trim(s2.custom_job_title), '') AS custom_job_title,
          0 AS prio
        FROM public.staff s2
        JOIN public.branches br
          ON br.id = s2.branch_id
         AND br.deleted_at IS NULL
         AND COALESCE(br.is_active, true) = true
         AND br.archived_at IS NULL
         AND COALESCE(lower(br.operational_status), 'active') <> 'archived'
        JOIN public.businesses b
          ON b.id = br.business_id
         AND b.deleted_at IS NULL
         AND COALESCE(b.is_active, true) = true
         AND b.archived_at IS NULL
        WHERE v_email <> ''
          AND s2.account_id = v_staff.account_id
          AND lower(trim(COALESCE(s2.email, ''))) = v_email
          AND s2.is_active = true
          AND s2.deleted_at IS NULL
          AND COALESCE(s2.can_login_email, true) = true
          AND COALESCE(lower(s2.status), 'active') NOT IN ('frozen', 'terminated')
          AND br.account_id = v_staff.account_id
      ),
      dedup AS (
        SELECT DISTINCT ON (branch_id)
          account_id,
          business_id,
          business_name,
          business_category,
          business_logo_url,
          branch_id,
          branch_name,
          branch_code,
          branch_address,
          is_main_branch,
          staff_id,
          resolved_role,
          resolved_role_key,
          custom_job_title
        FROM matched_roles
        ORDER BY branch_id, prio ASC
      )
      SELECT
        COALESCE(jsonb_agg(DISTINCT business_id), '[]'::jsonb),
        COALESCE(jsonb_agg(DISTINCT branch_id), '[]'::jsonb),
        COALESCE(jsonb_object_agg(branch_id::text, resolved_role), '{}'::jsonb),
        COALESCE(
          jsonb_agg(
            jsonb_build_object(
              'account_id', account_id,
              'business_id', business_id,
              'business_name', business_name,
              'business_category', business_category,
              'business_logo_url', business_logo_url,
              'branch_id', branch_id,
              'branch_name', branch_name,
              'branch_code', branch_code,
              'branch_address', branch_address,
              'is_main_branch', is_main_branch,
              'staff_id', staff_id,
              'role', resolved_role,
              'role_key', resolved_role_key,
              'custom_job_title', custom_job_title
            )
            ORDER BY is_main_branch DESC, business_name ASC, branch_name ASC
          ),
          '[]'::jsonb
        )
      INTO v_biz_ids, v_br_ids, v_br_roles, v_available_spaces
      FROM dedup;

      -- Block only if ALL active staff records for this email explicitly disabled email login
      IF jsonb_array_length(v_available_spaces) = 0 AND COALESCE(v_staff.can_login_email, true) = false THEN
        SELECT EXISTS (
          SELECT 1
          FROM public.staff s3
          WHERE v_email <> ''
            AND s3.account_id = v_staff.account_id
            AND lower(trim(COALESCE(s3.email, ''))) = v_email
            AND s3.is_active = true
            AND s3.deleted_at IS NULL
            AND COALESCE(lower(s3.status), 'active') NOT IN ('frozen', 'terminated')
            AND COALESCE(s3.can_login_email, true) = true
        ) INTO v_has_other_email_login;

        IF NOT v_has_other_email_login THEN
          RETURN jsonb_build_object(
            'authenticated', false,
            'state', 'disabled',
            'role_kind', 'disabled',
            'auth_user_id', v_uid,
            'account_id', v_staff.account_id,
            'staff_id', v_staff.id,
            'role', v_staff.role,
            'staff_role', v_staff.role,
            'reason', 'email_login_disabled',
            'has_password', v_has_password,
            'available_spaces', '[]'::jsonb,
            'server_now', now()
          );
        END IF;
      END IF;
    END IF;

    v_effective_staff_id := v_staff.id;
    v_effective_branch_id := v_staff.branch_id;
    v_effective_role := v_staff.role;
    v_effective_role_key := COALESCE(NULLIF(trim(v_staff.role_key), ''), v_staff.role);
    v_effective_custom_title := NULLIF(trim(v_staff.custom_job_title), '');

    IF p_target_branch_id IS NOT NULL AND (v_br_roles ? p_target_branch_id::text) THEN
      v_effective_branch_id := p_target_branch_id;
      v_effective_role := v_br_roles ->> p_target_branch_id::text;
      v_effective_role_key := v_effective_role;

      SELECT
        COALESCE((elem ->> 'staff_id')::uuid, v_staff.id),
        COALESCE(NULLIF(trim(elem ->> 'role'), ''), v_effective_role),
        COALESCE(NULLIF(trim(elem ->> 'role_key'), ''), v_effective_role),
        NULLIF(trim(elem ->> 'custom_job_title'), '')
      INTO
        v_effective_staff_id,
        v_effective_role,
        v_effective_role_key,
        v_effective_custom_title
      FROM jsonb_array_elements(v_available_spaces) AS elem
      WHERE (elem ->> 'branch_id')::uuid = p_target_branch_id
      LIMIT 1;

      IF NOT FOUND AND v_email <> '' THEN
        SELECT s_target.id, s_target.role, s_target.role_key, s_target.custom_job_title
        INTO v_branch_row
        FROM public.staff s_target
        WHERE s_target.account_id = v_staff.account_id
          AND s_target.branch_id = p_target_branch_id
          AND lower(trim(COALESCE(s_target.email, ''))) = v_email
          AND s_target.is_active = true
          AND s_target.deleted_at IS NULL
          AND COALESCE(s_target.can_login_email, true) = true
          AND COALESCE(lower(s_target.status), 'active') NOT IN ('frozen', 'terminated')
        ORDER BY s_target.created_at ASC
        LIMIT 1;
        IF FOUND THEN
          v_effective_staff_id := v_branch_row.id;
          v_effective_role := COALESCE(NULLIF(trim(v_branch_row.role), ''), v_effective_role);
          v_effective_role_key := COALESCE(NULLIF(trim(v_branch_row.role_key), ''), v_effective_role);
          v_effective_custom_title := NULLIF(trim(v_branch_row.custom_job_title), '');
        END IF;
      END IF;
    ELSIF jsonb_array_length(v_available_spaces) = 1 THEN
      v_effective_branch_id := (v_available_spaces -> 0 ->> 'branch_id')::uuid;
      v_effective_staff_id := COALESCE((v_available_spaces -> 0 ->> 'staff_id')::uuid, v_staff.id);
      v_effective_role := COALESCE(NULLIF(trim(v_available_spaces -> 0 ->> 'role'), ''), v_staff.role);
      v_effective_role_key := COALESCE(NULLIF(trim(v_available_spaces -> 0 ->> 'role_key'), ''), v_effective_role);
      v_effective_custom_title := NULLIF(trim(v_available_spaces -> 0 ->> 'custom_job_title'), '');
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
      'role_key', v_effective_role_key,
      'staff_role', v_effective_role,
      'custom_job_title', v_effective_custom_title,
      'branch_id', v_effective_branch_id,
      'full_name', v_staff.full_name,
      'email', COALESCE(v_staff.email, v_email),
      'has_password', v_has_password,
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
      'role', v_disabled_staff.role,
      'staff_role', v_disabled_staff.role,
      'reason', COALESCE(NULLIF(lower(v_disabled_staff.status), ''), 'inactive'),
      'has_password', v_has_password,
      'available_spaces', '[]'::jsonb,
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
        'has_password', v_has_password,
        'pending_invite', jsonb_build_object(
          'id', v_invite.id,
          'business_name', v_invite.business_name,
          'role', v_invite.role,
          'branch_id', v_invite.branch_id,
          'email', v_invite.email,
          'expires_at', v_invite.expires_at
        ),
        'available_spaces', '[]'::jsonb,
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
    WITH acc_spaces AS (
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
        COALESCE(br.is_main_branch, false) AS is_main_branch
      FROM public.branches br
      JOIN public.businesses b
        ON b.id = br.business_id
       AND b.deleted_at IS NULL
       AND COALESCE(b.is_active, true) = true
       AND b.archived_at IS NULL
      WHERE br.account_id = v_account.id
        AND br.deleted_at IS NULL
        AND COALESCE(br.is_active, true) = true
        AND br.archived_at IS NULL
        AND COALESCE(lower(br.operational_status), 'active') <> 'archived'
    )
    SELECT
      COALESCE(jsonb_agg(DISTINCT business_id), '[]'::jsonb),
      COALESCE(jsonb_agg(DISTINCT branch_id), '[]'::jsonb),
      COALESCE(jsonb_object_agg(branch_id::text, 'owner'), '{}'::jsonb),
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'account_id', account_id,
            'business_id', business_id,
            'business_name', business_name,
            'business_category', business_category,
            'business_logo_url', business_logo_url,
            'branch_id', branch_id,
            'branch_name', branch_name,
            'branch_code', branch_code,
            'branch_address', branch_address,
            'is_main_branch', is_main_branch,
            'staff_id', NULL,
            'role', 'owner',
            'role_key', 'owner',
            'custom_job_title', NULL
          )
          ORDER BY is_main_branch DESC, business_name ASC, branch_name ASC
        ),
        '[]'::jsonb
      )
    INTO v_biz_ids, v_br_ids, v_br_roles, v_available_spaces
    FROM acc_spaces;

    v_eff := public.get_effective_subscription(v_account.id, NULL);
    RETURN jsonb_build_object(
      'authenticated', true,
      'state', 'owner',
      'role_kind', 'owner',
      'auth_user_id', v_uid,
      'account_id', v_account.id,
      'staff_id', NULL,
      'role', 'owner',
      'role_key', 'owner',
      'staff_role', 'owner',
      'custom_job_title', NULL,
      'branch_id', COALESCE(
        CASE WHEN p_target_branch_id IS NOT NULL AND (v_br_roles ? p_target_branch_id::text) THEN p_target_branch_id ELSE NULL END,
        CASE WHEN jsonb_array_length(v_available_spaces) > 0 THEN (v_available_spaces -> 0 ->> 'branch_id')::uuid ELSE NULL END
      ),
      'full_name', v_account.full_name,
      'email', v_account.email,
      'has_password', v_has_password,
      'allowed_business_ids', v_biz_ids,
      'allowed_branch_ids', v_br_ids,
      'branch_roles', v_br_roles,
      'available_spaces', v_available_spaces,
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
    'has_password', v_has_password,
    'available_spaces', '[]'::jsonb,
    'server_now', now()
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.resolve_auth_context(uuid) TO authenticated;

COMMIT;
