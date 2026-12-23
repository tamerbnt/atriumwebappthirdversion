-- ============================================================================
-- Rollback: 202612250001_auth_email_lookup_and_password_status.down.sql
-- Purpose: Removes only public.admin_lookup_auth_email_state(text).
--          Leaves earlier migrations' columns and functions intact.
--          App code falls back automatically without downtime.
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.admin_lookup_auth_email_state(text);

COMMIT;
