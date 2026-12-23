import { getSupabaseClient } from '../client';
import { getLocalStorageItem, setLocalStorageItem } from '../../../config/localStorageRegistry';

export const PENDING_REFERRAL_STORAGE_KEY = 'atrium_pending_referral_code_v1';
export const REFERRAL_MODAL_PREFS_KEY = 'atrium_referral_modal_prefs_v1';
const PENDING_REFERRAL_COOKIE = 'atrium_ref_code';
const REFERRAL_TTL_MS = 30 * 86_400_000;
const REFERRAL_CODE_RE = /^[A-Z0-9]{6,16}$/;

export interface ReferralModalAccountPref {
  lastShownDate?: string;
  dismissedForever?: boolean;
}

export function getLocalDateKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function readAllReferralModalPrefs(): Record<string, ReferralModalAccountPref> {
  try {
    const raw = getLocalStorageItem(REFERRAL_MODAL_PREFS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, ReferralModalAccountPref>;
  } catch {
    return {};
  }
}

export function readReferralModalPref(accountId: string | null | undefined): ReferralModalAccountPref {
  const key = (accountId || 'default').trim() || 'default';
  return readAllReferralModalPrefs()[key] || {};
}

export function shouldShowDailyReferralModal(
  accountId: string | null | undefined,
  _nowMs: number = Date.now()
): boolean {
  const pref = readReferralModalPref(accountId);
  return pref.dismissedForever !== true;
}

export function markReferralModalShownToday(
  accountId: string | null | undefined,
  nowMs: number = Date.now()
): void {
  const key = (accountId || 'default').trim() || 'default';
  const all = readAllReferralModalPrefs();
  all[key] = {
    ...(all[key] || {}),
    lastShownDate: getLocalDateKey(nowMs),
  };
  setLocalStorageItem(REFERRAL_MODAL_PREFS_KEY, JSON.stringify(all));
}

export function dismissReferralModalForever(accountId: string | null | undefined): void {
  const key = (accountId || 'default').trim() || 'default';
  const all = readAllReferralModalPrefs();
  all[key] = {
    ...(all[key] || {}),
    dismissedForever: true,
    lastShownDate: getLocalDateKey(),
  };
  setLocalStorageItem(REFERRAL_MODAL_PREFS_KEY, JSON.stringify(all));
}

export type ReferralSource = 'link' | 'manual' | 'qr';

export interface PendingReferralRecord {
  code: string;
  source: ReferralSource;
  capturedAt: number;
}

export type ReferralStatus =
  | 'signed_up'
  | 'qualifying'
  | 'pending_review'
  | 'qualified'
  | 'rewarded'
  | 'capped_no_reward'
  | 'expired'
  | 'rejected'
  | 'voided';

export interface ReferralSummaryItem {
  id: string;
  labelIndex: number;
  status: ReferralStatus;
  emailVerified: boolean;
  activeDaysCount: number;
  recordsCount: number;
  transactionsCount: number;
  fastTrackedPaid: boolean;
  windowEndsAt: string;
  rewardedAt: string | null;
  createdAt: string;
}

export interface ReferralSummaryResponse {
  ok: boolean;
  visible: boolean;
  reason?: string;
  code?: string;
  shareUrl?: string;
  rewardedCount?: number;
  maxRewards?: number;
  pendingCount?: number;
  rewardDays?: number;
  thresholds?: {
    windowDays: number;
    minActiveDays: number;
    minRecordsCount: number;
    minTransactionsCount: number;
  };
  items?: ReferralSummaryItem[];
}

function normalizeCodeClient(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!REFERRAL_CODE_RE.test(cleaned)) return null;
  return cleaned;
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const prefix = `${name}=`;
  const found = document.cookie
    .split(';')
    .map((p) => p.trim())
    .find((p) => p.startsWith(prefix));
  if (!found) return null;
  try {
    return decodeURIComponent(found.slice(prefix.length));
  } catch {
    return null;
  }
}

function writeCookie(name: string, value: string, maxAgeSec: number): void {
  if (typeof document === 'undefined') return;
  try {
    const secure = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${encodeURIComponent(value)}; Max-Age=${maxAgeSec}; Path=/; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie errors in restricted iframes
  }
}

function clearCookie(name: string): void {
  writeCookie(name, '', 0);
}

async function getAccessToken(): Promise<string | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  try {
    const { data } = await client.auth.getSession();
    return data?.session?.access_token || null;
  } catch {
    return null;
  }
}

export function savePendingReferralCode(rawCode: string, source: ReferralSource = 'link'): PendingReferralRecord | null {
  const code = normalizeCodeClient(rawCode);
  if (!code) return null;
  const record: PendingReferralRecord = {
    code,
    source,
    capturedAt: Date.now(),
  };
  setLocalStorageItem(PENDING_REFERRAL_STORAGE_KEY, JSON.stringify(record));
  writeCookie(PENDING_REFERRAL_COOKIE, code, Math.floor(REFERRAL_TTL_MS / 1000));
  return record;
}

