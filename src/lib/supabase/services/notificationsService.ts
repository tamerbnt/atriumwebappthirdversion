import { isTasksModuleEnabled } from '../../../config/featureFlags';
import { getLocalStorageItem, setLocalStorageItem } from '../../../config/localStorageRegistry';
import {
  buildNotificationDefaultsForPreset,
  formatNotificationForExternalChannel,
} from '../../../utils/categoryContextRegistry';
import {
  buildDeterministicNotificationUuid,
  computeNotificationGroupKey,
  deriveNotificationBucketFromKind,
  isValidUuid,
} from '../../../utils/notificationCenter';
import { getSupabaseClient, isSupabaseConfigured, toValidUuid } from '../client';
import { buildTraceEnvelope, recordSyncOutcome, syncCoordinator } from '../syncCoordinator';
import type {
  AppNotification,
  BusinessCategory,
  NotificationChannel,
  NotificationKind,
  NotificationNavTarget,
  NotificationPreferenceItem,
  NotificationPreset,
  ReminderQuietHoursConfig,
  SupportedLanguage,
  ToastType,
} from '../../../types/index';

const SCHEMA_OPTIONAL_ERROR_CODES = new Set(['42P01', 'PGRST205', '42703', '42501']);
let activeNotificationsFetchSeq = 0;

function readAllPrefs(): NotificationPreferenceItem[] {
  const raw = getLocalStorageItem('atrium_notification_prefs_v1');
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as NotificationPreferenceItem[]) : [];
  } catch {
    return [];
  }
}

function writeAllPrefs(items: NotificationPreferenceItem[]): void {
  try {
    setLocalStorageItem('atrium_notification_prefs_v1', JSON.stringify(items));
  } catch {
    // ignore quota error
  }
}

function mapPrefFromDb(row: Record<string, unknown>): NotificationPreferenceItem {
  return {
    id: String(row.id || ''),
    businessId: String(row.business_id || ''),
    staffId: String(row.staff_id || ''),
    kind: String(row.kind || 'task_assigned') as NotificationKind,
    inAppEnabled: Boolean(row.in_app_enabled ?? true),
    emailEnabled: Boolean(row.email_enabled ?? false),
    webPushEnabled: Boolean(row.web_push_enabled ?? false),
    preset: (row.preset || 'recommended') as NotificationPreset,
  };
}

