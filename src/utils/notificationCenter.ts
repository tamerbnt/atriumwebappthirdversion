import type {
  AppNotification,
  BusinessCategory,
  NotificationCategory,
  NotificationNavTarget,
  NotificationOccurrence,
  SupportedLanguage,
  ToastSyncStatus,
  ToastType,
} from '../types/index';
import {
  ALGERIA_TIMEZONE,
  resolveTaskTargetScreen,
  TASK_LINK_REGISTRY,
} from './categoryContextRegistry';
import { t } from './i18n';
import {
  canAccessRoute,
  resolveSemanticRoute,
  type RolePermissionState,
} from './routePermissions';
import { normalizeBusinessCategory } from './staffRules';

export const MAX_NOTIFICATION_GROUPS_PER_WORKSPACE = 200;
export const MAX_OCCURRENCES_PER_GROUP = 25;
export const NOTIFICATION_SOUND_COOLDOWN_MS = 2500;
export const NOTIFICATION_RELATIVE_DAY_CUTOFF = 7;
export const DEFAULT_NOTIFICATION_TIMEZONE = ALGERIA_TIMEZONE;
export const NOTIFICATION_DROPDOWN_Z_INDEX = 99999;

export const NOTIFICATION_POPOVER_ATTR = 'data-atr-notif-popover';
export const NOTIFICATION_TRIGGER_ATTR = 'data-atr-notif-trigger';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value?: string | null): value is string {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

/**
 * Pure deterministic UUID v4-shaped identifier shared across client and server
 * so retries/realtime inserts map to the exact same row without colliding.
 */
export function buildDeterministicNotificationUuid(seed: string): string {
  const input = String(seed || '').trim();
  const h = [0x811c9dc5, 0x9e3779b1, 0x85ebca6b, 0xc2b2ae35];
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h[0] = Math.imul(h[0] ^ ch, 0x01000193) >>> 0;
    h[1] = Math.imul(h[1] ^ (ch + i), 0x27d4eb2d) >>> 0;
    h[2] = Math.imul(h[2] ^ (ch * 31 + i), 0x165667b1) >>> 0;
    h[3] = Math.imul(h[3] ^ (ch * 17 ^ (i << 2)), 0x85ebca77) >>> 0;
  }
  const hex = h.map((v) => v.toString(16).padStart(8, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function isRealServerNotificationId(
  id?: string | null,
  serverId?: string | null
): boolean {
  if (isValidUuid(serverId)) return true;
  if (isValidUuid(id)) return true;
  return false;
}

export function resolveServerNotificationId(
  notif: Pick<AppNotification, 'id' | 'serverId'>
): string | null {
  if (isValidUuid(notif.serverId)) return notif.serverId.trim();
  if (isValidUuid(notif.id)) return notif.id.trim();
  return null;
}

export function deriveNotificationBucketFromKind(
  kind?: string | null,
  severity?: ToastType | string | null,
  syncStatus?: ToastSyncStatus | null
): NotificationCategory {
  if (severity === 'error' || severity === 'warning') return 'alert';
  if (syncStatus) return 'system';
  const k = String(kind || '').trim().toLowerCase();
  if (
    k === 'task_overdue' ||
    k === 'task_blocked_or_escalated' ||
    k === 'delivery_dead_letter_alert' ||
    k === 'reward_expiry_notice' ||
    k.includes('alert') ||
    k.includes('overdue')
  ) {
    return 'alert';
  }
  if (
    k.startsWith('sync_') ||
    k.startsWith('system_') ||
    k.startsWith('backup_')
  ) {
    return 'system';
  }
  return 'activity';
}

export function normalizeGroupSegment(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':uuid')
    .slice(0, 96);
}

export interface NotificationGroupKeyInput {
  explicitKey?: string;
  businessId?: string;
  branchId?: string;
  category?: NotificationCategory;
  type?: ToastType;
  kind?: string;
  table?: string;
  title?: string;
  entityLabel?: string;
  entityId?: string;
  targetScreen?: string;
}

export function computeNotificationGroupKey(input: NotificationGroupKeyInput): string {
  if (input.explicitKey && input.explicitKey.trim()) {
    return input.explicitKey.trim();
  }
  const biz = normalizeGroupSegment(input.businessId) || 'global';
  const branch = normalizeGroupSegment(input.branchId) || biz;
  const bucket = input.category || 'activity';
  const sev = input.type || 'info';
  const kind = normalizeGroupSegment(input.kind);
  const entityId = normalizeGroupSegment(input.entityId);
  const entity = entityId || normalizeGroupSegment(input.entityLabel);
  const table = normalizeGroupSegment(input.table);
  const title = normalizeGroupSegment(input.title);
  const screen = normalizeGroupSegment(input.targetScreen);

  // Distinct domain entities with explicit entityId (e.g., separate website orders)
  // keep separate groups so individual orders never vanish behind one row.
  if (entityId && (kind === 'site_new_order' || kind === 'site_new_submission' || kind === 'task_assigned')) {
    return `${biz}|${branch}|${kind}|${entityId}`;
  }

  return [biz, branch, bucket, sev, kind || table || screen || 'general', title || entity || 'event'].join('|');
}

export function isNotificationInWorkspace(
  notif: Pick<AppNotification, 'businessId' | 'branchId'>,
  activeBusinessId?: string | null,
  activeBranchId?: string | null
): boolean {
  const biz = String(activeBusinessId || '').trim();
  if (!biz) return !notif.businessId;
  if (!notif.businessId) return false;
  if (notif.businessId !== biz) return false;

  const branch = String(activeBranchId || '').trim() || biz;
  const notifBranch = String(notif.branchId || '').trim() || biz;
  return notifBranch === branch;
}

export function isNotificationInInbox(notif: AppNotification): boolean {
  return !notif.archivedAt;
}

export function isNotificationInHistory(notif: AppNotification): boolean {
  return Boolean(notif.archivedAt) || Boolean(notif.read);
}

export function normalizeLegacyNotification(raw: unknown): AppNotification | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<AppNotification>;
  const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
  if (!id) return null;

  const createdAt =
    typeof rec.createdAt === 'number' && Number.isFinite(rec.createdAt)
      ? rec.createdAt
      : Date.now();
  const lastOccurredAt =
    typeof rec.lastOccurredAt === 'number' && Number.isFinite(rec.lastOccurredAt)
      ? rec.lastOccurredAt
      : createdAt;
  const firstOccurredAt =
    typeof rec.firstOccurredAt === 'number' && Number.isFinite(rec.firstOccurredAt)
      ? rec.firstOccurredAt
      : createdAt;
  const type: ToastType =
    rec.type === 'error' || rec.type === 'warning' || rec.type === 'success' || rec.type === 'info'
      ? rec.type
      : 'info';
  const category: NotificationCategory =
    rec.category === 'alert' || rec.category === 'activity' || rec.category === 'system'
      ? rec.category
      : deriveNotificationBucketFromKind(rec.kind, type, rec.syncStatus);
  const title = typeof rec.title === 'string' ? rec.title : '';
  const message = typeof rec.message === 'string' ? rec.message : '';
  const count =
    typeof rec.count === 'number' && Number.isFinite(rec.count) && rec.count >= 1
      ? Math.floor(rec.count)
      : 1;

  const navTarget: NotificationNavTarget | undefined =
    rec.navTarget && typeof rec.navTarget === 'object'
      ? {
          linkType: rec.navTarget.linkType,
          targetScreen: rec.navTarget.targetScreen || rec.targetScreen,
          linkUrl: rec.navTarget.linkUrl,
          entityId: rec.navTarget.entityId,
          entityLabel: rec.navTarget.entityLabel || rec.entityLabel,
          labelKey: rec.navTarget.labelKey,
        }
      : rec.targetScreen || rec.action?.targetScreen
      ? {
          targetScreen: rec.targetScreen || rec.action?.targetScreen,
          entityLabel: rec.entityLabel,
        }
      : undefined;

  const occurrences: NotificationOccurrence[] =
    Array.isArray(rec.occurrences) && rec.occurrences.length > 0
      ? rec.occurrences.slice(0, MAX_OCCURRENCES_PER_GROUP)
      : [
          {
            id: `${id}_occ_0`,
            timestamp: lastOccurredAt,
            message,
            entityLabel: rec.entityLabel,
            navTarget,
          },
        ];

  const groupKey =
    typeof rec.groupKey === 'string' && rec.groupKey.trim()
      ? rec.groupKey.trim()
      : computeNotificationGroupKey({
          businessId: rec.businessId,
          branchId: rec.branchId,
          category,
          type,
          kind: rec.kind,
          table: rec.table,
          title,
          entityLabel: rec.entityLabel,
          entityId: navTarget?.entityId,
          targetScreen: navTarget?.targetScreen || rec.targetScreen,
        });

  return {
    id,
    serverId: resolveServerNotificationId({ id, serverId: rec.serverId }) || undefined,
    accountId: rec.accountId,
    businessId: rec.businessId,
    branchId: rec.branchId,
    staffId: rec.staffId,
    businessCategory: rec.businessCategory,
    groupKey,
    count,
    firstOccurredAt,
    lastOccurredAt,
    occurrences,
    kind: rec.kind,
    sourceLabelKey: rec.sourceLabelKey,
    entityLabel: rec.entityLabel,
    table: rec.table,
    syncStatus: rec.syncStatus,
    title,
    message,
    type,
    category,
    read: Boolean(rec.read),
    readAt: typeof rec.readAt === 'number' ? rec.readAt : rec.read ? lastOccurredAt : null,
    archivedAt: typeof rec.archivedAt === 'number' ? rec.archivedAt : null,
    createdAt,
    targetScreen: navTarget?.targetScreen || rec.targetScreen,
    navTarget,
    // Drop non-serializable callbacks when hydrating legacy rows
    action: undefined,
  };
}

function enforceWorkspaceCap(
  list: AppNotification[],
  maxPerWorkspace: number
): AppNotification[] {
  const counts = new Map<string, number>();
  const kept: AppNotification[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const wsKey = `${item.businessId || 'global'}|${item.branchId || item.businessId || 'global'}`;
    const current = counts.get(wsKey) || 0;
    if (current < maxPerWorkspace) {
      counts.set(wsKey, current + 1);
      kept.push(item);
    }
  }
  return kept;
}

export function upsertGroupedNotification(
  existingList: AppNotification[],
  incoming: AppNotification,
  options?: {
    maxPerWorkspace?: number;
    maxOccurrences?: number;
    isRemoteHydration?: boolean;
  }
): { list: AppNotification[]; merged: AppNotification; wasNew: boolean; incremented: boolean } {
  const maxPerWorkspace = options?.maxPerWorkspace ?? MAX_NOTIFICATION_GROUPS_PER_WORKSPACE;
  const maxOccurrences = options?.maxOccurrences ?? MAX_OCCURRENCES_PER_GROUP;
  const isRemoteHydration = Boolean(options?.isRemoteHydration);

  const incomingGroupKey =
    incoming.groupKey ||
    computeNotificationGroupKey({
      businessId: incoming.businessId,
      branchId: incoming.branchId,
      category: incoming.category,
      type: incoming.type,
      kind: incoming.kind,
      table: incoming.table,
      title: incoming.title,
      entityLabel: incoming.entityLabel,
      entityId: incoming.navTarget?.entityId,
      targetScreen: incoming.navTarget?.targetScreen || incoming.targetScreen,
    });

  // Exact ID match (deterministic idempotency — no duplicate increments)
  const exactIdx = existingList.findIndex(
    (n) =>
      n.id === incoming.id ||
      (incoming.serverId && n.serverId && n.serverId === incoming.serverId)
  );
  if (exactIdx !== -1) {
    const prev = existingList[exactIdx];
    const updated: AppNotification = {
      ...prev,
      serverId: incoming.serverId || prev.serverId,
      businessId: incoming.businessId || prev.businessId,
      branchId: incoming.branchId || prev.branchId,
      accountId: incoming.accountId || prev.accountId,
      businessCategory: incoming.businessCategory || prev.businessCategory,
      navTarget: incoming.navTarget || prev.navTarget,
      targetScreen: incoming.targetScreen || prev.targetScreen,
      action: incoming.action || prev.action,
      read: isRemoteHydration ? Boolean(prev.read || incoming.read) : prev.read,
      readAt: prev.readAt ?? incoming.readAt ?? null,
      archivedAt: isRemoteHydration
        ? (prev.archivedAt ?? incoming.archivedAt ?? null)
        : prev.archivedAt,
    };
    const nextList = [...existingList];
    nextList[exactIdx] = updated;
    return { list: nextList, merged: updated, wasNew: false, incremented: false };
  }

  // Group-key match (collapse recurring alerts into one row with count + occurrence log)
  const groupIdx = existingList.findIndex(
    (n) =>
      n.groupKey === incomingGroupKey &&
      (n.businessId || '') === (incoming.businessId || '') &&
      (n.branchId || n.businessId || '') === (incoming.branchId || incoming.businessId || '')
  );

  if (groupIdx !== -1) {
    const prev = existingList[groupIdx];
    const incomingTs = incoming.lastOccurredAt || incoming.createdAt || Date.now();
    const prevTs = prev.lastOccurredAt || prev.createdAt || 0;
    const incomingCount = Math.max(1, incoming.count || 1);
    const nextCount = isRemoteHydration
      ? Math.max(prev.count || 1, incomingCount)
      : (prev.count || 1) + incomingCount;

    const newOcc: NotificationOccurrence = {
      id: `${incoming.id}_occ_${incomingTs}`,
      timestamp: incomingTs,
      message: incoming.message,
      entityLabel: incoming.entityLabel,
      navTarget: incoming.navTarget,
    };
    const prevOccs = Array.isArray(prev.occurrences) ? prev.occurrences : [];
    const dedupedOccs = prevOccs.some((o) => o.id === newOcc.id)
      ? prevOccs
      : [newOcc, ...prevOccs]
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, maxOccurrences);

    const isNewerOccurrence = incomingTs >= prevTs;
    const merged: AppNotification = {
      ...prev,
      serverId: incoming.serverId || prev.serverId,
      title: isNewerOccurrence ? incoming.title : prev.title,
      message: isNewerOccurrence ? incoming.message : prev.message,
      type: incoming.type === 'error' || prev.type === 'error' ? 'error' : incoming.type,
      count: nextCount,
      firstOccurredAt: Math.min(prev.firstOccurredAt || prev.createdAt, incomingTs),
      lastOccurredAt: Math.max(prevTs, incomingTs),
      createdAt: Math.max(prev.createdAt, incomingTs),
      occurrences: dedupedOccs,
      entityLabel: incoming.entityLabel || prev.entityLabel,
      table: incoming.table || prev.table,
      syncStatus: incoming.syncStatus || prev.syncStatus,
      navTarget: incoming.navTarget || prev.navTarget,
      targetScreen: incoming.targetScreen || prev.targetScreen,
      action: incoming.action || prev.action,
      // Recurrence rule: a new matching live occurrence re-surfaces read/archived groups
      read: isRemoteHydration ? Boolean(prev.read && incoming.read) : Boolean(incoming.read),
      readAt: isRemoteHydration ? (prev.readAt ?? incoming.readAt ?? null) : incoming.read ? incomingTs : null,
      archivedAt: isRemoteHydration ? (prev.archivedAt ?? incoming.archivedAt ?? null) : null,
    };

    const rest = existingList.filter((_, idx) => idx !== groupIdx);
    const nextList = [merged, ...rest].sort(
      (a, b) => (b.lastOccurredAt || b.createdAt) - (a.lastOccurredAt || a.createdAt)
    );
    return {
      list: enforceWorkspaceCap(nextList, maxPerWorkspace),
      merged,
      wasNew: false,
      incremented: !isRemoteHydration,
    };
  }

  // Brand-new group
  const ts = incoming.lastOccurredAt || incoming.createdAt || Date.now();
  const created: AppNotification = {
    ...incoming,
    groupKey: incomingGroupKey,
    count: Math.max(1, incoming.count || 1),
    firstOccurredAt: incoming.firstOccurredAt || ts,
    lastOccurredAt: ts,
    occurrences:
      Array.isArray(incoming.occurrences) && incoming.occurrences.length > 0
        ? incoming.occurrences.slice(0, maxOccurrences)
        : [
            {
              id: `${incoming.id}_occ_${ts}`,
              timestamp: ts,
              message: incoming.message,
              entityLabel: incoming.entityLabel,
              navTarget: incoming.navTarget,
            },
          ],
  };

  const nextList = [created, ...existingList].sort(
    (a, b) => (b.lastOccurredAt || b.createdAt) - (a.lastOccurredAt || a.createdAt)
  );
  return {
    list: enforceWorkspaceCap(nextList, maxPerWorkspace),
    merged: created,
    wasNew: true,
    incremented: false,
  };
}

