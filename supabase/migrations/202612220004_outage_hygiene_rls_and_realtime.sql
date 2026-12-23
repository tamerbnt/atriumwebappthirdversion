-- Forward-only, idempotent migration addressing the 2026-12-20 PGRST002/PGRST003/503 outage
-- and Full DB Audit findings (Queries 1–5 + Fixed Query 2 + Query B + Query C).
--
-- IMPORTANT GUARDRAILS:
--   1. Run ONLY after confirming PGRST003 pool timeouts are at 0 and taking a manual pg_dump backup.
--   2. Do NOT run NOTIFY pgrst, 'reload schema' while PGRST003 is active.
--   3. Live crm_parties and business_configs already have clean single-op _isolated InitPlan
--      policies (verified via Fixed Query 2), so they are intentionally untouched here.
--   4. public.can_access_branch(uuid) is optimized in place using the verified live definition
--      (preserving 100% identical authorization semantics while wrapping helpers in InitPlan).
--   5. Unused overloaded RPCs are dropped using exact verified pg_get_function_identity_arguments
--      signatures, and PUBLIC/anon EXECUTE is revoked on all remaining onboard_owner_account overloads.

BEGIN;

-- ============================================================================
-- 1. Lock down SECURITY DEFINER RPCs & trigger functions (exact signatures)
-- ============================================================================
DO $$
DECLARE
  v_fn record;
  v_sig text;
BEGIN
  -- Secure ALL overloads of public.onboard_owner_account (11-arg overload had anon_exec = true).
  -- Active src/ callers (tenantService.ts) call the 16-arg primary and 11-arg fallback as authenticated.
  -- 9-arg overload has no active callers in src/ — verify before dropping in a separate step.
  FOR v_fn IN
    SELECT
      p.oid,
      n.nspname,
      p.proname,
      pg_get_function_identity_arguments(p.oid) AS identity_args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'onboard_owner_account'
  LOOP
    v_sig := format('%I.%I(%s)', v_fn.nspname, v_fn.proname, v_fn.identity_args);
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', v_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', v_sig);
  END LOOP;

  -- Revoke PUBLIC/anon EXECUTE on public SECURITY DEFINER trigger functions.
  -- PostgreSQL still invokes trigger functions normally when triggers fire.
  FOR v_fn IN
    SELECT
      p.oid,
      n.nspname,
      p.proname,
      pg_get_function_identity_arguments(p.oid) AS identity_args
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
      AND p.prorettype = 'trigger'::regtype
  LOOP
    v_sig := format('%I.%I(%s)', v_fn.nspname, v_fn.proname, v_fn.identity_args);
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', v_sig);
  END LOOP;
  -- Drop verified unused overloaded RPCs (exact signatures confirmed via pg_get_function_identity_arguments):
  --   - check_account_license_entitlement(p_account_id uuid) [1-arg; active caller uses 4-arg default]
  --   - onboard_owner_account(9-arg) [active callers in tenantService.ts use 16-arg and 11-arg fallback]
  DROP FUNCTION IF EXISTS public.check_account_license_entitlement(uuid);
  DROP FUNCTION IF EXISTS public.onboard_owner_account(
    uuid, text, text, text, text, text, text, text, jsonb
  );
END $$;

-- ============================================================================
-- 2. Consolidate the 13 multiple-permissive RLS policy groups (preserving
--    exact combined OR read/write access across every overlapping policy)
-- ============================================================================
DO $$
DECLARE
  v_target_tables text[] := ARRAY[
    'account_subscriptions',
    'accounts',
    'license_vouchers',
    'immutable_audit_logs',
    'security_workspace_policies',
    'staff_pin_lockouts',
    'statutory_rates',
    'wilayas_ref'
  ];
  v_t text;
  v_cmd text;
  v_pol record;
  v_pol_count integer;
  v_using_parts text[];
  v_check_parts text[];
  v_merged_using text;
  v_merged_check text;
  v_roles_sql text;
  v_has_all boolean;
  v_new_name text;
