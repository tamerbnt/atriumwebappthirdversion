-- Clean rollback for 202612210002_referral_program.sql
-- Removes ONLY referral_* RPCs and tables. Leaves all existing Atrium tables untouched.

DROP FUNCTION IF EXISTS public.sweep_pending_referrals(integer);
DROP FUNCTION IF EXISTS public.evaluate_and_reward_referral(uuid, boolean);
DROP FUNCTION IF EXISTS public.attribute_referral(text, uuid, uuid, text, boolean, text, text, text, text);
DROP FUNCTION IF EXISTS public.compute_account_referral_activity(uuid, timestamptz);
DROP FUNCTION IF EXISTS public.get_or_create_referral_code(uuid);

DROP TABLE IF EXISTS public.referral_reward_ledger;
DROP TABLE IF EXISTS public.referrals;
DROP TABLE IF EXISTS public.referral_codes;
DROP TABLE IF EXISTS public.referral_program_config;
