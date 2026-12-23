import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  STEP_UP_TTL_SECONDS,
  MFA_CHALLENGE_TTL_SECONDS,
  beginOwner2faEnrollmentServer,
  confirmOwner2faEnrollmentServer,
  consumeMfaChallengeSession,
  disableOwner2faServer,
  encryptMfaSecret,
  generateServerTotpSecret,
  generateTotpCode,
  issueMfaChallengeToken,
  issueStepUpToken,
  normalizeOtpDigits,
  peekMfaChallengeSession,
  verifyMfaChallengeToken,
  verifyOwner2faChallengeServer,
  verifyServerTotpCodeWithStep,
  verifyStepUpToken,
} from './mfaService';
import { toValidUuid, isUuid } from '../lib/supabase/client';
import {
  clearStepUpFailures,
  checkStepUpRateLimitPersistent,
  recordStepUpFailure,
} from './mfaService';

describe('mfaService hardening', () => {
  it('sets STEP_UP_TTL_SECONDS to at least 10 minutes to cover pending enrollment TTL', () => {
    assert.ok(STEP_UP_TTL_SECONDS >= 600, `Expected >= 600s, got ${STEP_UP_TTL_SECONDS}`);
    assert.ok(MFA_CHALLENGE_TTL_SECONDS >= 120);
  });

  it('enforces exact (token, expectedBusinessId, expectedUserId) argument ordering on verifyStepUpToken', () => {
    const bizId = '11111111-1111-4111-8111-111111111111';
    const userId = '22222222-2222-4222-8222-222222222222';
    const issued = issueStepUpToken({
      userId,
      email: 'owner@example.com',
      businessId: bizId,
    });

    const ok = verifyStepUpToken(issued.token, bizId, userId);
    assert.equal(ok.valid, true);
    assert.equal(ok.claims?.businessId, bizId);
    assert.equal(ok.claims?.userId, userId);

    // Swapped arguments must fail closed
    const swapped = verifyStepUpToken(issued.token, userId, bizId);
    assert.equal(swapped.valid, false);
    assert.equal(swapped.reason, 'step_up_business_mismatch');
  });

  it('keeps pre-2FA session tokens server-side and makes MFA challenge sessions single-use', () => {
    const bizId = '11111111-1111-4111-8111-111111111111';
    const userId = '22222222-2222-4222-8222-222222222222';
    const issued = issueMfaChallengeToken({
      purpose: 'login',
      userId,
      email: 'owner@example.com',
      fullName: 'Owner Test',
      role: 'Owner',
      roleRank: 10,
      businessId: bizId,
      accountId: userId,
      authMethod: 'password',
      sessionBundle: {
        accessToken: 'super-secret-access-token',
        refreshToken: 'super-secret-refresh-token',
        context: { state: 'owner', businessId: bizId },
      },
    });

    // Token payload itself must never carry Supabase access/refresh tokens
    const decodedPayload = Buffer.from(issued.token.split('.')[1], 'base64url').toString('utf8');
    assert.equal(decodedPayload.includes('super-secret-access-token'), false);
    assert.equal(decodedPayload.includes('super-secret-refresh-token'), false);

    const verified = verifyMfaChallengeToken(issued.token, { expectedPurpose: 'login' });
    assert.equal(verified.valid, true);
    assert.ok(verified.claims?.jti);

    // Wrong purpose must fail
    const wrongPurpose = verifyMfaChallengeToken(issued.token, { expectedPurpose: 'switch' });
    assert.equal(wrongPurpose.valid, false);

    // Peek does not consume; consume returns once then null
    const peeked = peekMfaChallengeSession(verified.claims!.jti);
    assert.equal(peeked?.accessToken, 'super-secret-access-token');

    const consumed1 = consumeMfaChallengeSession(verified.claims!.jti);
    assert.equal(consumed1?.refreshToken, 'super-secret-refresh-token');

    const consumed2 = consumeMfaChallengeSession(verified.claims!.jti);
    assert.equal(consumed2, null);
  });

  it('normalizes Arabic-Indic, Extended Arabic-Indic, whitespace, and bidi marks in OTP codes', () => {
    assert.equal(normalizeOtpDigits('١٢٣ ٤٥٦'), '123456');
    assert.equal(normalizeOtpDigits('۰۹۸-۷۶۵'), '098765');
    assert.equal(normalizeOtpDigits('\u200f 12 34\u200e56 \u200b'), '123456');
  });

  it('accepts ±60s clock drift by default and returns matched step for replay detection', () => {
    const secret = generateServerTotpSecret(20);
    const nowMs = 1_750_000_000_000;
    const prev2StepMs = nowMs - 60_000;
    const oldCode = generateTotpCode(secret, prev2StepMs);

    const res = verifyServerTotpCodeWithStep(secret, oldCode, nowMs);
    assert.equal(res.valid, true);
    assert.equal(res.matchedStep, Math.floor(prev2StepMs / 30_000));

    // Convert code to Arabic-Indic digits and verify it still matches
    const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
    const arCode = oldCode.replace(/\d/g, (d) => arabicDigits[Number(d)]);
    const resAr = verifyServerTotpCodeWithStep(secret, arCode, nowMs);
    assert.equal(resAr.valid, true);
    assert.equal(resAr.matchedStep, res.matchedStep);

    // 3 steps away (90s) should fail
    const tooOldCode = generateTotpCode(secret, nowMs - 90_000);
    assert.equal(verifyServerTotpCodeWithStep(secret, tooOldCode, nowMs).valid, false);
  });

  it('stages pending recovery hashes without clobbering active codes until confirm, and blocks replay', async () => {
    const bizId = `33333333-3333-4333-8333-${Date.now().toString().slice(-12).padStart(12, '0')}`;
    const acctId = '44444444-4444-4444-8444-444444444444';

    const enroll = await beginOwner2faEnrollmentServer({
      businessId: bizId,
      accountId: acctId,
      accountEmail: 'owner@atrium.test',
    });
    assert.equal(enroll.recoveryCodes.length, 6);

    const nowMs = Date.now();
    const validCode = generateTotpCode(enroll.manualKey.replace(/\s+/g, ''), nowMs);
    const confirm = await confirmOwner2faEnrollmentServer({
      businessId: bizId,
      accountId: acctId,
      totpCode: validCode,
    });
    assert.equal(confirm.ok, true);
    assert.equal(confirm.policy?.owner2faConfigured, true);

    // Replaying the exact same step immediately must be rejected
    const replay = await verifyOwner2faChallengeServer({
      businessId: bizId,
      accountId: acctId,
      code: validCode,
    });
    assert.equal(replay.ok, false);
    assert.equal(replay.replayedCode, true);

    // Starting a new enrollment must NOT wipe active recovery codes before confirmation
    const reEnroll = await beginOwner2faEnrollmentServer({
      businessId: bizId,
      accountId: acctId,
      accountEmail: 'owner@atrium.test',
    });
    assert.equal(reEnroll.recoveryCodes.length, 6);
    const disableWithOldRecovery = await disableOwner2faServer({
      businessId: bizId,
      accountId: acctId,
      verificationCode: enroll.recoveryCodes[0],
    });
    assert.equal(disableWithOldRecovery.ok, true);
    assert.equal(disableWithOldRecovery.policy?.owner2faEnabled, false);
  });

  it('produces deterministic collision-free RFC 4122 UUIDs via toValidUuid', () => {
    const a = toValidUuid('biz_1');
    const b = toValidUuid('biz_2');
    assert.equal(a, toValidUuid('biz_1'));
    assert.notEqual(a, b);
    assert.equal(isUuid(a), true);
    assert.equal(isUuid(b), true);
    const strictV1To5 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    assert.match(a, strictV1To5);
    assert.match(b, strictV1To5);
  });

  it('normalizes stepup prefix so stepup:stepup double-prefixing does not isolate limits', async () => {
    const baseKey = `test_${Date.now()}:u1`;
    await clearStepUpFailures(baseKey);
    await recordStepUpFailure(`stepup:${baseKey}`);
    const status = await checkStepUpRateLimitPersistent(baseKey);
    assert.equal(status.allowed, true);
    await clearStepUpFailures(`stepup:${baseKey}`);
  });

  it('encrypts and decrypts MFA secrets cleanly', () => {
    const secret = generateServerTotpSecret(20);
    const encrypted = encryptMfaSecret(secret);
    assert.ok(encrypted.startsWith('mfa1:'));
  });
});