function mapNotificationRowFromDb(
  row: Record<string, unknown>,
  fallbackBusinessId: string,
  fallbackBranchId: string
): AppNotification {
  const id = String(row.id || '');
  const createdMs = row.created_at ? new Date(String(row.created_at)).getTime() : Date.now();
  const updatedMs = row.updated_at ? new Date(String(row.updated_at)).getTime() : createdMs;
  const firstOccurredAt = row.first_occurred_at
    ? new Date(String(row.first_occurred_at)).getTime()
    : createdMs;
  const lastOccurredAt = row.last_occurred_at
    ? new Date(String(row.last_occurred_at)).getTime()
    : updatedMs;
  const readAt = row.read_at ? new Date(String(row.read_at)).getTime() : null;
  const archivedAt = row.archived_at ? new Date(String(row.archived_at)).getTime() : null;
  const kind = row.kind ? String(row.kind) : undefined;
  const rawSeverity = String(row.severity || '').toLowerCase();
  const severity: ToastType =
    rawSeverity === 'error' || rawSeverity === 'warning' || rawSeverity === 'success' || rawSeverity === 'info'
      ? (rawSeverity as ToastType)
      : kind && (kind.includes('alert') || kind.includes('overdue') || kind.includes('blocked'))
      ? 'warning'
      : 'info';
  const rawBucket = String(row.notif_category || '').toLowerCase();
  const bucket =
    rawBucket === 'alert' || rawBucket === 'activity' || rawBucket === 'system'
      ? rawBucket
      : deriveNotificationBucketFromKind(kind, severity);
  const businessId = String(row.business_id || fallbackBusinessId);
  const branchId = String(row.branch_id || fallbackBranchId || businessId);
  const businessCategory = row.category ? String(row.category) : undefined;
  const linkUrl = row.link_url ? String(row.link_url) : undefined;
  const rawNav = row.nav_target && typeof row.nav_target === 'object' ? (row.nav_target as NotificationNavTarget) : undefined;
  const navTarget: NotificationNavTarget | undefined =
    rawNav ||
    (linkUrl
      ? {
          linkUrl,
          targetScreen: linkUrl.startsWith('/website')
            ? 'website'
            : linkUrl.startsWith('/tasks')
            ? 'tasks'
            : undefined,
        }
      : undefined);
  const title = String(row.title || '');
  const message = String(row.body || '');
  const entityLabel = row.entity_label ? String(row.entity_label) : navTarget?.entityLabel;
  const count =
    typeof row.occurrence_count === 'number' && Number.isFinite(row.occurrence_count) && row.occurrence_count >= 1
      ? Math.floor(row.occurrence_count)
      : 1;
  const groupKey = row.group_key
    ? String(row.group_key)
    : computeNotificationGroupKey({
        businessId,
        branchId,
        category: bucket,
        type: severity,
        kind,
        title,
        entityLabel,
        entityId: navTarget?.entityId,
        targetScreen: navTarget?.targetScreen,
      });

  return {
    id,
    serverId: isValidUuid(id) ? id : undefined,
    accountId: row.account_id ? String(row.account_id) : undefined,
    businessId,
    branchId,
    staffId: row.staff_id ? String(row.staff_id) : undefined,
    businessCategory,
    groupKey,
    count,
    firstOccurredAt: Number.isFinite(firstOccurredAt) ? firstOccurredAt : createdMs,
    lastOccurredAt: Number.isFinite(lastOccurredAt) ? lastOccurredAt : createdMs,
    occurrences: [
      {
        id: `${id}_occ_${Number.isFinite(lastOccurredAt) ? lastOccurredAt : createdMs}`,
        timestamp: Number.isFinite(lastOccurredAt) ? lastOccurredAt : createdMs,
        message,
        entityLabel,
        navTarget,
      },
    ],
    kind,
    entityLabel,
    title,
    message,
    type: severity,
    category: bucket,
    read: Boolean(row.is_read),
    readAt: readAt && Number.isFinite(readAt) ? readAt : row.is_read ? lastOccurredAt : null,
    archivedAt: archivedAt && Number.isFinite(archivedAt) ? archivedAt : null,
    createdAt: Number.isFinite(createdMs) ? createdMs : Date.now(),
    targetScreen: navTarget?.targetScreen,
    navTarget,
  };
}

function isWithinQuietHoursNow(
  quietHours?: Pick<
    ReminderQuietHoursConfig,
    'enabled' | 'startTime' | 'endTime' | 'allowInAppDuringQuiet'
  >
): boolean {
  if (!quietHours?.enabled) return false;
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const start = quietHours.startTime || '21:00';
  const end = quietHours.endTime || '08:00';
  if (start <= end) {
    return hhmm >= start && hhmm < end;
  }
  return hhmm >= start || hhmm < end;
}

