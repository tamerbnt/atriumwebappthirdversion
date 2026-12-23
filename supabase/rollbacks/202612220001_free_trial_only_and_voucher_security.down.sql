-- Rollback for 202612220001_free_trial_only_and_voucher_security.sql
BEGIN;

DROP TRIGGER IF EXISTS trg_guard_paid_plan_no_trial ON public.account_subscriptions;
DROP FUNCTION IF EXISTS public.fn_guard_paid_plan_no_trial();

UPDATE public.subscription_plans
   SET default_trial_days = 0,
       trial_days = 0,
       updated_at = now()
 WHERE is_free_tier = true OR code = 'free_web';

UPDATE public.subscription_plans
   SET default_trial_days = 14,
       trial_days = 14,
       updated_at = now()
 WHERE is_free_tier = false AND COALESCE(code, '') <> 'free_web';

COMMIT;
