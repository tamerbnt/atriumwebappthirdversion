-- Atrium Persistent Rate Limits & Lockouts Migration (2026-12-19)
-- Extends public.server_security_rate_limits with atomic Postgres RPCs
-- restricted exclusively to service_role for multi-instance consistency.

CREATE TABLE IF NOT EXISTS public.server_security_rate_limits (
  scope_key text PRIMARY KEY,
  failures integer NOT NULL DEFAULT 0,
  locked_until timestamptz NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.server_security_rate_limits
  ADD COLUMN IF NOT EXISTS window_reset_at timestamptz NULL;

ALTER TABLE public.server_security_rate_limits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.server_security_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.server_security_rate_limits TO service_role;

CREATE INDEX IF NOT EXISTS idx_server_security_rate_limits_window_reset_at
  ON public.server_security_rate_limits (window_reset_at)
  WHERE window_reset_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.check_and_increment_rate_limit(
  p_scope_key text,
  p_max_requests integer,
  p_window_seconds integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_window interval := make_interval(secs => GREATEST(1, COALESCE(p_window_seconds, 60)));
  v_max integer := GREATEST(1, COALESCE(p_max_requests, 60));
  v_count integer;
  v_reset timestamptz;
  v_retry integer := 0;
  v_allowed boolean;
BEGIN
  IF p_scope_key IS NULL OR BTRIM(p_scope_key) = '' THEN
    RETURN jsonb_build_object('allowed', true, 'count', 1, 'retryAfterSec', 0);
  END IF;

  INSERT INTO public.server_security_rate_limits AS r (scope_key, failures, window_reset_at, locked_until, updated_at)
  VALUES (LEFT(p_scope_key, 256), 1, v_now + v_window, NULL, v_now)
  ON CONFLICT (scope_key) DO UPDATE SET
    failures = CASE
      WHEN r.window_reset_at IS NULL OR r.window_reset_at <= v_now THEN 1
      ELSE r.failures + 1
    END,
    window_reset_at = CASE
      WHEN r.window_reset_at IS NULL OR r.window_reset_at <= v_now THEN v_now + v_window
      ELSE r.window_reset_at
    END,
    updated_at = v_now
  RETURNING failures, window_reset_at INTO v_count, v_reset;

  v_allowed := v_count <= v_max;
  IF NOT v_allowed THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_reset - v_now)))::integer);
  END IF;

  RETURN jsonb_build_object(
    'allowed', v_allowed,
    'count', v_count,
    'retryAfterSec', v_retry
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_rate_limit_lock_status(
  p_scope_key text,
  p_max_attempts integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_max integer := GREATEST(1, COALESCE(p_max_attempts, 5));
  v_row public.server_security_rate_limits%ROWTYPE;
BEGIN
  IF p_scope_key IS NULL OR BTRIM(p_scope_key) = '' THEN
    RETURN jsonb_build_object('locked', false, 'failedAttempts', 0, 'remainingAttempts', v_max, 'retryAfterSeconds', 0);
  END IF;

  SELECT *
    INTO v_row
    FROM public.server_security_rate_limits
   WHERE scope_key = LEFT(p_scope_key, 256);

  IF NOT FOUND THEN
    RETURN jsonb_build_object('locked', false, 'failedAttempts', 0, 'remainingAttempts', v_max, 'retryAfterSeconds', 0);
  END IF;

  IF v_row.locked_until IS NOT NULL AND v_row.locked_until > v_now THEN
    RETURN jsonb_build_object(
      'locked', true,
      'failedAttempts', v_row.failures,
      'remainingAttempts', 0,
      'retryAfterSeconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_row.locked_until - v_now)))::integer)
    );
  END IF;

  IF v_row.locked_until IS NOT NULL AND v_row.locked_until <= v_now THEN
    DELETE FROM public.server_security_rate_limits WHERE scope_key = LEFT(p_scope_key, 256);
    RETURN jsonb_build_object('locked', false, 'failedAttempts', 0, 'remainingAttempts', v_max, 'retryAfterSeconds', 0);
  END IF;

  RETURN jsonb_build_object(
    'locked', false,
    'failedAttempts', GREATEST(0, v_row.failures),
    'remainingAttempts', GREATEST(0, v_max - GREATEST(0, v_row.failures)),
    'retryAfterSeconds', 0
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_rate_limit_lock_failure(
  p_scope_key text,
  p_max_attempts integer,
  p_lockout_seconds integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_max integer := GREATEST(1, COALESCE(p_max_attempts, 5));
  v_lock_interval interval := make_interval(secs => GREATEST(1, COALESCE(p_lockout_seconds, 300)));
  v_failures integer;
  v_locked_until timestamptz;
BEGIN
  IF p_scope_key IS NULL OR BTRIM(p_scope_key) = '' THEN
    RETURN jsonb_build_object('locked', false, 'failedAttempts', 0, 'remainingAttempts', v_max, 'retryAfterSeconds', 0);
  END IF;

  INSERT INTO public.server_security_rate_limits AS r (scope_key, failures, locked_until, window_reset_at, updated_at)
  VALUES (
    LEFT(p_scope_key, 256),
    1,
    CASE WHEN 1 >= v_max THEN v_now + v_lock_interval ELSE NULL END,
    NULL,
    v_now
  )
  ON CONFLICT (scope_key) DO UPDATE SET
    failures = CASE
      WHEN r.locked_until IS NOT NULL AND r.locked_until <= v_now THEN 1
      ELSE r.failures + 1
    END,
    locked_until = CASE
      WHEN r.locked_until IS NOT NULL AND r.locked_until > v_now THEN r.locked_until
      WHEN (CASE WHEN r.locked_until IS NOT NULL AND r.locked_until <= v_now THEN 1 ELSE r.failures + 1 END) >= v_max
        THEN v_now + v_lock_interval
      ELSE NULL
    END,
    updated_at = v_now
  RETURNING failures, locked_until INTO v_failures, v_locked_until;

  IF v_locked_until IS NOT NULL AND v_locked_until > v_now THEN
    RETURN jsonb_build_object(
      'locked', true,
      'failedAttempts', v_failures,
      'remainingAttempts', 0,
      'retryAfterSeconds', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_locked_until - v_now)))::integer)
    );
  END IF;

  RETURN jsonb_build_object(
    'locked', false,
    'failedAttempts', v_failures,
    'remainingAttempts', GREATEST(0, v_max - v_failures),
    'retryAfterSeconds', 0
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_replay_nonce(
  p_scope_key text,
  p_ttl_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_ttl interval := make_interval(secs => GREATEST(10, COALESCE(p_ttl_seconds, 300)));
  v_claimed integer;
BEGIN
  IF p_scope_key IS NULL OR BTRIM(p_scope_key) = '' THEN
    RETURN false;
  END IF;

  -- Upsert only when missing or previously expired; return 0 rows on active duplicate
  INSERT INTO public.server_security_rate_limits AS r (scope_key, failures, window_reset_at, locked_until, updated_at)
  VALUES (LEFT(p_scope_key, 256), 1, v_now + v_ttl, NULL, v_now)
  ON CONFLICT (scope_key) DO UPDATE SET
    failures = 1,
    window_reset_at = v_now + v_ttl,
    updated_at = v_now
  WHERE r.window_reset_at IS NULL OR r.window_reset_at <= v_now
  RETURNING 1 INTO v_claimed;

  RETURN COALESCE(v_claimed, 0) = 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_cooldown_active(
  p_scope_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_reset timestamptz;
BEGIN
  IF p_scope_key IS NULL OR BTRIM(p_scope_key) = '' THEN
    RETURN jsonb_build_object('allowed', true, 'retryAfterSec', 0);
  END IF;

  SELECT window_reset_at
    INTO v_reset
    FROM public.server_security_rate_limits
   WHERE scope_key = LEFT(p_scope_key, 256);

  IF FOUND AND v_reset IS NOT NULL AND v_reset > v_now THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'retryAfterSec', GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_reset - v_now)))::integer)
    );
  END IF;

  RETURN jsonb_build_object('allowed', true, 'retryAfterSec', 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_cooldown_scope(
  p_scope_key text,
  p_cooldown_seconds integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_interval interval := make_interval(secs => GREATEST(1, COALESCE(p_cooldown_seconds, 60)));
BEGIN
  IF p_scope_key IS NULL OR BTRIM(p_scope_key) = '' THEN
    RETURN;
  END IF;

  INSERT INTO public.server_security_rate_limits (scope_key, failures, window_reset_at, locked_until, updated_at)
  VALUES (LEFT(p_scope_key, 256), 1, v_now + v_interval, NULL, v_now)
  ON CONFLICT (scope_key) DO UPDATE SET
    failures = 1,
    window_reset_at = v_now + v_interval,
    updated_at = v_now;
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_rate_limit_scope(
  p_scope_key text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_scope_key IS NULL OR BTRIM(p_scope_key) = '' THEN
    RETURN;
  END IF;

  DELETE FROM public.server_security_rate_limits
   WHERE scope_key = LEFT(p_scope_key, 256);
END;
$$;

CREATE OR REPLACE FUNCTION public.prune_expired_rate_limits(
  p_limit integer DEFAULT 500
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  WITH doomed AS (
    SELECT scope_key
      FROM public.server_security_rate_limits
     WHERE updated_at < now() - interval '1 hour'
       AND (window_reset_at IS NULL OR window_reset_at <= now())
       AND (locked_until IS NULL OR locked_until <= now())
     LIMIT GREATEST(1, LEAST(5000, COALESCE(p_limit, 500)))
  )
  DELETE FROM public.server_security_rate_limits r
   USING doomed
   WHERE r.scope_key = doomed.scope_key;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.check_and_increment_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_rate_limit_lock_status(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_rate_limit_lock_failure(text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_replay_nonce(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_cooldown_active(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_cooldown_scope(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.clear_rate_limit_scope(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prune_expired_rate_limits(integer) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.check_and_increment_rate_limit(text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_rate_limit_lock_status(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_rate_limit_lock_failure(text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_replay_nonce(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.check_cooldown_active(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_cooldown_scope(text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.clear_rate_limit_scope(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.prune_expired_rate_limits(integer) TO service_role;
