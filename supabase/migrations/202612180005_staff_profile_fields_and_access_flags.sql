-- Add missing staff profile & access-control metadata columns across all 16 business categories.
-- SECURITY NOTE: Passwords are NEVER stored on public.staff.
-- Staff email/password login accounts are provisioned strictly into Supabase Auth (auth.users)
-- server-side via POST /api/staff/provision-access using SUPABASE_SERVICE_ROLE_KEY.

ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS age integer,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS custom_job_title text,
  ADD COLUMN IF NOT EXISTS role_key text,
  ADD COLUMN IF NOT EXISTS can_login_email boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS can_login_phone boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS can_login_pin boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;

-- Safe idempotent constraints
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_staff_gender'
  ) THEN
    ALTER TABLE public.staff
      ADD CONSTRAINT chk_staff_gender
      CHECK (gender IS NULL OR gender IN ('male', 'female'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_staff_age'
  ) THEN
    ALTER TABLE public.staff
      ADD CONSTRAINT chk_staff_age
      CHECK (age IS NULL OR (age >= 16 AND age <= 90));
  END IF;
END $$;

-- Helpful index for staff auth lookups by business + email
CREATE INDEX IF NOT EXISTS idx_staff_account_email_active
  ON public.staff (account_id, lower(trim(email)))
  WHERE deleted_at IS NULL AND email IS NOT NULL;

COMMENT ON COLUMN public.staff.role_key IS
  'Exact category-specific role key (e.g. doctor, conducteur_travaux, stylist) preserved alongside the broad chk_role enum.';
COMMENT ON COLUMN public.staff.must_change_password IS
  'Signals that the staff member should replace their admin-provisioned password on first sign-in.';
COMMENT ON COLUMN public.staff.can_login_email IS
  'Controls whether email/password login is enabled for this staff profile.';
