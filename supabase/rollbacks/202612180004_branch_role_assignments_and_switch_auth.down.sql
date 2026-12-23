-- Rollback for 202612180004_branch_role_assignments_and_switch_auth.sql
-- Removes optional role columns and drops the parameterized resolve_auth_context overload.

DROP FUNCTION IF EXISTS public.resolve_auth_context(uuid);

ALTER TABLE public.staff_branch_assignments
  DROP COLUMN IF EXISTS role;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'regional_branch_assignments'
  ) THEN
    ALTER TABLE public.regional_branch_assignments
      DROP COLUMN IF EXISTS role;
  END IF;
END $$;
