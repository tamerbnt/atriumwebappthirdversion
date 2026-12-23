import crypto from 'node:crypto';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { z } from 'zod';

export const REFERRAL_CODE_REGEX = /^[A-Z0-9]{6,16}$/;

export const referralAttributeSchema = z.object({
  code: z.string().trim().min(4).max(32),
  source: z.enum(['link', 'manual', 'qr']).optional().default('link'),
  deviceFingerprint: z.string().trim().min(4).max(200).optional(),
});

export const referralDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  note: z.string().trim().max(300).optional(),
});

export const referralConfigPatchSchema = z.object({
  is_enabled: z.boolean().optional(),
  honor_inflight_when_disabled: z.boolean().optional(),
  max_rewards_per_account: z.number().int().min(1).max(50).optional(),
  reward_days: z.number().int().min(1).max(365).optional(),
  qualification_window_days: z.number().int().min(1).max(180).optional(),
  min_active_days: z.number().int().min(1).max(60).optional(),
  min_records_count: z.number().int().min(0).max(1000).optional(),
  min_transactions_count: z.number().int().min(0).max(1000).optional(),
  review_risk_threshold: z.number().int().min(1).max(20).optional(),
});

export function normalizeReferralCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!REFERRAL_CODE_REGEX.test(cleaned)) return null;
  return cleaned;
}

export function normalizeEmailForReferral(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().toLowerCase();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0 || atIdx === trimmed.length - 1) return null;
  let local = trimmed.slice(0, atIdx);
  let domain = trimmed.slice(atIdx + 1);
  if (domain === 'googlemail.com') {
    domain = 'gmail.com';
  }
  const plusIdx = local.indexOf('+');
  if (plusIdx > 0) {
    local = local.slice(0, plusIdx);
  }
  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }
  if (!local || !domain) return null;
  return `${local}@${domain}`;
}

export function normalizePhoneForReferral(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = parsePhoneNumberFromString(trimmed, 'DZ');
    if (parsed && parsed.isValid()) {
      return parsed.number;
    }
  } catch {
    // Fall back to digit-only normalization below
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 8) return null;
  return digits;
}

export function hmacReferralSignal(
  value: string | null | undefined,
  secret: string | null | undefined
): string | null {
  const v = typeof value === 'string' ? value.trim() : '';
  const s = typeof secret === 'string' ? secret.trim() : '';
  if (!v || s.length < 16) return null;
  return crypto.createHmac('sha256', s).update(v).digest('hex');
}

export function computeReferralShareUrl(origin: string, code: string): string {
  const safeCode = normalizeReferralCode(code);
  if (!safeCode) return '';
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return `/?ref=${encodeURIComponent(safeCode)}`;
    }
    return `${parsed.origin}/?ref=${encodeURIComponent(safeCode)}`;
  } catch {
    return `/?ref=${encodeURIComponent(safeCode)}`;
  }
}

export interface RewardPlanDecisionInput {
  currentStatus: string;
  currentIsLifetime: boolean;
  currentIsFreeTier: boolean;
  currentTierRank: number;
  currentPeriodEndIso: string | null;
  currentTrialEndIso: string | null;
  rewardPlanId: string;
  rewardPlanTierRank: number;
  currentPlanId: string;
  rewardDays: number;
  rewardedCount: number;
  maxRewards: number;
  hideForLifetime?: boolean;
  nowMs?: number;
}

export interface RewardPlanDecisionResult {
  action: 'skip_lifetime' | 'cap_reached' | 'period_extension' | 'essential_unlock';
  targetPlanId?: string;
  newPeriodEndIso?: string;
  daysGranted?: number;
}

export function resolveReferralRewardPlanDecision(
  input: RewardPlanDecisionInput
): RewardPlanDecisionResult {
  const hideForLifetime = input.hideForLifetime !== false;
  if (input.currentIsLifetime && hideForLifetime) {
    return { action: 'skip_lifetime' };
  }
  if (input.rewardedCount >= input.maxRewards) {
    return { action: 'cap_reached' };
  }
  const nowMs = typeof input.nowMs === 'number' ? input.nowMs : Date.now();
  const daysMs = Math.max(1, input.rewardDays) * 86_400_000;
  const parseMs = (iso: string | null) => {
    if (!iso) return 0;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? ms : 0;
  };

  const isHigherOrEqualActivePaid =
    input.currentStatus === 'active' &&
    !input.currentIsFreeTier &&
    input.currentTierRank >= input.rewardPlanTierRank;

  if (isHigherOrEqualActivePaid) {
    const baseMs = Math.max(nowMs, parseMs(input.currentPeriodEndIso));
    return {
      action: 'period_extension',
      targetPlanId: input.currentPlanId,
      newPeriodEndIso: new Date(baseMs + daysMs).toISOString(),
      daysGranted: input.rewardDays,
    };
  }

  const trialCandidate = input.currentStatus === 'trial' ? parseMs(input.currentTrialEndIso) : 0;
  const baseMs = Math.max(nowMs, parseMs(input.currentPeriodEndIso), trialCandidate);
  return {
    action: 'essential_unlock',
    targetPlanId: input.rewardPlanId,
    newPeriodEndIso: new Date(baseMs + daysMs).toISOString(),
    daysGranted: input.rewardDays,
  };
}

export function isReferralQualified(params: {
  emailVerified: boolean;
  onboardingCompleted: boolean;
  activeDaysCount: number;
  recordsCount: number;
  transactionsCount: number;
  paidVoucherRedeemed: boolean;
  minActiveDays?: number;
  minRecordsCount?: number;
  minTransactionsCount?: number;
}): boolean {
  if (!params.emailVerified || !params.onboardingCompleted) return false;
  if (params.paidVoucherRedeemed) return true;
  const minDays = params.minActiveDays ?? 3;
  const minRecords = params.minRecordsCount ?? 5;
  const minTx = params.minTransactionsCount ?? 3;
  return (
    params.activeDaysCount >= minDays &&
    params.recordsCount >= minRecords &&
    params.transactionsCount >= minTx
  );
}