export const notificationsService = {
  async fetchPrefsForBusiness(
    businessId: string,
    staffId?: string,
    accountId?: string
  ): Promise<NotificationPreferenceItem[]> {
    const client = getSupabaseClient();
    if (!client || !isSupabaseConfigured() || !isTasksModuleEnabled(accountId)) {
      return staffId
        ? notificationsService.loadPrefsForStaff(businessId, staffId)
        : readAllPrefs().filter((p) => p.businessId === businessId);
    }

    try {
      let query = (client as any)
        .from('notification_prefs')
        .select('*')
        .eq('business_id', toValidUuid(businessId))
        .is('deleted_at', null);
      if (staffId) {
        query = query.eq('staff_id', toValidUuid(staffId));
      }
      const { data, error } = await query.limit(500);
      if (error) throw error;
      const mapped = Array.isArray(data) ? data.map(mapPrefFromDb) : [];
      const others = readAllPrefs().filter((p) =>
        staffId
          ? !(p.businessId === businessId && p.staffId === staffId)
          : p.businessId !== businessId
      );
      writeAllPrefs([...others, ...mapped]);
      return mapped;
    } catch (err: any) {
      const msg = err?.message || String(err);
      console.warn('[notificationsService] fetchPrefsForBusiness failed:', msg, err);
      recordSyncOutcome('notification_prefs', undefined, {
        success: false,
        queued: false,
        permanentError: SCHEMA_OPTIONAL_ERROR_CODES.has(String(err?.code || '')),
        error: msg,
      });
      return staffId
        ? notificationsService.loadPrefsForStaff(businessId, staffId)
        : readAllPrefs().filter((p) => p.businessId === businessId);
    }
  },

  async fetchNotificationsForWorkspace(params: {
    businessId: string;
    branchId?: string;
    limit?: number;
  }): Promise<{ ok: boolean; stale?: boolean; items: AppNotification[]; error?: string }> {
    const client = getSupabaseClient();
    const requestSeq = ++activeNotificationsFetchSeq;
    if (!client || !isSupabaseConfigured() || !params.businessId) {
      return { ok: true, items: [] };
    }

    const bizUuid = toValidUuid(params.businessId);
    const branchId = params.branchId || params.businessId;
    const branchUuid = toValidUuid(branchId);
    const limit = Math.min(Math.max(params.limit || 200, 1), 500);

    try {
      const runQuery = async (orderByExtended: boolean) => {
        const query = (client as any)
          .from('notifications')
          .select('*')
          .eq('business_id', bizUuid)
          .eq('branch_id', branchUuid)
          .is('deleted_at', null)
          .order(orderByExtended ? 'last_occurred_at' : 'updated_at', { ascending: false })
          .limit(limit);
        return query;
      };

      let { data, error } = await runQuery(true);
      if (error && String(error?.code || '') === '42703') {
        ({ data, error } = await runQuery(false));
      }

      if (requestSeq !== activeNotificationsFetchSeq) {
        return { ok: true, stale: true, items: [] };
      }

      if (error) {
        const code = String(error?.code || '');
        if (SCHEMA_OPTIONAL_ERROR_CODES.has(code)) {
          return { ok: true, items: [] };
        }
        return { ok: false, items: [], error: error.message || String(error) };
      }

      const rows = Array.isArray(data) ? data : [];
      const items = rows.map((row) =>
        mapNotificationRowFromDb(row as Record<string, unknown>, params.businessId, branchId)
      );
      return { ok: true, items };
    } catch (err: any) {
      if (requestSeq !== activeNotificationsFetchSeq) {
        return { ok: true, stale: true, items: [] };
      }
      return { ok: false, items: [], error: err?.message || String(err) };
    }
  },

  async syncPrefsToSupabase(
    items: NotificationPreferenceItem[],
    ctx?: { accountId?: string; branchId?: string }
  ): Promise<void> {
    if (!isSupabaseConfigured() || !isTasksModuleEnabled(ctx?.accountId)) return;
    await Promise.all(
      items.map((item) => {
        const trace = buildTraceEnvelope({
          accountId: ctx?.accountId,
          businessId: item.businessId,
          branchId: ctx?.branchId || item.businessId,
          staffId: item.staffId,
        });
        const payload = {
          id: toValidUuid(item.id),
          account_id: trace.account_id,
          business_id: toValidUuid(item.businessId),
          staff_id: toValidUuid(item.staffId),
          kind: item.kind,
          in_app_enabled: Boolean(item.inAppEnabled),
          email_enabled: Boolean(item.emailEnabled),
          web_push_enabled: Boolean(item.webPushEnabled),
          preset: item.preset,
          updated_at: trace.updated_at,
          deleted_at: null,
        };
        return syncCoordinator.mutateOrQueueUpsert('notification_prefs', payload, {
          onConflict: 'business_id,staff_id,kind',
          entityType: 'NotificationPref',
          entityLabel: `${item.staffId}:${item.kind}`,
          localData: payload,
        });
      })
    );
  },

  loadPrefsForStaff(
    businessId: string,
    staffId: string,
    defaultPreset: Exclude<NotificationPreset, 'custom'> = 'recommended'
  ): NotificationPreferenceItem[] {
    const all = readAllPrefs();
    const existing = all.filter(
      (p) => p.businessId === businessId && p.staffId === staffId
    );
    if (existing.length > 0) return existing;

    const defaults = buildNotificationDefaultsForPreset(
      businessId,
      staffId,
      defaultPreset
    );
    writeAllPrefs([...all, ...defaults]);
    return defaults;
  },

  applyPreset(
    businessId: string,
    staffId: string,
    preset: Exclude<NotificationPreset, 'custom'>,
    ctx?: { accountId?: string; branchId?: string }
  ): NotificationPreferenceItem[] {
    const nextForStaff = buildNotificationDefaultsForPreset(
      businessId,
      staffId,
      preset
    );
    const others = readAllPrefs().filter(
      (p) => !(p.businessId === businessId && p.staffId === staffId)
    );
    writeAllPrefs([...others, ...nextForStaff]);
    void notificationsService.syncPrefsToSupabase(nextForStaff, ctx);
    return nextForStaff;
  },

  updateKindChannelPref(params: {
    businessId: string;
    staffId: string;
    kind: NotificationKind;
    channel: NotificationChannel;
    enabled: boolean;
    accountId?: string;
    branchId?: string;
  }): NotificationPreferenceItem[] {
    const current = notificationsService.loadPrefsForStaff(
      params.businessId,
      params.staffId
    );
    const updated = current.map((item) => {
      if (item.kind !== params.kind) return item;
      return {
        ...item,
        preset: 'custom' as const,
        inAppEnabled:
          params.channel === 'in_app' ? params.enabled : item.inAppEnabled,
        emailEnabled:
          params.channel === 'email' ? params.enabled : item.emailEnabled,
        webPushEnabled:
          params.channel === 'web_push' ? params.enabled : item.webPushEnabled,
      };
    });
    const others = readAllPrefs().filter(
      (p) => !(p.businessId === params.businessId && p.staffId === params.staffId)
    );
    writeAllPrefs([...others, ...updated]);
    const changed = updated.filter((item) => item.kind === params.kind);
    void notificationsService.syncPrefsToSupabase(changed, {
      accountId: params.accountId,
      branchId: params.branchId,
    });
    return updated;
  },

  async dispatchUnifiedNotification(params: {
    notificationId: string;
    accountId: string;
    businessId: string;
    branchId?: string;
    category: BusinessCategory | string;
    staffId: string;
    kind: NotificationKind;
    title: string;
    body: string;
    recipientEmail?: string;
    language: SupportedLanguage;
    linkUrl?: string;
    severity?: ToastType;
    entityLabel?: string;
    groupKey?: string;
    navTarget?: NotificationNavTarget;
    quietHours?: Pick<
      ReminderQuietHoursConfig,
      'enabled' | 'startTime' | 'endTime' | 'allowInAppDuringQuiet'
    >;
    emitInApp?: (payload: { title: string; body: string; serverId: string }) => void;
  }): Promise<{ ok: boolean; serverId: string; channelsEnqueued: NotificationChannel[] }> {
    const prefs = notificationsService.loadPrefsForStaff(
      params.businessId,
      params.staffId
    );
    const pref = prefs.find((p) => p.kind === params.kind);
    const quietNow = isWithinQuietHoursNow(params.quietHours);
    const allowInApp =
      (!pref || pref.inAppEnabled) &&
      (!quietNow || params.quietHours?.allowInAppDuringQuiet !== false);
    const allowEmail = Boolean(pref?.emailEnabled && params.recipientEmail && !quietNow);

    const channels: NotificationChannel[] = [];
    if (allowInApp) channels.push('in_app');
    if (allowEmail) channels.push('email');

    const safeExternal = formatNotificationForExternalChannel({
      category: params.category as BusinessCategory,
      kind: params.kind,
      title: params.title,
      body: params.body,
      lang: params.language,
      channel: 'email',
    });

    const deterministicServerId = isValidUuid(params.notificationId)
      ? params.notificationId.trim()
      : buildDeterministicNotificationUuid(params.notificationId);

    // Authorized in-app staff see the real order reference & customer summary;
    // external email/push channels always receive the redacted safeExternal copy.
    if (allowInApp && params.emitInApp) {
      params.emitInApp({
        title: params.title,
        body: params.body,
        serverId: deterministicServerId,
      });
    }

    if (isSupabaseConfigured() && isTasksModuleEnabled(params.accountId)) {
      const trace = buildTraceEnvelope({
        accountId: params.accountId,
        businessId: params.businessId,
        branchId: params.branchId || params.businessId,
        staffId: params.staffId,
      });
      const dbTitle = allowEmail ? safeExternal.title : params.title;
      const dbBody = allowEmail ? safeExternal.body : params.body;
      const bucket = deriveNotificationBucketFromKind(params.kind, params.severity);
      const basePayload = {
        id: deterministicServerId,
        account_id: trace.account_id,
        business_id: toValidUuid(params.businessId),
        branch_id: trace.branch_id,
        staff_id: params.staffId ? toValidUuid(params.staffId) : null,
        kind: params.kind,
        category: String(params.category),
        title: dbTitle,
        body: dbBody,
        link_url: params.linkUrl || null,
        language: params.language,
        is_read: false,
        updated_at: trace.updated_at,
      };
      const extendedPayload = {
        ...basePayload,
        channels,
        severity: params.severity || 'info',
        notif_category: bucket,
        group_key: params.groupKey || null,
        entity_label: params.entityLabel || null,
        nav_target: params.navTarget || null,
        last_occurred_at: trace.updated_at,
      };

      void syncCoordinator.mutateOrQueueUpsert('notifications', extendedPayload, {
        onConflict: 'id',
        entityType: 'Notification',
        entityLabel: dbTitle,
        localData: basePayload,
      });
    }

    return { ok: true, serverId: deterministicServerId, channelsEnqueued: channels };
  },

  async markNotificationReadOnServer(notificationId: string, read = true): Promise<void> {
    if (!isValidUuid(notificationId)) return;
    await notificationsService.markNotificationsReadOnServer([notificationId], read);
  },

  async markNotificationsReadOnServer(notificationIds: string[], read = true): Promise<void> {
    const client = getSupabaseClient();
    if (!client || !isSupabaseConfigured()) return;
    const validIds = Array.from(new Set(notificationIds.filter(isValidUuid)));
    if (validIds.length === 0) return;

    const nowIso = new Date().toISOString();
    try {
      let { error } = await (client as any)
        .from('notifications')
        .update({
          is_read: read,
          read_at: read ? nowIso : null,
          updated_at: nowIso,
        })
        .in('id', validIds);

      if (error && String(error?.code || '') === '42703') {
        ({ error } = await (client as any)
          .from('notifications')
          .update({ is_read: read, updated_at: nowIso })
          .in('id', validIds));
      }

      if (error && !SCHEMA_OPTIONAL_ERROR_CODES.has(String(error?.code || ''))) {
        console.warn('[notificationsService] markNotificationsReadOnServer failed:', error.message);
      }
    } catch {
      // non-fatal best-effort sync
    }
  },

  async archiveNotificationsOnServer(notificationIds: string[]): Promise<void> {
    const client = getSupabaseClient();
    if (!client || !isSupabaseConfigured()) return;
    const validIds = Array.from(new Set(notificationIds.filter(isValidUuid)));
    if (validIds.length === 0) return;

    const nowIso = new Date().toISOString();
    try {
      const { error } = await (client as any)
        .from('notifications')
        .update({
          is_read: true,
          archived_at: nowIso,
          updated_at: nowIso,
        })
        .in('id', validIds);

      if (error && !SCHEMA_OPTIONAL_ERROR_CODES.has(String(error?.code || ''))) {
        console.warn('[notificationsService] archiveNotificationsOnServer failed:', error.message);
      }
    } catch {
      // non-fatal best-effort sync
    }
  },

  async clearNotificationHistoryOnServer(
    businessId: string,
    branchId?: string
  ): Promise<void> {
    const client = getSupabaseClient();
    if (!client || !isSupabaseConfigured() || !businessId) return;

    const nowIso = new Date().toISOString();
    try {
      const { error } = await (client as any)
        .from('notifications')
        .update({ deleted_at: nowIso, updated_at: nowIso })
        .eq('business_id', toValidUuid(businessId))
        .eq('branch_id', toValidUuid(branchId || businessId))
        .is('deleted_at', null);

      if (error && !SCHEMA_OPTIONAL_ERROR_CODES.has(String(error?.code || ''))) {
        console.warn('[notificationsService] clearNotificationHistoryOnServer failed:', error.message);
      }
    } catch {
      // non-fatal best-effort sync
    }
  },
};