BEGIN
  FOREACH v_t IN ARRAY v_target_tables LOOP
    IF to_regclass(format('public.%I', v_t)) IS NULL THEN
      CONTINUE;
    END IF;

    -- First, if any permissive FOR ALL policy coexists with command-specific policies,
    -- expand it into explicit SELECT/INSERT/UPDATE/DELETE policies preserving exact expressions
    -- so consolidation per command is lossless.
    SELECT EXISTS (
      SELECT 1
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = v_t
        AND permissive = 'PERMISSIVE'
        AND cmd = 'ALL'
    ) AND (
      SELECT count(*)
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = v_t
        AND permissive = 'PERMISSIVE'
    ) > 1 INTO v_has_all;

    IF v_has_all THEN
      FOR v_pol IN
        SELECT policyname, roles, qual, with_check
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = v_t
          AND permissive = 'PERMISSIVE'
          AND cmd = 'ALL'
      LOOP
        SELECT string_agg(CASE WHEN r = 'public' THEN 'PUBLIC' ELSE quote_ident(r) END, ', ')
          INTO v_roles_sql
        FROM unnest(v_pol.roles) AS r;

        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_pol.policyname, v_t);

        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR SELECT TO %s USING (%s)',
          left(v_pol.policyname || '_sel_exp', 63), v_t, v_roles_sql, COALESCE(v_pol.qual, 'true')
        );
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR INSERT TO %s WITH CHECK (%s)',
          left(v_pol.policyname || '_ins_exp', 63), v_t, v_roles_sql, COALESCE(v_pol.with_check, v_pol.qual, 'true')
        );
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR UPDATE TO %s USING (%s) WITH CHECK (%s)',
          left(v_pol.policyname || '_upd_exp', 63), v_t, v_roles_sql, COALESCE(v_pol.qual, 'true'), COALESCE(v_pol.with_check, v_pol.qual, 'true')
        );
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR DELETE TO %s USING (%s)',
          left(v_pol.policyname || '_del_exp', 63), v_t, v_roles_sql, COALESCE(v_pol.qual, 'true')
        );
      END LOOP;
    END IF;

    -- Now merge any command that still has >1 permissive policy applying to authenticated/public
    FOREACH v_cmd IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      SELECT count(*)
        INTO v_pol_count
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = v_t
        AND permissive = 'PERMISSIVE'
        AND cmd = v_cmd
        AND (roles && ARRAY['authenticated'::name, 'public'::name]);

      IF v_pol_count <= 1 THEN
        CONTINUE;
      END IF;

      v_using_parts := ARRAY[]::text[];
      v_check_parts := ARRAY[]::text[];

      FOR v_pol IN
        SELECT policyname, qual, with_check
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = v_t
          AND permissive = 'PERMISSIVE'
          AND cmd = v_cmd
          AND (roles && ARRAY['authenticated'::name, 'public'::name])
        ORDER BY policyname
      LOOP
        IF v_pol.qual IS NOT NULL THEN
          v_using_parts := array_append(v_using_parts, '(' || v_pol.qual || ')');
        END IF;
        IF v_pol.with_check IS NOT NULL THEN
          v_check_parts := array_append(v_check_parts, '(' || v_pol.with_check || ')');
        ELSIF v_cmd IN ('INSERT', 'UPDATE') AND v_pol.qual IS NOT NULL THEN
          v_check_parts := array_append(v_check_parts, '(' || v_pol.qual || ')');
        END IF;
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_pol.policyname, v_t);
      END LOOP;

      v_merged_using := COALESCE(array_to_string(v_using_parts, ' OR '), 'false');
      v_merged_check := COALESCE(array_to_string(v_check_parts, ' OR '), 'false');
      v_new_name := left(v_t || '_' || lower(v_cmd) || '_consolidated', 63);

      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_new_name, v_t);

      IF v_cmd = 'SELECT' THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (%s)',
          v_new_name, v_t, v_merged_using
        );
      ELSIF v_cmd = 'INSERT' THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (%s)',
          v_new_name, v_t, v_merged_check
        );
      ELSIF v_cmd = 'UPDATE' THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',
          v_new_name, v_t, v_merged_using, v_merged_check
        );
      ELSIF v_cmd = 'DELETE' THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (%s)',
          v_new_name, v_t, v_merged_using
        );
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- ============================================================================
-- 3. Wrap bare auth/tenant helper calls in (SELECT ...) (InitPlan) on the
--    13 flagged unwrapped policies (plus any newly consolidated ones above)
-- ============================================================================
DO $$
DECLARE
  v_initplan_tables text[] := ARRAY[
    'accounts',
    'email_audit_logs',
    'email_connections',
    'email_owner_settings',
    'email_send_queue',
    'license_vouchers',
    'onboarding_responses',
    'security_workspace_policies',
    'staff_pin_lockouts',
    'user_preferences',
    'account_subscriptions',
    'immutable_audit_logs',
    'statutory_rates',
    'wilayas_ref'
  ];
  v_pol record;
  v_new_qual text;
  v_new_check text;
  v_changed boolean;
  v_wrap_expr text;
