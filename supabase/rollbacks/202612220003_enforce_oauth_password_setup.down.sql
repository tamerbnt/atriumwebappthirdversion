-- Rollback for 202612220003_enforce_oauth_password_setup.sql
-- Removes get_my_auth_password_status() RPC.
-- Leaves accounts.password_set_at intact (nullable metadata column) to avoid data loss.
-- Re-run 202612180006_login_multi_branch_spaces.sql if you also need to remove
-- has_password from resolve_auth_context().

BEGIN;

DROP FUNCTION IF EXISTS public.get_my_auth_password_status();

COMMIT;
