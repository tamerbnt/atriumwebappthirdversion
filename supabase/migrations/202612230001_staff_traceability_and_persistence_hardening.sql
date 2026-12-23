-- Forward-only migration: Staff traceability envelope, onboard_owner_account staff_id return,
-- pos_products missing columns, and crash-guarded trigger attachment on uniform business tables.
-- Note: Preserves existing tables created in 202612180001..202612220004 (subscription_events,
-- user_preferences, onboarding_responses, staff profile/access columns) and intentionally skips
-- legacy unused tables (products, sales), auth/security tables (staff_invites, staff_pin_lockouts),
-- and non-uniform tables (staff, devices, members_directory, platform_approval_rules,
-- security_workspace_policies, staff_module_permissions, registrations, registration_requests).

BEGIN;

-- 1. Backfill updated_by_staff_id on INSERT inside public.fn_enforce_traceability_envelope()
CREATE OR REPLACE FUNCTION public.fn_enforce_traceability_envelope()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_business_id uuid;
  v_account_id  uuid;
  v_staff_id    uuid;
BEGIN
  IF NEW.branch_id IS NOT NULL THEN
    SELECT b.business_id, b.account_id
      INTO v_business_id, v_account_id
    FROM public.branches b
    WHERE b.id = NEW.branch_id
    LIMIT 1;

    IF v_business_id IS NOT NULL THEN
      NEW.business_id := COALESCE(NEW.business_id, v_business_id);
    END IF;
    IF v_account_id IS NOT NULL THEN
      NEW.account_id := COALESCE(NEW.account_id, v_account_id);
    END IF;
  END IF;

  NEW.account_id := COALESCE(NEW.account_id, public.get_auth_account_id());
  v_staff_id := public.get_auth_staff_id();

  IF TG_OP = 'INSERT' THEN
    NEW.staff_id := COALESCE(NEW.staff_id, v_staff_id);
    NEW.updated_by_staff_id := COALESCE(NEW.updated_by_staff_id, v_staff_id, NEW.staff_id);
    NEW.created_at := COALESCE(NEW.created_at, now());
    NEW.updated_at := COALESCE(NEW.updated_at, now());
  ELSE
    NEW.updated_by_staff_id := COALESCE(NEW.updated_by_staff_id, v_staff_id, NEW.staff_id);
    NEW.updated_at := now();
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_enforce_traceability_envelope() FROM PUBLIC, anon;

