-- ============================================================================
-- Migration: 202612210001_branch_switch_hardening_and_indexes.sql
-- Branch-switching audit remediation:
--   1. Align public.can_access_branch(uuid) with resolve_auth_context(uuid)
--      so multi-branch staff with separate active staff rows sharing the same
--      verified JWT email inside the same account never hit auth-vs-RLS
--      split-brain when switching branches.
--   2. Harden RLS write policies on multi-branch operational tables so
--      branch_id IS NULL rows can ONLY be written (INSERT/UPDATE/DELETE) by
--      the tenant owner (SELECT continues to allow shared branch_id IS NULL
--      rows for authorized account members).
--   3. Add missing hot-path (account_id, branch_id, updated_at/created_at DESC)
--      indexes for fast branch-switch hydration & delta sync.
--      NOTE: For zero-downtime live prod index creation, run each CREATE INDEX
--      with CONCURRENTLY outside a transaction block.
-- Forward-only, idempotent.
-- ============================================================================

BEGIN;

-- 1. Align can_access_branch with resolve_auth_context (same-account verified email rows)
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
              WHERE sba.staff_id = s.id
                AND sba.branch_id = p_branch_id
                AND sba.deleted_at IS NULL
            )
            OR (
              lower(trim(COALESCE((SELECT auth.jwt() ->> 'email'), ''))) <> ''
              AND EXISTS (
                SELECT 1 FROM public.staff s2
                WHERE s2.account_id = s.account_id
                  AND s2.branch_id = p_branch_id
                  AND lower(trim(COALESCE(s2.email, ''))) = lower(trim(COALESCE((SELECT auth.jwt() ->> 'email'), '')))
                  AND s2.is_active = true
                  AND s2.deleted_at IS NULL
                  AND COALESCE(s2.can_login_email, true) = true
                  AND COALESCE(lower(s2.status), 'active') NOT IN ('frozen', 'terminated')
              )
            )
          )
      )
    );
$function$;

-- 2. Restrict branch_id IS NULL writes (INSERT/UPDATE/DELETE) to tenant owner only
--    on the 22 operational tables hardened in 202612200005.
DO $$
DECLARE
  v_t text;
  v_has_account boolean;
  v_has_branch boolean;
  v_read_expr text;
  v_write_expr text;
  v_target_tables text[] := ARRAY[
    'gym_members',
    'gym_check_ins',
    'gym_plans',
    'crm_parties',
    'appointments',
    'pos_orders',
    'pos_floor_tables',
    'pos_kitchen_orders',
    'staff_attendance_logs',
    'staff_salary_advances',
    'staff_payroll_runs',
    'staff_payroll_slips',
    'journal_entries',
    'journal_lines',
    'unified_documents',
    'unified_payments',
    'unified_payment_allocations',
    'legal_clients',
    'legal_cash_receipts',
    'legal_escrow_accounts',
    'medical_chifa_bordereaux',
    'logistics_delivery_pods'
  ];
BEGIN
  FOREACH v_t IN ARRAY v_target_tables LOOP
    IF to_regclass(format('public.%I', v_t)) IS NULL THEN
      CONTINUE;
    END IF;

    SELECT
      bool_or(column_name = 'account_id'),
      bool_or(column_name = 'branch_id')
      INTO v_has_account, v_has_branch
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = v_t;

    IF NOT COALESCE(v_has_account, false) OR NOT COALESCE(v_has_branch, false) THEN
      CONTINUE;
    END IF;

    v_read_expr :=
      'account_id = (SELECT public.get_auth_account_id()) AND ('
      || 'branch_id IS NULL '
      || 'OR (SELECT public.is_tenant_owner()) '
      || 'OR public.can_access_branch(branch_id)'
      || ') OR (SELECT public.is_platform_admin())';

    v_write_expr :=
      'account_id = (SELECT public.get_auth_account_id()) AND ('
      || '(SELECT public.is_tenant_owner()) '
      || 'OR (branch_id IS NOT NULL AND public.can_access_branch(branch_id))'
      || ')';

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_t || '_select_isolated', v_t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_t || '_insert_isolated', v_t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_t || '_update_isolated', v_t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_t || '_delete_isolated', v_t);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (%s)',
      v_t || '_select_isolated', v_t, v_read_expr
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (%s)',
      v_t || '_insert_isolated', v_t, v_write_expr
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',
      v_t || '_update_isolated', v_t, v_write_expr, v_write_expr
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (%s)',
      v_t || '_delete_isolated', v_t, v_write_expr
    );
  END LOOP;
END $$;

-- 3. Hot-path composite branch indexes for fast branch switching & delta sync
DO $$
DECLARE
  v_t text;
  v_has_branch boolean;
  v_has_updated boolean;
  v_has_created boolean;
  v_has_account boolean;
  v_hot_tables text[] := ARRAY[
    'gym_check_ins',
    'gym_plans',
    'gym_sales',
    'gym_sale_items',
    'gym_walk_in_tickets',
    'gym_registrations',
    'gym_registration_leads',
    'gym_schedule_events',
    'gym_products',
    'crm_parties',
    'pos_sales',
    'pos_products',
    'pos_floor_tables',
    'pos_kitchen_orders',
    'pos_receipt_configs',
    'pos_z_reports',
    'salon_appointments',
    'salon_clients',
    'salon_services',
    'salon_sales',
    'salon_chair_stations',
    'staff_attendance_logs',
    'staff_salary_advances',
    'staff_payroll_slips',
    'unified_documents',
    'unified_payments',
    'unified_payment_allocations',
    'journal_lines',
    'daily_history_summaries',
    'dashboard_snapshots',
    'bi_daily_branch_snapshots',
    'notifications',
    'tasks',
    'regional_branch_assignments'
  ];
BEGIN
  FOREACH v_t IN ARRAY v_hot_tables LOOP
    IF to_regclass(format('public.%I', v_t)) IS NULL THEN
      CONTINUE;
    END IF;

    SELECT
      bool_or(column_name = 'branch_id'),
      bool_or(column_name = 'updated_at'),
      bool_or(column_name = 'created_at'),
      bool_or(column_name = 'account_id')
      INTO v_has_branch, v_has_updated, v_has_created, v_has_account
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = v_t;

    IF NOT COALESCE(v_has_branch, false) THEN
      CONTINUE;
    END IF;

    IF COALESCE(v_has_updated, false) THEN
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS %I ON public.%I (branch_id, updated_at DESC, id)',
        'idx_' || v_t || '_branch_updated_desc', v_t
      );
    ELSIF COALESCE(v_has_created, false) THEN
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS %I ON public.%I (branch_id, created_at DESC, id)',
        'idx_' || v_t || '_branch_created_desc', v_t
      );
    ELSE
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS %I ON public.%I (branch_id)',
        'idx_' || v_t || '_branch_id', v_t
      );
    END IF;

    IF COALESCE(v_has_account, false) AND COALESCE(v_has_updated, false) THEN
      EXECUTE format(
        'CREATE INDEX IF NOT EXISTS %I ON public.%I (account_id, branch_id, updated_at DESC)',
        'idx_' || v_t || '_acc_branch_updated_desc', v_t
      );
    END IF;
  END LOOP;
END $$;

COMMIT;
