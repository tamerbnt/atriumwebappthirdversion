-- ============================================================================
-- Migration: 202612200005_rls_per_op_branch_isolation_and_initplan.sql
-- Phase B (5/6):
--   1. Drop redundant direct INSERT policy on reward_ledger_entries
--      (writes already revoked in 202612200002; RPCs own ledger mutations).
--   2. Replace blanket FOR ALL catch-all policies on high-value operational
--      tables with per-command (SELECT/INSERT/UPDATE/DELETE) InitPlan policies
--      enforcing branch isolation while preserving shared (branch_id IS NULL)
--      rows and owner/admin account-wide visibility (including inactive/archived
--      branches).
--   3. Guard FORCE ROW LEVEL SECURITY on high-sensitivity tenant tables so it
--      is enabled ONLY when the table owner role bypasses RLS or is superuser.
-- Forward-only, idempotent.
-- ============================================================================

BEGIN;

-- 1. Defense in depth: drop direct INSERT policy on reward_ledger_entries
DO $$
BEGIN
  IF to_regclass('public.reward_ledger_entries') IS NOT NULL THEN
    DROP POLICY IF EXISTS reward_ledger_tenant_insert ON public.reward_ledger_entries;
  END IF;
END $$;

-- 2. Replace FOR ALL catch-all policies with per-command InitPlan branch-aware policies
--    on high-value multi-branch operational tables.
DO $$
DECLARE
  v_t text;
  v_pol record;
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

    IF NOT COALESCE(v_has_account, false) THEN
      CONTINUE;
    END IF;

    IF COALESCE(v_has_branch, false) THEN
      v_read_expr :=
        'account_id = (SELECT public.get_auth_account_id()) AND ('
        || 'branch_id IS NULL '
        || 'OR (SELECT public.is_tenant_owner()) '
        || 'OR (SELECT public.can_access_branch(branch_id))'
        || ') OR (SELECT public.is_platform_admin())';
      v_write_expr :=
        'account_id = (SELECT public.get_auth_account_id()) AND ('
        || 'branch_id IS NULL '
        || 'OR (SELECT public.is_tenant_owner()) '
        || 'OR (SELECT public.can_access_branch(branch_id))'
        || ')';
    ELSE
      v_read_expr :=
        'account_id = (SELECT public.get_auth_account_id()) OR (SELECT public.is_platform_admin())';
      v_write_expr :=
        'account_id = (SELECT public.get_auth_account_id())';
    END IF;

    -- Drop any blanket FOR ALL policies so per-command policies govern cleanly
    FOR v_pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = v_t
        AND cmd = 'ALL'
        AND policyname NOT IN (
          v_t || '_select_isolated',
          v_t || '_insert_isolated',
          v_t || '_update_isolated',
          v_t || '_delete_isolated'
        )
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_pol.policyname, v_t);
    END LOOP;

    -- Skip tables that already have custom non-ALL policies we didn't generate
    -- (always replace our own idempotently)
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);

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

-- 3. Guarded FORCE ROW LEVEL SECURITY on high-sensitivity tenant tables
--    (applied ONLY if the table owner role has rolbypassrls or rolsuper so
--    SECURITY DEFINER functions and service_role never self-lock).
DO $$
DECLARE
  v_t text;
  v_can_force boolean := false;
  v_sensitive text[] := ARRAY[
    'immutable_audit_logs',
    'security_workspace_policies',
    'email_connections',
    'email_owner_settings',
    'journal_entries',
    'journal_lines',
    'staff_payroll_runs',
    'staff_payroll_slips'
  ];
BEGIN
  FOREACH v_t IN ARRAY v_sensitive LOOP
    IF to_regclass(format('public.%I', v_t)) IS NULL THEN
      CONTINUE;
    END IF;

    SELECT (r.rolsuper OR r.rolbypassrls)
      INTO v_can_force
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_roles r ON r.oid = c.relowner
    WHERE n.nspname = 'public'
      AND c.relname = v_t;

    IF COALESCE(v_can_force, false) THEN
      EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', v_t);
    ELSE
      RAISE NOTICE 'Skipped FORCE ROW LEVEL SECURITY on public.%: owner role lacks BYPASSRLS/SUPERUSER.', v_t;
    END IF;
  END LOOP;
END $$;

COMMIT;