export function readPendingReferralCode(): PendingReferralRecord | null {
  try {
    const raw = getLocalStorageItem(PENDING_REFERRAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PendingReferralRecord>;
      const code = normalizeCodeClient(parsed.code);
      const capturedAt = Number(parsed.capturedAt || 0);
      if (code && capturedAt > 0 && Date.now() - capturedAt <= REFERRAL_TTL_MS) {
        const source: ReferralSource =
          parsed.source === 'manual' || parsed.source === 'qr' ? parsed.source : 'link';
        return { code, source, capturedAt };
      }
      clearPendingReferralCode();
    }
  } catch {
    // Fallback to cookie below
  }
  const cookieCode = normalizeCodeClient(readCookie(PENDING_REFERRAL_COOKIE));
  if (cookieCode) {
    return { code: cookieCode, source: 'link', capturedAt: Date.now() };
  }
  return null;
}

export function clearPendingReferralCode(): void {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    if (ls && typeof ls.removeItem === 'function') {
      ls.removeItem(PENDING_REFERRAL_STORAGE_KEY);
    }
  } catch {
    // Ignore storage removal errors
  }
  clearCookie(PENDING_REFERRAL_COOKIE);
}

/**
 * Captures ?ref= from the URL on boot.
 * Staff invites always take priority: if an invite token is present, we never overwrite it.
 */
export function captureReferralCodeFromUrl(): PendingReferralRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const sp = new URLSearchParams(window.location.search);
    if (sp.has('invite') || sp.has('token') || sp.has('staff_invite')) {
      return null;
    }
    const rawRef = sp.get('ref') || sp.get('referral');
    if (!rawRef) return null;
    const saved = savePendingReferralCode(rawRef, 'link');
    if (saved && window.history && typeof window.history.replaceState === 'function') {
      sp.delete('ref');
      sp.delete('referral');
      const nextSearch = sp.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash || ''}`;
      window.history.replaceState({}, '', nextUrl);
    }
    return saved;
  } catch {
    return null;
  }
}

export const referralService = {
  async validateCode(code: string): Promise<{ valid: boolean; programEnabled: boolean }> {
    const normalized = normalizeCodeClient(code);
    if (!normalized) return { valid: false, programEnabled: false };
    try {
      const res = await fetch(`/api/referrals/validate?code=${encodeURIComponent(normalized)}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return { valid: false, programEnabled: false };
      const data = (await res.json()) as { valid?: boolean; programEnabled?: boolean };
      return {
        valid: Boolean(data.valid),
        programEnabled: Boolean(data.programEnabled),
      };
    } catch {
      return { valid: false, programEnabled: false };
    }
  },

  async fetchSummary(): Promise<ReferralSummaryResponse> {
    try {
      const token = await getAccessToken();
      if (!token) return { ok: true, visible: false, reason: 'unauthenticated' };
      const res = await fetch('/api/referrals/summary', {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) return { ok: false, visible: false, reason: 'request_failed' };
      return (await res.json()) as ReferralSummaryResponse;
    } catch {
      return { ok: false, visible: false, reason: 'network_error' };
    }
  },

  async refreshProgress(): Promise<{ ok: boolean; evaluated: number; rewarded: number }> {
    try {
      const token = await getAccessToken();
      if (!token) return { ok: false, evaluated: 0, rewarded: 0 };
      const res = await fetch('/api/referrals/check-progress', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      if (!res.ok) return { ok: false, evaluated: 0, rewarded: 0 };
      const data = (await res.json()) as { ok?: boolean; evaluated?: number; rewarded?: number };
      return {
        ok: Boolean(data.ok),
        evaluated: Number(data.evaluated ?? 0),
        rewarded: Number(data.rewarded ?? 0),
      };
    } catch {
      return { ok: false, evaluated: 0, rewarded: 0 };
    }
  },

  /**
   * Fail-open attribution called AFTER new owner onboarding succeeds.
   * Never throws and never blocks workspace launch.
   */
  async attributePendingReferral(explicitCode?: string | null, accessTokenOverride?: string | null): Promise<void> {
    try {
      const pending = readPendingReferralCode();
      const rawCode = explicitCode ? normalizeCodeClient(explicitCode) : pending?.code || null;
      if (!rawCode) return;

      const source: ReferralSource = explicitCode
        ? pending?.code === rawCode
          ? pending.source
          : 'manual'
        : pending?.source || 'link';

      const token = accessTokenOverride || (await getAccessToken());
      if (!token) return;

      const deviceId = getLocalStorageItem('atrium_client_device_id_v1') || undefined;
      const res = await fetch('/api/referrals/attribute', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          code: rawCode,
          source,
          deviceFingerprint: deviceId,
        }),
      });
      if (res.ok) {
        clearPendingReferralCode();
      }
    } catch {
      // Fail-open: never interfere with onboarding completion
    }
  },
};
