-- ============================================================================
-- Migration: 202612220002_fix_quota_trigger_record_role.sql
-- Fix PL/pgSQL shared trigger error:
--   ERROR: record "new" has no field "role"
--
-- public.fn_enforce_license_quota_trigger() is attached to businesses,
-- branches, staff, devices, and sites. Previously, line 2217 referenced
-- NEW.role inside the same `IF v_resource = 'staff' AND ...` expression.
-- PostgreSQL PL/pgSQL does not guarantee skipping RECORD field resolution on
-- the RHS of AND when executing on tables without a `role` column, causing
-- every INSERT on businesses/branches/devices/sites (including inside
-- onboard_owner_account) to abort and roll back.
--
-- Isolating NEW.role inside a nested `IF v_resource = 'staff' THEN` block
-- (matching the existing `IF v_resource = 'businesses' THEN v_cat := NEW.category;`
-- pattern) ensures NEW.role is only resolved for public.staff.
-- Forward-only, idempotent, preserves all existing quota checks.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_enforce_license_quota_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_resource text := TG_ARGV[0];
  v_activating boolean := false;
  v_ent jsonb;
  v_cat text := NULL;
BEGIN
  IF current_setting('app.bypass_license_trigger', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF NEW.account_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_activating := (NEW.deleted_at IS NULL);
  ELSIF TG_OP = 'UPDATE' THEN
    IF v_resource = 'businesses' THEN
      v_activating := (OLD.deleted_at IS NOT NULL OR COALESCE(OLD.is_active, true) = false OR OLD.archived_at IS NOT NULL)
                      AND (NEW.deleted_at IS NULL AND COALESCE(NEW.is_active, true) = true AND NEW.archived_at IS NULL);
    ELSIF v_resource = 'branches' THEN
      v_activating := (OLD.deleted_at IS NOT NULL OR COALESCE(OLD.is_active, true) = false OR OLD.archived_at IS NOT NULL OR COALESCE(lower(OLD.operational_status), 'active') = 'archived')
                      AND (NEW.deleted_at IS NULL AND COALESCE(NEW.is_active, true) = true AND NEW.archived_at IS NULL AND COALESCE(lower(NEW.operational_status), 'active') <> 'archived');
    ELSIF v_resource = 'staff' THEN
      v_activating := (OLD.deleted_at IS NOT NULL OR COALESCE(OLD.is_active, true) = false OR COALESCE(lower(OLD.status), 'active') IN ('frozen', 'terminated'))
                      AND (NEW.deleted_at IS NULL AND COALESCE(NEW.is_active, true) = true AND COALESCE(lower(NEW.status), 'active') NOT IN ('frozen', 'terminated'));
    ELSIF v_resource = 'devices' THEN
      v_activating := (OLD.deleted_at IS NOT NULL OR COALESCE(OLD.is_active, true) = false OR OLD.revoked_at IS NOT NULL)
                      AND (NEW.deleted_at IS NULL AND COALESCE(NEW.is_active, true) = true AND NEW.revoked_at IS NULL);
    ELSIF v_resource = 'websites' THEN
      v_activating := (OLD.deleted_at IS NOT NULL OR COALESCE(lower(OLD.status), 'draft') IN ('archived', 'disabled', 'suspended'))
                      AND (NEW.deleted_at IS NULL AND COALESCE(lower(NEW.status), 'draft') NOT IN ('archived', 'disabled', 'suspended'));
    END IF;
  END IF;

  IF NOT v_activating THEN
    RETURN NEW;
  END IF;

  -- Skip quota check for the very first owner record during onboarding.
  -- IMPORTANT: NEW.role MUST be isolated inside a nested IF block so PL/pgSQL
  -- never resolves NEW.role on tables without a `role` column.
  IF v_resource = 'staff' THEN
    IF lower(COALESCE(NEW.role, '')) = 'owner' AND NOT EXISTS (
      SELECT 1 FROM public.staff s WHERE s.account_id = NEW.account_id AND s.deleted_at IS NULL
    ) THEN
      RETURN NEW;
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || NEW.account_id::text));

  IF v_resource = 'businesses' THEN
    v_cat := NEW.category;
  END IF;

  v_ent := public.check_account_license_entitlement(NEW.account_id, v_resource, NULL, v_cat);
  -- Allow initial onboarding before subscription row exists
  IF (v_ent->>'reason') = 'NO_SUBSCRIPTION' THEN
    RETURN NEW;
  END IF;
  IF NOT COALESCE((v_ent->>'allowed')::boolean, false) THEN
    RAISE EXCEPTION '%', v_ent->>'reason' USING ERRCODE = 'P0001';
  END IF;

  IF v_resource = 'websites' THEN
    -- Also check branch_website feature gate
    IF NOT COALESCE(((public.check_account_license_entitlement(NEW.account_id, 'branch_website', NULL, NULL))->>'allowed')::boolean, false) THEN
      RAISE EXCEPTION 'PLAN_FEATURE_LOCKED' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
