-- ============================================================================
-- Migration: 202612200004_storage_and_realtime_parity.sql
-- Phase B (4/6):
--   1. Update search_path on every public function calling pgcrypto helpers
--      BEFORE attempting to relocate pgcrypto to the extensions schema.
--   2. Relocate pgcrypto & btree_gist into schema extensions ONLY when
--      extrelocatable = true (safe no-op otherwise).
--   3. Replace monolithic atrium_storage_branch_isolation with exact-UUID
--      per-command (SELECT/INSERT/UPDATE/DELETE) policies scoped by bucket_id,
--      keeping anon SELECT strictly on public bucket 'site-assets'.
--      (Bucket MIME/size limits are already enforced by 202612190002.)
--   4. Add CORE_REALTIME_BRANCH_TABLES + core operational tables to the
--      supabase_realtime publication safely (skipping missing/existing).
-- Forward-only, idempotent.
-- ============================================================================

BEGIN;

-- 1. Ensure extensions schema exists and update pgcrypto callers BEFORE relocation
CREATE SCHEMA IF NOT EXISTS extensions;

DO $$
DECLARE
  v_sig text;
BEGIN
  FOR v_sig IN
    SELECT format('public.%I(%s)', p.proname, pg_get_function_identity_arguments(p.oid))
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND p.prosrc ~* '\m(digest|gen_salt|crypt|gen_random_bytes|hmac|encrypt|decrypt)\s*\('
  LOOP
    EXECUTE format(
      'ALTER FUNCTION %s SET search_path TO ''public'', ''extensions'', ''pg_temp''',
      v_sig
    );
  END LOOP;
END $$;

-- 2. Relocate pgcrypto & btree_gist into extensions schema only if relocatable
DO $$
DECLARE
  v_ext text;
  v_reloc boolean;
  v_nsp text;
BEGIN
  FOREACH v_ext IN ARRAY ARRAY['pgcrypto', 'btree_gist'] LOOP
    SELECT e.extrelocatable, n.nspname
      INTO v_reloc, v_nsp
    FROM pg_extension e
    JOIN pg_namespace n ON n.oid = e.extnamespace
    WHERE e.extname = v_ext;

    IF FOUND AND v_nsp = 'public' AND COALESCE(v_reloc, false) = true THEN
      EXECUTE format('ALTER EXTENSION %I SET SCHEMA extensions', v_ext);
    ELSIF FOUND AND v_nsp = 'public' THEN
      RAISE NOTICE 'Extension % is not relocatable in this Postgres/Supabase build; left in public.', v_ext;
    END IF;
  END LOOP;
END $$;

