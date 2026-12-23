-- Rollback for 202612220002_fix_quota_trigger_record_role.sql
-- Restores previous definition of public.fn_enforce_license_quota_trigger().
-- Note: Rolling back re-introduces ERROR: record "new" has no field "role" on
-- businesses/branches/devices/sites triggers.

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

  IF v_resource = 'staff' AND lower(COALESCE(NEW.role, '')) = 'owner' AND NOT EXISTS (
    SELECT 1 FROM public.staff s WHERE s.account_id = NEW.account_id AND s.deleted_at IS NULL
  ) THEN
    RETURN NEW;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('account:' || NEW.account_id::text));

  IF v_resource = 'businesses' THEN
    v_cat := NEW.category;
  END IF;

  v_ent := public.check_account_license_entitlement(NEW.account_id, v_resource, NULL, v_cat);
  IF (v_ent->>'reason') = 'NO_SUBSCRIPTION' THEN
    RETURN NEW;
  END IF;
  IF NOT COALESCE((v_ent->>'allowed')::boolean, false) THEN
    RAISE EXCEPTION '%', v_ent->>'reason' USING ERRCODE = 'P0001';
  END IF;

  IF v_resource = 'websites' THEN
    IF NOT COALESCE(((public.check_account_license_entitlement(NEW.account_id, 'branch_website', NULL, NULL))->>'allowed')::boolean, false) THEN
      RAISE EXCEPTION 'PLAN_FEATURE_LOCKED' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