export function resolveNotificationSourceLabel(
  notif: AppNotification,
  activeCategory: BusinessCategory | string,
  language: SupportedLanguage
): string {
  const cat = normalizeBusinessCategory(notif.businessCategory || activeCategory);
  if (notif.sourceLabelKey) {
    const localized = t(notif.sourceLabelKey, language);
    if (localized && localized !== notif.sourceLabelKey) return localized;
  }

  const linkType = notif.navTarget?.linkType;
  if (linkType) {
    const meta = TASK_LINK_REGISTRY.find(
      (entry) =>
        entry.linkType === linkType &&
        entry.categories.includes(cat as BusinessCategory)
    ) || TASK_LINK_REGISTRY.find((entry) => entry.linkType === linkType);
    if (meta) {
      return language === 'ar' ? meta.labelAr : language === 'fr' ? meta.labelFr : meta.labelEn;
    }
  }

  const k = String(notif.kind || '').toLowerCase();
  if (k === 'site_new_order') return t('notif_source_website_order', language);
  if (k === 'site_new_submission') return t('notif_source_website_request', language);
  if (k.startsWith('task_') || k === 'routine_checklist_due') {
    return t('notif_source_tasks', language);
  }
  if (k === 'reward_expiry_notice') return t('notif_source_rewards', language);
  if (k === 'delivery_dead_letter_alert') return t('notif_source_delivery', language);
  if (notif.syncStatus || notif.category === 'system') return t('notif_source_sync', language);
  if (notif.category === 'alert') return t('notif_source_alert', language);
  return t('notif_source_activity', language);
}

