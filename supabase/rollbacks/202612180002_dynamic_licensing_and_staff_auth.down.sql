-- Rollback for 202612180002_dynamic_licensing_and_staff_auth.sql
-- Removes new triggers and helper tables while preserving core billing data.

DROP TRIGGER IF EXISTS trg_quota_businesses ON public.businesses;
DROP TRIGGER IF EXISTS trg_quota_branches ON public.branches;
DROP TRIGGER IF EXISTS trg_quota_staff ON public.staff;
DROP TRIGGER IF EXISTS trg_quota_devices ON public.devices;
DROP TRIGGER IF EXISTS trg_quota_sites ON public.sites;
DROP TRIGGER IF EXISTS trg_guard_voucher_lifetime_allowed ON public.license_vouchers;
DROP TRIGGER IF EXISTS trg_sync_subscription_plan_catalog ON public.subscription_plans;

DROP FUNCTION IF EXISTS public.fn_enforce_license_quota_trigger();
DROP FUNCTION IF EXISTS public.fn_guard_voucher_lifetime_allowed();
DROP FUNCTION IF EXISTS public.fn_sync_subscription_plan_catalog();
DROP FUNCTION IF EXISTS public.claim_staff_invite(text);
DROP FUNCTION IF EXISTS public.resolve_auth_context();
DROP FUNCTION IF EXISTS public.get_effective_subscription(uuid, text);
DROP FUNCTION IF EXISTS public.count_account_usage(uuid);
DROP FUNCTION IF EXISTS public.add_anchored_months(timestamptz, integer, smallint);

DROP TABLE IF EXISTS public.staff_invites;
DROP TABLE IF EXISTS public.subscription_events;
DROP TABLE IF EXISTS public.account_entitlement_overrides;