-- 2. Return authoritative staff_id from public.onboard_owner_account() while preserving
--    the exact signature and free-trial/voucher logic from 202612220001.
CREATE OR REPLACE FUNCTION public.onboard_owner_account(
  p_owner_id uuid,
  p_full_name text,
  p_email text,
  p_business_name text,
  p_branch_name text,
  p_category text DEFAULT 'membership_session'::text,
  p_device_label text DEFAULT 'Web Terminal'::text,
  p_voucher_code text DEFAULT NULL::text,
  p_modules jsonb DEFAULT NULL::jsonb,
  p_plan_code text DEFAULT 'free_web'::text,
  p_billing_cycle text DEFAULT 'trial'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
  v_now timestamptz := now();
  v_uid uuid := auth.uid();
  v_caller_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_account_id uuid;
  v_business_id uuid;
  v_branch_id uuid;
  v_staff_id uuid;
  v_plan record;
  v_free_plan record;
  v_has_voucher boolean := (p_voucher_code IS NOT NULL AND trim(p_voucher_code) <> '');
  v_cycle text := lower(trim(COALESCE(p_billing_cycle, 'trial')));
  v_status text := 'trialing';
  v_trial_ends timestamptz := NULL;
  v_voucher_res jsonb;
BEGIN
  IF v_caller_role <> 'service_role' THEN
    IF v_uid IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'UNAUTHENTICATED');
    END IF;
    v_account_id := v_uid;
  ELSE
    v_account_id := COALESCE(p_owner_id, gen_random_uuid());
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.staff s
     WHERE s.auth_user_id = v_account_id
       AND s.deleted_at IS NULL
       AND lower(s.role) <> 'owner'
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'STAFF_ACCOUNT_ALREADY_LINKED');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || v_account_id::text));

  SELECT * INTO v_free_plan
    FROM public.subscription_plans
   WHERE is_active = true AND (is_free_tier = true OR code = 'free_web')
   ORDER BY sort_order ASC
   LIMIT 1;

  SELECT * INTO v_plan
    FROM public.subscription_plans
   WHERE is_active = true AND code = lower(trim(COALESCE(p_plan_code, 'free_web')))
   LIMIT 1;

  IF NOT FOUND THEN
    v_plan := v_free_plan;
  END IF;

  IF NOT COALESCE(v_plan.is_free_tier, false) AND NOT v_has_voucher THEN
    RAISE EXCEPTION 'LICENSE_KEY_REQUIRED: A valid license key is required to activate a paid plan.'
      USING ERRCODE = 'P0001';
  END IF;

  -- Bootstrap account subscription with Free 14-day trial before optional voucher redemption
  v_status := 'trialing';
  v_cycle := 'trial';
  v_trial_ends := v_now + make_interval(days => GREATEST(1, COALESCE(v_free_plan.default_trial_days, 14)));

  INSERT INTO public.accounts (id, full_name, email, is_active)
  VALUES (v_account_id, trim(p_full_name), lower(trim(p_email)), true)
  ON CONFLICT (id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        email = EXCLUDED.email,
        updated_at = v_now;

  INSERT INTO public.account_subscriptions (
    account_id, plan_id, status, billing_cycle, is_lifetime,
    trial_started_at, trial_ends_at, last_verified_at
  ) VALUES (
    v_account_id, v_free_plan.id, v_status, v_cycle, false,
    v_now, v_trial_ends, v_now
  )
  ON CONFLICT (account_id) DO NOTHING;

  INSERT INTO public.businesses (account_id, name, display_name, category)
  VALUES (v_account_id, trim(p_business_name), trim(p_business_name), p_category)
  RETURNING id INTO v_business_id;

  INSERT INTO public.branches (account_id, business_id, name, code, is_main_branch, operational_status)
  VALUES (v_account_id, v_business_id, trim(p_branch_name), 'MAIN-01', true, 'active')
  RETURNING id INTO v_branch_id;

  INSERT INTO public.staff (account_id, business_id, branch_id, auth_user_id, full_name, email, role, is_active, status)
  VALUES (v_account_id, v_business_id, v_branch_id, v_account_id, trim(p_full_name), lower(trim(p_email)), 'owner', true, 'active')
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_staff_id;

  IF v_staff_id IS NULL THEN
    SELECT s.id INTO v_staff_id
      FROM public.staff s
     WHERE s.auth_user_id = v_account_id
       AND s.deleted_at IS NULL
     ORDER BY s.created_at ASC
     LIMIT 1;
  END IF;

  INSERT INTO public.subscription_events (
    account_id, actor_user_id, source, event_type,
    to_plan_id, to_status, billing_cycle, period_start, period_end, idempotency_key
  ) VALUES (
    v_account_id, v_uid, 'onboarding', 'trial_started',
    v_free_plan.id, v_status, v_cycle, v_now, v_trial_ends,
    'onboard:' || v_account_id::text
  ) ON CONFLICT (idempotency_key) DO NOTHING;

  IF v_has_voucher THEN
    v_voucher_res := public.redeem_license_voucher(
      v_account_id,
      p_voucher_code,
      'onboard_voucher:' || v_account_id::text
    );
    IF NOT COALESCE((v_voucher_res->>'success')::boolean, false) THEN
      RAISE EXCEPTION 'ONBOARD_VOUCHER_INVALID: %', COALESCE(v_voucher_res->>'message', 'Invalid voucher')
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'account_id', v_account_id,
    'business_id', v_business_id,
    'branch_id', v_branch_id,
    'staff_id', v_staff_id,
    'effective_subscription', public.get_effective_subscription(v_account_id, p_category),
    'server_now', v_now
  );
