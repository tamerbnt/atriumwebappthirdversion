-- Rollback for 202612200004_storage_and_realtime_parity.sql

BEGIN;

DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "atrium_storage_public_site_assets_select" ON storage.objects;
    DROP POLICY IF EXISTS "atrium_storage_tenant_select" ON storage.objects;
    DROP POLICY IF EXISTS "atrium_storage_tenant_insert" ON storage.objects;
    DROP POLICY IF EXISTS "atrium_storage_tenant_update" ON storage.objects;
    DROP POLICY IF EXISTS "atrium_storage_tenant_delete" ON storage.objects;

    -- Restore legacy policy from 202612070001_squashed_baseline.sql
    CREATE POLICY "atrium_storage_branch_isolation" ON storage.objects
      FOR ALL TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.branches br
          WHERE CASE
            WHEN split_part(name, '/', 2) ~ '^[0-9a-fA-F-]{36}$' AND split_part(name, '/', 3) ~ '^[0-9a-fA-F-]{36}$'
              THEN br.business_id = split_part(name, '/', 2)::uuid
                AND br.id::text = split_part(name, '/', 3)
                AND public.can_access_branch(br.id)
            ELSE false
          END
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.branches br
          WHERE CASE
            WHEN split_part(name, '/', 2) ~ '^[0-9a-fA-F-]{36}$' AND split_part(name, '/', 3) ~ '^[0-9a-fA-F-]{36}$'
              THEN br.business_id = split_part(name, '/', 2)::uuid
                AND br.id::text = split_part(name, '/', 3)
                AND public.can_access_branch(br.id)
            ELSE false
          END
        )
      );
  END IF;
END $$;

-- NOTE: Relocated extensions (pgcrypto, btree_gist) remain accessible via
-- search_path TO 'public', 'extensions', 'pg_temp'. Move back to public only
-- if required by a legacy external tool.

COMMIT;
