import type { SupportedLanguage } from '../../../types/index';
import type { HomeHealthCheckItem, HomeHealthState } from './HomeHealthCard';
import type { HomeRowStatusHint } from './homeTypes';
import { l3 } from './homeLocalization';

/** Check whether a date string or Date falls on the same local calendar day as `ref`. */
export function isSameLocalDay(value: string | Date | undefined | null, ref: Date = new Date()): boolean {
  if (!value) return false;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  );
}

/** Check whether a date value is within the next `days` calendar days (inclusive of today). */
export function isWithinNextDays(
  value: string | Date | undefined | null,
  days: number,
  ref: Date = new Date()
): boolean {
  if (!value) return false;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  const start = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()).getTime();
  const end = start + (days + 1) * 86_400_000;
  const t = d.getTime();
  return t >= start && t < end;
}

/** Check whether a date value falls strictly in the past (before local midnight today). */
export function isPastLocalDay(value: string | Date | undefined | null, ref: Date = new Date()): boolean {
  if (!value) return false;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  const start = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()).getTime();
  return d.getTime() < start;
}

/** Check whether a date value is within the last `days` days (inclusive). */
export function isWithinPastDays(
  value: string | Date | undefined | null,
  days: number,
  ref: Date = new Date()
): boolean {
  if (!value) return false;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  const diff = ref.getTime() - d.getTime();
  return diff >= -86_400_000 && diff <= days * 86_400_000;
}