END;
$function$;

-- 3. Add the 4 missing extended columns on public.pos_products (idempotent)
ALTER TABLE public.pos_products
  ADD COLUMN IF NOT EXISTS is_weighted boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS plu_code text,
  ADD COLUMN IF NOT EXISTS unit text DEFAULT 'pcs',
  ADD COLUMN IF NOT EXISTS expiry_date date;

-- 4. Add updated_by_staff_id and attach fn_enforce_traceability_envelope() on the 93 active
--    uniform untraced business tables, verifying all 7 required columns exist before creating
--    each trigger.
DO $$
DECLARE
  v_table text;
  v_col_count integer;
  v_trigger_name text;
  v_uniform_tables text[] := ARRAY[
    'agri_herd_health_events',
    'agri_irrigation_schedules',
    'agri_stock_movements',
    'agri_trade_batches',
    'analytics_funnel_events',
    'appointments',
    'btp_avenants',
    'btp_bank_guarantees',
    'btp_concrete_pours',
    'btp_daily_worker_payrolls',
    'btp_material_requisitions',
    'btp_planning_tasks',
    'btp_quick_quotes',
    'btp_tenders',
    'card_scan_logs',
    'edu_driving_logs',
    'edu_k12_services',
    'edu_parent_communications',
    'edu_vacataire_logs',
    'freelance_auto_entrepreneur_configs',
    'freelance_client_contracts',
    'freelance_contract_templates',
    'freelance_photo_shoots',
    'freelance_translation_registers',
    'garage_cash_closures',
    'garage_detailing_packages',
    'garage_flat_rate_labor',
    'garage_inspection_pvs',
    'garage_insurance_claims',
    'garage_tech_commissions',
    'garage_technician_time_logs',
    'garage_tire_storage',
    'import_column_mappings',
    'import_jobs',
    'legal_arbitration_timelines',
    'legal_bailiff_acts',
    'legal_client_ledgers',
    'legal_daily_closures',
    'legal_doc_templates',
    'legal_escrow_accounts',
    'legal_holiday_calendars',
    'logistics_carrier_integrations',
    'logistics_cold_chain_logs',
    'logistics_customs_dossiers',
    'logistics_delivery_pods',
    'logistics_driver_payouts',
    'logistics_freight_waybills',
    'logistics_merchant_fee_invoices',
    'logistics_moving_quotes',
    'logistics_towing_dispatches',
    'logistics_vehicle_logs',
    'medical_cash_closures',
    'medical_ngap_acts',
    'mfg_alerts',
    'mfg_cutting_plans',
    'mfg_finished_goods',
    'mfg_machine_maintenance',
    'mfg_ncr_records',
    'mfg_piece_rate_entries',
    'notification_prefs',
    'notifications',
    'payroll_records',
    'pm_client_portal_reviews',
    'pm_timesheets',
    'pos_cash_movements',
    'pos_cash_sessions',
    'pos_customer_credit_entries',
    'pos_floor_tables',
    'pos_kitchen_orders',
    'pos_optical_prescriptions',
    'pos_z_reports',
    're_agent_commissions',
    're_dev_lots',
    're_dev_programs',
    're_maintenance_tickets',
    're_student_beds',
    're_syndic_assemblies',
    're_syndic_buildings',
    're_syndic_fund_calls',
    're_vacation_stays',
    'regional_branch_assignments',
    'rental_asset_check_logs',
    'rental_contract_templates',
    'rental_coworking_subscriptions',
    'rental_pricing_rules',
    'reward_events',
    'reward_ledger_entries',
    'reward_redemptions',
    'task_assignees',
    'task_comments',
    'trading_delivery_rounds',
    'trading_price_lists',
    'trading_rep_commissions'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_uniform_tables LOOP
    IF to_regclass('public.' || v_table) IS NULL THEN
      RAISE NOTICE 'Skipping missing table public.%', v_table;
      CONTINUE;
    END IF;

    EXECUTE format(
      'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS updated_by_staff_id uuid',
      v_table
    );

    SELECT count(*) INTO v_col_count
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = v_table
      AND column_name IN (
        'account_id',
        'business_id',
        'branch_id',
        'staff_id',
        'updated_by_staff_id',
        'created_at',
        'updated_at'
      );

    IF v_col_count < 7 THEN
      RAISE EXCEPTION 'Refusing to attach fn_enforce_traceability_envelope() on public.%: expected 7 required columns, found %', v_table, v_col_count;
    END IF;

    v_trigger_name := 'trg_' || v_table || '_traceability';
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', v_trigger_name, v_table);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_traceability_envelope()',
      v_trigger_name,
      v_table
    );
  END LOOP;
