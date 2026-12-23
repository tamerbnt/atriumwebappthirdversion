-- Rollback for 202612180006_login_multi_branch_spaces.sql
-- Re-applies the previous resolve_auth_context(uuid) definition from 202612180004.
-- (See 202612180004_branch_role_assignments_and_switch_auth.sql to restore prior body.)

DROP INDEX IF EXISTS public.idx_staff_branch_assignments_staff_active;
