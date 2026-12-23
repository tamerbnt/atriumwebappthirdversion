-- Rollback for 202612200005_rls_per_op_branch_isolation_and_initplan.sql

BEGIN;

DO $$
DECLARE
  v_t text;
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
    IF to_regclass(format('public.%I', v_t)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I NO FORCE ROW LEVEL SECURITY', v_t);
    END IF;
  END LOOP;
END $$;

-- Restore baseline account-scoped FOR ALL policies on affected operational tables
DO $$
DECLARE
  v_t text;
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

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_t || '_select_isolated', v_t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_t || '_insert_isolated', v_t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_t || '_update_isolated', v_t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_t || '_delete_isolated', v_t);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (account_id = public.get_auth_account_id()) WITH CHECK (account_id = public.get_auth_account_id())',
      v_t || '_tenant_isolation', v_t
    );
  END LOOP;
END $$;

COMMIT;