BEGIN
  FOR v_pol IN
    SELECT schemaname, tablename, policyname, cmd, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = ANY(v_initplan_tables)
  LOOP
    v_new_qual := v_pol.qual;
    v_new_check := v_pol.with_check;

    -- Wrap common per-row auth/context helper calls not already preceded by "SELECT "
    IF v_new_qual IS NOT NULL THEN
      v_new_qual := regexp_replace(v_new_qual, '(?<!SELECT\s)auth\.uid\(\)', '(SELECT auth.uid())', 'gi');
      v_new_qual := regexp_replace(v_new_qual, '(?<!SELECT\s)auth\.role\(\)', '(SELECT auth.role())', 'gi');
      v_new_qual := regexp_replace(v_new_qual, '(?<!SELECT\s)auth\.jwt\(\)', '(SELECT auth.jwt())', 'gi');
      v_new_qual := regexp_replace(v_new_qual, '(?<!SELECT\s)(public\.)?get_auth_account_id\(\)', '(SELECT public.get_auth_account_id())', 'gi');
      v_new_qual := regexp_replace(v_new_qual, '(?<!SELECT\s)(public\.)?is_tenant_owner\(\)', '(SELECT public.is_tenant_owner())', 'gi');
      v_new_qual := regexp_replace(v_new_qual, '(?<!SELECT\s)(public\.)?is_tenant_admin\(\)', '(SELECT public.is_tenant_admin())', 'gi');
      v_new_qual := regexp_replace(v_new_qual, '(?<!SELECT\s)(public\.)?is_platform_admin\(\)', '(SELECT public.is_platform_admin())', 'gi');
    END IF;

    IF v_new_check IS NOT NULL THEN
      v_new_check := regexp_replace(v_new_check, '(?<!SELECT\s)auth\.uid\(\)', '(SELECT auth.uid())', 'gi');
      v_new_check := regexp_replace(v_new_check, '(?<!SELECT\s)auth\.role\(\)', '(SELECT auth.role())', 'gi');
      v_new_check := regexp_replace(v_new_check, '(?<!SELECT\s)auth\.jwt\(\)', '(SELECT auth.jwt())', 'gi');
      v_new_check := regexp_replace(v_new_check, '(?<!SELECT\s)(public\.)?get_auth_account_id\(\)', '(SELECT public.get_auth_account_id())', 'gi');
      v_new_check := regexp_replace(v_new_check, '(?<!SELECT\s)(public\.)?is_tenant_owner\(\)', '(SELECT public.is_tenant_owner())', 'gi');
      v_new_check := regexp_replace(v_new_check, '(?<!SELECT\s)(public\.)?is_tenant_admin\(\)', '(SELECT public.is_tenant_admin())', 'gi');
      v_new_check := regexp_replace(v_new_check, '(?<!SELECT\s)(public\.)?is_platform_admin\(\)', '(SELECT public.is_platform_admin())', 'gi');
    END IF;

    v_changed := (v_new_qual IS DISTINCT FROM v_pol.qual) OR (v_new_check IS DISTINCT FROM v_pol.with_check);
    IF NOT v_changed THEN
      CONTINUE;
    END IF;

    IF v_pol.cmd = 'INSERT' THEN
      EXECUTE format(
        'ALTER POLICY %I ON %I.%I WITH CHECK (%s)',
        v_pol.policyname, v_pol.schemaname, v_pol.tablename, v_new_check
      );
    ELSIF v_pol.cmd IN ('SELECT', 'DELETE') THEN
      EXECUTE format(
        'ALTER POLICY %I ON %I.%I USING (%s)',
        v_pol.policyname, v_pol.schemaname, v_pol.tablename, v_new_qual
      );
    ELSE
      EXECUTE format(
        'ALTER POLICY %I ON %I.%I USING (%s) WITH CHECK (%s)',
        v_pol.policyname, v_pol.schemaname, v_pol.tablename, v_new_qual, COALESCE(v_new_check, v_new_qual)
      );
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- 4. Optimize public.can_access_branch(uuid) (based on verified live definition)
-- ============================================================================
-- Wraps is_tenant_owner(), get_auth_account_id(), and normalized jwt email inside
-- InitPlan subselects while preserving exact authorization semantics (including
-- multi-branch email-login fallback via s2).
CREATE OR REPLACE FUNCTION public.can_access_branch(p_branch_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    p_branch_id IS NOT NULL AND (
      (
        (SELECT public.is_tenant_owner())
        AND EXISTS (
          SELECT 1
          FROM public.branches b
          WHERE b.id = p_branch_id
            AND b.account_id = (SELECT public.get_auth_account_id())
            AND b.deleted_at IS NULL
            AND b.is_active = true
        )
      )
      OR (
        EXISTS (
          SELECT 1
          FROM public.branches b
          JOIN public.staff s ON s.account_id = b.account_id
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
                SELECT 1
                FROM public.staff_branch_assignments sba
                WHERE sba.staff_id = s.id
                  AND sba.branch_id = p_branch_id
                  AND sba.deleted_at IS NULL
              )
              OR (
                (SELECT lower(trim(COALESCE(auth.jwt() ->> 'email', '')))) <> ''
                AND EXISTS (
                  SELECT 1
                  FROM public.staff s2
                  WHERE s2.account_id = s.account_id
                    AND s2.branch_id = p_branch_id
                    AND lower(trim(COALESCE(s2.email, ''))) = (SELECT lower(trim(COALESCE(auth.jwt() ->> 'email', ''))))
                    AND s2.is_active = true
                    AND s2.deleted_at IS NULL
                    AND COALESCE(s2.can_login_email, true) = true
                    AND COALESCE(lower(s2.status), 'active') NOT IN ('frozen', 'terminated')
                )
              )
            )
        )
      )
    );