END $$;

-- 5. Core tables missing staff_id and updated_by_staff_id: add both columns, verify all 7
--    required columns exist, then attach fn_enforce_traceability_envelope().
DO $$
DECLARE
  v_table text;
  v_col_count integer;
  v_trigger_name text;
  v_core_tables text[] := ARRAY[
    'unified_documents',
    'unified_payments',
    'crm_parties',
    'tasks'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_core_tables LOOP
    IF to_regclass('public.' || v_table) IS NULL THEN
      RAISE NOTICE 'Skipping missing core table public.%', v_table;
      CONTINUE;
    END IF;

    EXECUTE format(
      'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS staff_id uuid, ADD COLUMN IF NOT EXISTS updated_by_staff_id uuid',
      v_table
    );

    SELECT count(*) INTO v_col_count
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = v_table
      AND column_name IN (
        'account_id',
        'business_id',
        'branch_id',
        'staff_id',
        'updated_by_staff_id',
        'created_at',
        'updated_at'
      );

    IF v_col_count < 7 THEN
      RAISE EXCEPTION 'Refusing to attach fn_enforce_traceability_envelope() on public.%: expected 7 required columns, found %', v_table, v_col_count;
    END IF;

    v_trigger_name := 'trg_' || v_table || '_traceability';
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', v_trigger_name, v_table);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_traceability_envelope()',
      v_trigger_name,
      v_table
    );
  END LOOP;
END $$;

-- 6. Dedicated minimal staff-only trigger for public.sale_items (does not touch business_id,
--    branch_id, or updated_at which do not exist on public.sale_items).
DO $$
BEGIN
  IF to_regclass('public.sale_items') IS NOT NULL THEN
    ALTER TABLE public.sale_items
      ADD COLUMN IF NOT EXISTS staff_id uuid,
      ADD COLUMN IF NOT EXISTS updated_by_staff_id uuid;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_enforce_sale_items_staff_trace()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_staff_id uuid;
BEGIN
  v_staff_id := public.get_auth_staff_id();
  IF TG_OP = 'INSERT' THEN
    NEW.staff_id := COALESCE(NEW.staff_id, v_staff_id);
    NEW.updated_by_staff_id := COALESCE(NEW.updated_by_staff_id, v_staff_id, NEW.staff_id);
  ELSE
    NEW.updated_by_staff_id := COALESCE(NEW.updated_by_staff_id, v_staff_id, NEW.staff_id);
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_enforce_sale_items_staff_trace() FROM PUBLIC, anon;

DO $$
BEGIN
  IF to_regclass('public.sale_items') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_sale_items_staff_trace ON public.sale_items;
    CREATE TRIGGER trg_sale_items_staff_trace
      BEFORE INSERT OR UPDATE ON public.sale_items
      FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_sale_items_staff_trace();
  END IF;
END $$;

COMMIT;
