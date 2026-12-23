-- ============================================================================
-- Migration: 202612250001_auth_email_lookup_and_password_status.sql
-- Purpose:
--   1. Idempotently ensure public.accounts.password_set_at and
--      public.get_my_auth_password_status() exist (matching 202612220003).
--   2. Add a strictly service_role-only RPC admin_lookup_auth_email_state(text)
--      returning ONLY four booleans (exists, email_confirmed, has_password,
--      has_google) to replace the paginated listUsers scan on /api/auth/check-email
--      and distinguish passwordless OAuth accounts during /api/auth/login-resolve.
-- Forward-only, idempotent. Does NOT alter resolve_auth_context, existing tables,
-- indexes, triggers, or row-level security policies.
-- ============================================================================

BEGIN;

-- 1. Idempotently ensure audit/display column exists (matching 202612220003)
ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS password_set_at timestamptz;

-- 2. Idempotently ensure authenticated self-check RPC exists (matching 202612220003)
CREATE OR REPLACE FUNCTION public.get_my_auth_password_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_has_password boolean := false;
  v_providers jsonb := '[]'::jsonb;
  v_password_set_at timestamptz := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'authenticated', false,
      'has_password', false,
      'providers', '[]'::jsonb,
      'password_set_at', NULL
    );
  END IF;

  SELECT
    (u.encrypted_password IS NOT NULL AND btrim(u.encrypted_password) <> ''),
    COALESCE(u.raw_app_meta_data -> 'providers', '[]'::jsonb)
  INTO v_has_password, v_providers
  FROM auth.users u
  WHERE u.id = v_uid
  LIMIT 1;

  SELECT a.password_set_at
  INTO v_password_set_at
  FROM public.accounts a
  WHERE a.id = v_uid
  LIMIT 1;

  RETURN jsonb_build_object(
    'authenticated', true,
    'has_password', COALESCE(v_has_password, false),
    'providers', COALESCE(v_providers, '[]'::jsonb),
    'password_set_at', v_password_set_at
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.get_my_auth_password_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_auth_password_status() TO authenticated, service_role;

-- 3. Service-role-only email-state lookup RPC.
--    Returns strictly booleans — never user IDs, hashes, names, or tenant data.
--    Revoked from PUBLIC, anon, and authenticated callers.
CREATE OR REPLACE FUNCTION public.admin_lookup_auth_email_state(p_email text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public', 'auth', 'pg_temp'
AS $function$
DECLARE
  v_email text := lower(btrim(COALESCE(p_email, '')));
  v_uid uuid := NULL;
  v_email_confirmed boolean := false;
  v_has_password boolean := false;
  v_has_google boolean := false;
  v_providers jsonb := '[]'::jsonb;
  v_primary_provider text := '';
BEGIN
  IF v_email = '' THEN
    RETURN jsonb_build_object(
      'exists', false,
      'email_confirmed', false,
      'has_password', false,
      'has_google', false
    );
  END IF;

  SELECT
    u.id,
    (u.email_confirmed_at IS NOT NULL),
    (u.encrypted_password IS NOT NULL AND btrim(u.encrypted_password) <> ''),
    COALESCE(u.raw_app_meta_data -> 'providers', '[]'::jsonb),
    lower(btrim(COALESCE(u.raw_app_meta_data ->> 'provider', '')))
  INTO
    v_uid,
    v_email_confirmed,
    v_has_password,
    v_providers,
    v_primary_provider
  FROM auth.users u
  WHERE lower(u.email) = v_email
    AND u.deleted_at IS NULL
  ORDER BY u.created_at ASC
  LIMIT 1;

  IF v_uid IS NULL THEN
    RETURN jsonb_build_object(
      'exists', false,
      'email_confirmed', false,
      'has_password', false,
      'has_google', false
    );
  END IF;

  v_has_google := (
    v_primary_provider = 'google'
    OR (
      jsonb_typeof(v_providers) = 'array'
      AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(v_providers) AS p(val)
        WHERE lower(btrim(p.val)) = 'google'
      )
    )
    OR EXISTS (
      SELECT 1
      FROM auth.identities i
      WHERE i.user_id = v_uid
        AND lower(btrim(i.provider)) = 'google'
    )
  );

  RETURN jsonb_build_object(
    'exists', true,
    'email_confirmed', COALESCE(v_email_confirmed, false),
    'has_password', COALESCE(v_has_password, false),
    'has_google', COALESCE(v_has_google, false)
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_lookup_auth_email_state(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_lookup_auth_email_state(text) TO service_role;

COMMIT;