export function resolveNotificationSeverityLabel(
  type: ToastType,
  language: SupportedLanguage
): string {
  switch (type) {
    case 'error':
      return t('notif_sev_error', language);
    case 'warning':
      return t('notif_sev_warning', language);
    case 'success':
      return t('notif_sev_success', language);
    default:
      return t('notif_sev_info', language);
  }
}

export interface ResolvedNotificationNav {
  allowed: boolean;
  targetScreen: string | null;
  label: string;
  linkUrl?: string;
  submissionId?: string;
}

export function extractSubmissionIdFromLinkUrl(linkUrl?: string | null): string | undefined {
  if (!linkUrl) return undefined;
  try {
    const queryIdx = linkUrl.indexOf('?');
    if (queryIdx === -1) return undefined;
    const params = new URLSearchParams(linkUrl.slice(queryIdx + 1));
    const sub = params.get('submission');
    return sub && sub.trim() ? sub.trim() : undefined;
  } catch {
    return undefined;
  }
}

export function resolveNotificationNavigation(
  notif: AppNotification,
  activeCategory: BusinessCategory | string,
  permState: RolePermissionState,
  language: SupportedLanguage
): ResolvedNotificationNav {
  const cat = normalizeBusinessCategory(activeCategory);
  const nav = notif.navTarget;
  const linkUrl = nav?.linkUrl;
  const submissionId =
    extractSubmissionIdFromLinkUrl(linkUrl) ||
    (nav?.linkType === 'site_submission' ? nav.entityId : undefined);

  let targetScreen: string | null = nav?.targetScreen || notif.targetScreen || null;
  if (!targetScreen && nav?.linkType) {
    targetScreen = resolveTaskTargetScreen(cat, nav.linkType);
  }
  if (!targetScreen && linkUrl) {
    if (linkUrl.startsWith('/website')) targetScreen = 'website';
    else if (linkUrl.startsWith('/tasks')) targetScreen = 'tasks';
    else if (linkUrl.startsWith('/finance') || linkUrl.startsWith('/invoices')) {
      targetScreen = resolveSemanticRoute(cat, {}, 'finance');
    }
  }

  // Remap generic semantic target names for the active vertical category
  if (targetScreen === 'finance') {
    targetScreen = resolveSemanticRoute(cat, {}, 'finance');
  } else if (targetScreen === 'clients' && cat === 'trading_commercial') {
    targetScreen = 'trading_directory';
  }

  if (!targetScreen) {
    return { allowed: false, targetScreen: null, label: t('notif_open_record', language) };
  }

  const allowed = canAccessRoute(cat, permState, targetScreen);
  const label = nav?.labelKey
    ? t(nav.labelKey, language)
    : targetScreen === 'website'
    ? t('notif_open_website_inbox', language)
    : targetScreen === 'tasks'
    ? t('notif_open_tasks', language)
    : targetScreen === 'crm'
    ? t('notif_open_crm', language)
    : targetScreen === 'mfg_workstation'
    ? t('notif_open_workstation', language)
    : t('notif_open_record', language);

  return {
    allowed,
    targetScreen,
    label,
    linkUrl,
    submissionId,
  };
}