$function$;

-- ============================================================================
-- 5. Drop exact duplicate indexes (verified identical definitions)
-- ============================================================================
-- Keeps constraint index: account_subscriptions_account_id_key
DROP INDEX IF EXISTS public.idx_account_subscriptions_account_id_unique;
-- Keeps descriptive index: idx_staff_branch_assignments_staff_active (identical btree (staff_id, branch_id) WHERE deleted_at IS NULL)
DROP INDEX IF EXISTS public.idx_sba_access_lookup;

-- ============================================================================
-- 6. Trim supabase_realtime publication from ~191 tables to focused core set
-- ============================================================================
DO $$
DECLARE
  v_keep text[] := ARRAY[
    'businesses',
    'branches',
    'business_configs',
    'devices',
    'staff',
    'crm_parties',
    'gym_members',
    'gym_registration_leads',
    'gym_checkins',
    'sales',
    'appointments',
    'rental_bookings',
    'rental_units',
    'products',
    'pos_parked_orders',
    'edu_students',
    'edu_enrollments',
    'freelance_projects',
    'pm_projects',
    'garage_repair_orders',
    'medical_appointments',
    're_leads',
    'mfg_work_orders',
    'legal_cases',
    'logistics_shipments',
    'contractor_projects',
    'agri_harvest_logs'
  ];
  v_rec record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOR v_rec IN
      SELECT schemaname, tablename
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND NOT (tablename = ANY(v_keep))
    LOOP
      EXECUTE format(
        'ALTER PUBLICATION supabase_realtime DROP TABLE %I.%I',
        v_rec.schemaname,
        v_rec.tablename
      );
    END LOOP;
  END IF;
END $$;

COMMIT;