-- 3. Harden storage.objects RLS: exact-UUID path regex, bucket_id scope,
--    per-command policies (SELECT/INSERT/UPDATE/DELETE), anon SELECT on site-assets only.
--    Canonical tenant storage path: {account_id}/{business_id}/{branch_id}/...
--    Legacy 3-segment branch path:  {bucket_prefix}/{business_id}/{branch_id}/...
--    We match EITHER exact account UUID in segment 1 OR exact business+branch UUIDs
--    in segments 2 & 3 verified via public.can_access_branch(br.id).
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "atrium_storage_branch_isolation" ON storage.objects;
    DROP POLICY IF EXISTS "atrium_storage_public_site_assets_select" ON storage.objects;
    DROP POLICY IF EXISTS "atrium_storage_tenant_select" ON storage.objects;
    DROP POLICY IF EXISTS "atrium_storage_tenant_insert" ON storage.objects;
    DROP POLICY IF EXISTS "atrium_storage_tenant_update" ON storage.objects;
    DROP POLICY IF EXISTS "atrium_storage_tenant_delete" ON storage.objects;

    -- Public raster assets: read-only for anon & authenticated
    CREATE POLICY "atrium_storage_public_site_assets_select" ON storage.objects
      FOR SELECT TO anon, authenticated
      USING (bucket_id = 'site-assets');

    -- Authenticated tenant SELECT across Atrium buckets
    CREATE POLICY "atrium_storage_tenant_select" ON storage.objects
      FOR SELECT TO authenticated
      USING (
        bucket_id IN (
          'site-assets',
          'legal-vault',
          'logistics-pod',
          'btp-site-photos',
          'expense-receipts',
          'bat-deliverables',
          'platform-attachments'
        )
        AND (
          (
            split_part(name, '/', 1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            AND split_part(name, '/', 1)::uuid = (SELECT public.get_auth_account_id())
          )
          OR EXISTS (
            SELECT 1 FROM public.branches br
            WHERE split_part(name, '/', 2) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              AND split_part(name, '/', 3) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              AND br.business_id = split_part(name, '/', 2)::uuid
              AND br.id = split_part(name, '/', 3)::uuid
              AND (SELECT public.can_access_branch(br.id))
          )
        )
      );

    -- Authenticated tenant INSERT
    CREATE POLICY "atrium_storage_tenant_insert" ON storage.objects
      FOR INSERT TO authenticated
      WITH CHECK (
        bucket_id IN (
          'site-assets',
          'legal-vault',
          'logistics-pod',
          'btp-site-photos',
          'expense-receipts',
          'bat-deliverables',
          'platform-attachments'
        )
        AND (
          (
            split_part(name, '/', 1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            AND split_part(name, '/', 1)::uuid = (SELECT public.get_auth_account_id())
          )
          OR EXISTS (
            SELECT 1 FROM public.branches br
            WHERE split_part(name, '/', 2) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              AND split_part(name, '/', 3) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              AND br.business_id = split_part(name, '/', 2)::uuid
              AND br.id = split_part(name, '/', 3)::uuid
              AND (SELECT public.can_access_branch(br.id))
          )
        )
      );

    -- Authenticated tenant UPDATE
    CREATE POLICY "atrium_storage_tenant_update" ON storage.objects
      FOR UPDATE TO authenticated
      USING (
        bucket_id IN (
          'site-assets',
          'legal-vault',
          'logistics-pod',
          'btp-site-photos',
          'expense-receipts',
          'bat-deliverables',
          'platform-attachments'
        )
        AND (
          (
            split_part(name, '/', 1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            AND split_part(name, '/', 1)::uuid = (SELECT public.get_auth_account_id())
          )
          OR EXISTS (
            SELECT 1 FROM public.branches br
            WHERE split_part(name, '/', 2) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              AND split_part(name, '/', 3) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              AND br.business_id = split_part(name, '/', 2)::uuid
              AND br.id = split_part(name, '/', 3)::uuid
              AND (SELECT public.can_access_branch(br.id))
          )
        )
      )
      WITH CHECK (
        bucket_id IN (
          'site-assets',
          'legal-vault',
          'logistics-pod',
          'btp-site-photos',
          'expense-receipts',
          'bat-deliverables',
          'platform-attachments'
        )
        AND (
          (
            split_part(name, '/', 1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            AND split_part(name, '/', 1)::uuid = (SELECT public.get_auth_account_id())
          )
          OR EXISTS (
            SELECT 1 FROM public.branches br
            WHERE split_part(name, '/', 2) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              AND split_part(name, '/', 3) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              AND br.business_id = split_part(name, '/', 2)::uuid
              AND br.id = split_part(name, '/', 3)::uuid
              AND (SELECT public.can_access_branch(br.id))
          )
        )
      );

    -- Authenticated tenant DELETE
    CREATE POLICY "atrium_storage_tenant_delete" ON storage.objects
      FOR DELETE TO authenticated
      USING (
        bucket_id IN (
          'site-assets',
          'legal-vault',
          'logistics-pod',
          'btp-site-photos',
          'expense-receipts',
          'bat-deliverables',
          'platform-attachments'
        )
        AND (
          (
            split_part(name, '/', 1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
            AND split_part(name, '/', 1)::uuid = (SELECT public.get_auth_account_id())
          )
          OR EXISTS (
            SELECT 1 FROM public.branches br
            WHERE split_part(name, '/', 2) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              AND split_part(name, '/', 3) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
              AND br.business_id = split_part(name, '/', 2)::uuid
              AND br.id = split_part(name, '/', 3)::uuid
              AND (SELECT public.can_access_branch(br.id))
          )
        )
      );
  END IF;
END $$;

-- 4. Realtime publication parity (CORE_REALTIME_BRANCH_TABLES + core operational tables)
DO $$
DECLARE
  v_t text;
  v_tables text[] := ARRAY[
    'staff',
    'staff_attendance_logs',
    'staff_salary_advances',
    'staff_payroll_runs',
    'staff_payroll_slips',
    'devices',
    'businesses',
    'branches',
    'gym_members',
    'gym_check_ins',
    'crm_parties',
    'appointments',
    'pos_orders',
    'pos_floor_tables'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_t IN ARRAY v_tables LOOP
      IF to_regclass(format('public.%I', v_t)) IS NOT NULL
         AND NOT EXISTS (
           SELECT 1
           FROM pg_publication_tables
           WHERE pubname = 'supabase_realtime'
             AND schemaname = 'public'
             AND tablename = v_t
         ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_t);
      END IF;
    END LOOP;
  END IF;
END $$;

COMMIT;