/** Parse a `HH:MM` (or `HH:MM:SS`) string into minutes since midnight. Returns `null` if invalid. */
export function parseTimeToMinutes(t?: string | null): number | null {
  if (!t || typeof t !== 'string') return null;
  const match = t.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

/** Format an ISO timestamp as a concise relative duration string (`À l'instant`, `12 min`, `3 h`, `2 j`). */
export function formatRelativeTime(
  iso: string | Date | undefined | null,
  now: Date = new Date(),
  language: SupportedLanguage = 'fr'
): string {
  if (!iso) return '—';
  const d = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const diffMin = Math.round((now.getTime() - d.getTime()) / 60_000);
  if (diffMin < 1) return l3(language, "À l'instant", 'Just now', 'الآن');
  if (diffMin < 60) return l3(language, `${diffMin} min`, `${diffMin}m`, `${diffMin} د`);
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return l3(language, `${diffHr} h`, `${diffHr}h`, `${diffHr} س`);
  const diffDay = Math.round(diffHr / 24);
  return l3(language, `${diffDay} j`, `${diffDay}d`, `${diffDay} ي`);
}

export interface NextSlotCandidate {
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  dayOfWeek?: number | null;
}

/**
 * Format the next upcoming scheduled slot into a compact, aligned `HomeRowStatusHint`.
 * Handles ongoing slots (`En cours`), near-term minutes/hours (`Dans 25 min` / `Dans 2h`),
 * tomorrow (`Demain · 09:00`), later weekday/date, or numeric zero fallback (`{ value: '0', label }`).
 */
export function formatNextSlotHint(
  items: NextSlotCandidate[],
  now: Date,
  language: SupportedLanguage,
  zeroLabel: string,
  dayNames?: { fr: string[]; en: string[]; ar: string[] }
): HomeRowStatusHint {
  if (!items || items.length === 0) {
    return { value: '0', label: zeroLabel };
  }

  const defaultDays = dayNames || {
    fr: ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'],
    en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    ar: ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  };
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const todayDow = now.getDay();

  // First check any ongoing or remaining slot today (explicit date or recurring dayOfWeek)
  let bestTodayOngoing = false;
  let bestTodayDelta = Number.POSITIVE_INFINITY;
  let bestDayDelta = Number.POSITIVE_INFINITY;
  let bestDayLabel = '';
  let bestDayTime = '';

  for (const item of items) {
    const startMin = parseTimeToMinutes(item.startTime);
    const endMin = parseTimeToMinutes(item.endTime);

    if (item.date) {
      const d = new Date(item.date);
      if (!Number.isNaN(d.getTime())) {
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const startOfItem = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const dayDiff = Math.round((startOfItem - startOfToday) / 86_400_000);
        const effStart = startMin ?? (d.getHours() * 60 + d.getMinutes());
        if (dayDiff === 0) {
          if (startMin !== null && endMin !== null && nowMinutes >= startMin && nowMinutes <= endMin) {
            bestTodayOngoing = true;
            break;
          }
          if (effStart >= nowMinutes && effStart - nowMinutes < bestTodayDelta) {
            bestTodayDelta = effStart - nowMinutes;
          }
        } else if (dayDiff > 0 && dayDiff < bestDayDelta) {
          bestDayDelta = dayDiff;
          bestDayLabel =
            dayDiff === 1
              ? l3(language, 'Demain', 'Tomorrow', 'غداً')
              : l3(
                  language,
                  defaultDays.fr[d.getDay()],
                  defaultDays.en[d.getDay()],
                  defaultDays.ar[d.getDay()]
                );
          bestDayTime = item.startTime ? item.startTime.slice(0, 5) : '';
        }
        continue;
      }
    }

    if (typeof item.dayOfWeek === 'number' && item.dayOfWeek >= 0 && item.dayOfWeek <= 6 && startMin !== null) {
      const dowDelta = (item.dayOfWeek - todayDow + 7) % 7;
      if (dowDelta === 0) {
        if (endMin !== null && nowMinutes >= startMin && nowMinutes <= endMin) {
          bestTodayOngoing = true;
          break;
        }
        if (startMin >= nowMinutes && startMin - nowMinutes < bestTodayDelta) {
          bestTodayDelta = startMin - nowMinutes;
        }
      } else if (dowDelta < bestDayDelta) {
        bestDayDelta = dowDelta;
        bestDayLabel =
          dowDelta === 1
            ? l3(language, 'Demain', 'Tomorrow', 'غداً')
            : l3(
                language,
                defaultDays.fr[item.dayOfWeek],
                defaultDays.en[item.dayOfWeek],
                defaultDays.ar[item.dayOfWeek]
              );
        bestDayTime = item.startTime ? item.startTime.slice(0, 5) : '';
      }
    }
  }

  if (bestTodayOngoing) {
    return l3(language, 'En cours', 'Live now', 'جارية');
  }
  if (bestTodayDelta < Number.POSITIVE_INFINITY) {
    if (bestTodayDelta < 60) {
      return l3(
        language,
        `Dans ${bestTodayDelta} min`,
        `In ${bestTodayDelta}m`,
        `بعد ${bestTodayDelta} د`
      );
    }
    const hrs = Math.round(bestTodayDelta / 60);
    return l3(language, `Dans ${hrs}h`, `In ${hrs}h`, `بعد ${hrs} س`);
  }
  if (bestDayDelta < Number.POSITIVE_INFINITY) {
    return bestDayTime ? `${bestDayLabel} · ${bestDayTime}` : bestDayLabel;
  }
  return { value: '0', label: zeroLabel };
}

/** Safely sum numeric amounts for items occurring on the current local day. */
export function sumTodayAmounts<T>(
  items: T[],
  getDate: (item: T) => string | Date | undefined | null,
  getAmount: (item: T) => number | undefined | null,
  isValid: (item: T) => boolean = () => true,
  now: Date = new Date()
): number {
  let total = 0;
  for (const item of items) {
    if (!isValid(item)) continue;
    if (!isSameLocalDay(getDate(item), now)) continue;
    const val = Number(getAmount(item));
    if (Number.isFinite(val)) {
      total += val;
    }
  }
  return total;
}

/** Build the standardized live `App sync` check used as check #1 in every Health Card. */
export function buildAppSyncCheck(
  networkMode: string | undefined | null,
  isSyncing: boolean,
  language: SupportedLanguage
): { check: HomeHealthCheckItem; appStatusLabel: string; isOffline: boolean } {
  const isOffline = networkMode === 'offline';
  const appStatusLabel = isOffline
    ? l3(language, 'Hors ligne', 'Offline', 'غير متصل')
    : isSyncing
    ? l3(language, 'Synchro…', 'Syncing…', 'مزامنة…')
    : l3(language, 'Synchronisé', 'Synced', 'متزامن');

  const check: HomeHealthCheckItem = {
    id: 'app-sync',
    label: l3(language, 'Application & synchro', 'App sync', 'مزامنة التطبيق'),
    state: isOffline ? 'unhealthy' : isSyncing ? 'attention' : 'healthy',
    detail: isOffline
      ? l3(language, 'Connexion perdue', 'Changes not syncing', 'التغييرات لا تُزامن')
      : isSyncing
      ? l3(language, 'Synchronisation en cours', 'Sync in progress', 'جارٍ المزامنة')
      : l3(language, 'En ligne et synchronisé', 'Online and synced', 'متصل ومتزامن'),
  };

  return { check, appStatusLabel, isOffline };
}

/** Return the standardized calm verdict headline matching the Membership Health Card verbatim. */
export function getHealthVerdictHeadline(
  state: HomeHealthState,
  language: SupportedLanguage
): string {
  switch (state) {
    case 'setup':
      return l3(language, 'Prêt à démarrer', 'Ready to start', 'جاهز للبدء');
    case 'unhealthy':
      return l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
    case 'attention':
      return l3(language, 'À surveiller', 'Needs attention', 'يحتاج متابعة');
    default:
      return l3(language, 'En bonne santé', 'Healthy', 'حالة ممتازة');
  }
}

/** Priority-ranked health verdict shared across all 16 business categories. */
export function resolveHealthVerdict(
  checks: HomeHealthCheckItem[],
  isFreshEmpty: boolean,
  isOffline: boolean
): HomeHealthState {
  if (isOffline) return 'unhealthy';
  if (checks.some((c) => c.state === 'unhealthy')) return 'unhealthy';
  if (isFreshEmpty) return 'setup';
  if (checks.some((c) => c.state === 'attention')) return 'attention';
  return 'healthy';
}