function getIntlLocale(language: SupportedLanguage): string {
  if (language === 'ar') return 'ar-DZ';
  if (language === 'fr') return 'fr-FR';
  return 'en-GB';
}

export function formatNotificationRelativeTime(
  timestamp: number,
  language: SupportedLanguage,
  timeZone: string = DEFAULT_NOTIFICATION_TIMEZONE,
  nowMs: number = Date.now()
): string {
  const safeTs = Number.isFinite(timestamp) ? timestamp : nowMs;
  const diffMs = Math.max(0, nowMs - safeTs);
  const mins = Math.floor(diffMs / 60000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);

  if (mins < 1) return t('notif_time_just_now', language);
  if (mins < 60) return t('notif_time_mins_ago', language, { count: String(mins) });
  if (hours < 24) return t('notif_time_hours_ago', language, { count: String(hours) });
  if (days < NOTIFICATION_RELATIVE_DAY_CUTOFF) {
    return t('notif_time_days_ago', language, { count: String(days) });
  }

  try {
    return new Intl.DateTimeFormat(getIntlLocale(language), {
      timeZone,
      day: '2-digit',
      month: 'short',
    }).format(new Date(safeTs));
  } catch {
    return t('notif_time_days_ago', language, { count: String(days) });
  }
}

export function formatNotificationExactTime(
  timestamp: number,
  language: SupportedLanguage,
  timeZone: string = DEFAULT_NOTIFICATION_TIMEZONE
): string {
  const safeTs = Number.isFinite(timestamp) ? timestamp : Date.now();
  try {
    return new Intl.DateTimeFormat(getIntlLocale(language), {
      timeZone,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(safeTs));
  } catch {
    return new Date(safeTs).toLocaleString();
  }
}
