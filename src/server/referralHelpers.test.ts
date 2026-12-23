import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import {
  computeReferralShareUrl,
  hmacReferralSignal,
  isReferralQualified,
  normalizeEmailForReferral,
  normalizePhoneForReferral,
  normalizeReferralCode,
  resolveReferralRewardPlanDecision,
} from './referralHelpers';

describe('referralHelpers', () => {
  test('normalizes referral codes safely and rejects invalid inputs', () => {
    assert.equal(normalizeReferralCode('atr-7k9m-4x'), 'ATR7K9M4X');
    assert.equal(normalizeReferralCode('  ab23cd45  '), 'AB23CD45');
    assert.equal(normalizeReferralCode('ab'), null);
    assert.equal(normalizeReferralCode(''), null);
    assert.equal(normalizeReferralCode(null), null);
    assert.equal(normalizeReferralCode('A'.repeat(24)), null);
  });

  test('normalizes Gmail dot/plus aliases to catch self-referrals', () => {
    assert.equal(normalizeEmailForReferral('John.Doe+test1@gmail.com'), 'johndoe@gmail.com');
    assert.equal(normalizeEmailForReferral('john.doe+2@googlemail.com'), 'johndoe@gmail.com');
    assert.equal(normalizeEmailForReferral('Owner+ref@myshop.dz'), 'owner@myshop.dz');
    assert.equal(normalizeEmailForReferral('not-an-email'), null);
  });

  test('normalizes Algerian and international phone numbers to E.164', () => {
    assert.equal(normalizePhoneForReferral('0550 12 34 56'), '+213550123456');
    assert.equal(normalizePhoneForReferral('+213550123456'), '+213550123456');
    assert.equal(normalizePhoneForReferral('123'), null);
  });

  test('hmacReferralSignal hashes deterministically and requires strong secret', () => {
    const secret = 'super-strong-test-secret-key-12345';
    const h1 = hmacReferralSignal('johndoe@gmail.com', secret);
    const h2 = hmacReferralSignal('johndoe@gmail.com', secret);
    assert.ok(h1 && h1.length === 64);
    assert.equal(h1, h2);
    assert.equal(hmacReferralSignal('johndoe@gmail.com', 'short'), null);
    assert.equal(hmacReferralSignal('', secret), null);
  });

  test('computeReferralShareUrl rejects dangerous schemes', () => {
    assert.equal(
      computeReferralShareUrl('https://atrium.dz', 'atr-7k9m'),
      'https://atrium.dz/?ref=ATR7K9M'
    );
    assert.equal(computeReferralShareUrl('javascript:alert(1)', 'ATR7K9M'), '/?ref=ATR7K9M');
  });

  test('reward plan decision never downgrades higher tiers and skips lifetime', () => {
    const nowMs = Date.parse('2026-12-21T12:00:00.000Z');
    const existingEnd = '2027-01-10T12:00:00.000Z';

    // Lifetime -> always skipped
    assert.deepEqual(
      resolveReferralRewardPlanDecision({
        currentStatus: 'active',
        currentIsLifetime: true,
        currentIsFreeTier: false,
        currentTierRank: 3,
        currentPeriodEndIso: null,
        currentTrialEndIso: null,
        rewardPlanId: 'plan_essential',
        rewardPlanTierRank: 1,
        currentPlanId: 'plan_business',
        rewardDays: 30,
        rewardedCount: 0,
        maxRewards: 5,
        nowMs,
      }),
      { action: 'skip_lifetime' }
    );

    // Cap of 5 reached
    assert.deepEqual(
      resolveReferralRewardPlanDecision({
        currentStatus: 'active',
        currentIsLifetime: false,
        currentIsFreeTier: false,
        currentTierRank: 1,
        currentPeriodEndIso: existingEnd,
        currentTrialEndIso: null,
        rewardPlanId: 'plan_essential',
        rewardPlanTierRank: 1,
        currentPlanId: 'plan_essential',
        rewardDays: 30,
        rewardedCount: 5,
        maxRewards: 5,
        nowMs,
      }),
      { action: 'cap_reached' }
    );

    // Active Business (tier 3) -> extend Business, NEVER downgrade to Essential
    const bizRes = resolveReferralRewardPlanDecision({
      currentStatus: 'active',
      currentIsLifetime: false,
      currentIsFreeTier: false,
      currentTierRank: 3,
      currentPeriodEndIso: existingEnd,
      currentTrialEndIso: null,
      rewardPlanId: 'plan_essential',
      rewardPlanTierRank: 1,
      currentPlanId: 'plan_business',
      rewardDays: 30,
      rewardedCount: 2,
      maxRewards: 5,
      nowMs,
    });
    assert.equal(bizRes.action, 'period_extension');
    assert.equal(bizRes.targetPlanId, 'plan_business');
    assert.equal(bizRes.newPeriodEndIso, '2027-02-09T12:00:00.000Z');

    // Free Web trial -> unlock Essential (+30 days stacked after trial end)
    const freeRes = resolveReferralRewardPlanDecision({
      currentStatus: 'trial',
      currentIsLifetime: false,
      currentIsFreeTier: true,
      currentTierRank: 0,
      currentPeriodEndIso: null,
      currentTrialEndIso: '2026-12-30T12:00:00.000Z',
      rewardPlanId: 'plan_essential',
      rewardPlanTierRank: 1,
      currentPlanId: 'plan_free_web',
      rewardDays: 30,
      rewardedCount: 0,
      maxRewards: 5,
      nowMs,
    });
    assert.equal(freeRes.action, 'essential_unlock');
    assert.equal(freeRes.targetPlanId, 'plan_essential');
    assert.equal(freeRes.newPeriodEndIso, '2027-01-29T12:00:00.000Z');
  });

  test('qualification enforces 3 days + 5 records + 3 tx or paid voucher fast-track', () => {
    // Missing email verification -> never qualifies even with paid voucher
    assert.equal(
      isReferralQualified({
        emailVerified: false,
        onboardingCompleted: true,
        activeDaysCount: 5,
        recordsCount: 20,
        transactionsCount: 10,
        paidVoucherRedeemed: true,
      }),
      false
    );

    // 2 active days -> not yet
    assert.equal(
      isReferralQualified({
        emailVerified: true,
        onboardingCompleted: true,
        activeDaysCount: 2,
        recordsCount: 10,
        transactionsCount: 5,
        paidVoucherRedeemed: false,
      }),
      false
    );

    // Meets all usage bars
    assert.equal(
      isReferralQualified({
        emailVerified: true,
        onboardingCompleted: true,
        activeDaysCount: 3,
        recordsCount: 5,
        transactionsCount: 3,
        paidVoucherRedeemed: false,
      }),
      true
    );

    // Fast-track via paid voucher redemption
    assert.equal(
      isReferralQualified({
        emailVerified: true,
        onboardingCompleted: true,
        activeDaysCount: 1,
        recordsCount: 0,
        transactionsCount: 0,
        paidVoucherRedeemed: true,
      }),
      true
    );
  });

  test('Supabase migration & rollback preserve strict additive security contracts', () => {
    const upPath = path.join(process.cwd(), 'supabase/migrations/202612300002_referral_program.sql');
    const downPath = path.join(process.cwd(), 'supabase/rollbacks/202612300002_referral_program.down.sql');
    const upSql = fs.readFileSync(upPath, 'utf8');
    const downSql = fs.readFileSync(downPath, 'utf8');

    // Ships disabled by default
    assert.ok(upSql.includes('is_enabled boolean NOT NULL DEFAULT false'));
    assert.ok(upSql.includes('hide_for_lifetime boolean NOT NULL DEFAULT true'));
    // Does not alter existing critical RPCs
    assert.equal(/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.(onboard_owner_account|get_effective_subscription|redeem_license_voucher|claim_staff_invite)/i.test(upSql), false);
    // Uses existing subscription_events idempotency index target
    assert.ok(upSql.includes('ON CONFLICT (account_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING'));
    // Locks down every RPC from PUBLIC, anon, authenticated
    for (const fn of [
      'get_or_create_referral_code(uuid)',
      'compute_account_referral_activity(uuid, timestamptz)',
      'attribute_referral(text, uuid, uuid, text, boolean, text, text, text, text)',
      'evaluate_and_reward_referral(uuid, boolean)',
      'sweep_pending_referrals(integer)',
    ]) {
      assert.ok(upSql.includes(`REVOKE ALL ON FUNCTION public.${fn} FROM PUBLIC;`), `missing PUBLIC revoke for ${fn}`);
      assert.ok(upSql.includes(`GRANT EXECUTE ON FUNCTION public.${fn} TO service_role;`), `missing service_role grant for ${fn}`);
      assert.ok(downSql.includes(`DROP FUNCTION IF EXISTS public.${fn};`), `missing down drop for ${fn}`);
    }
    // Down migration drops all 4 new tables
    for (const tbl of [
      'referral_reward_ledger',
      'referrals',
      'referral_codes',
      'referral_program_config',
    ]) {
      assert.ok(downSql.includes(`DROP TABLE IF EXISTS public.${tbl};`), `missing down drop for ${tbl}`);
    }
  });
});
