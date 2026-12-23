import { describe, it, expect, beforeEach } from 'vitest';
import {
  buildDeterministicNotificationUuid,
  computeNotificationGroupKey,
  deriveNotificationBucketFromKind,
  formatNotificationRelativeTime,
  isNotificationInHistory,
  isNotificationInInbox,
  isNotificationInWorkspace,
  isRealServerNotificationId,
  MAX_OCCURRENCES_PER_GROUP,
  normalizeLegacyNotification,
  resolveNotificationNavigation,
  resolveNotificationSourceLabel,
  upsertGroupedNotification,
} from '../../utils/notificationCenter';
import { isSettingsTabVisibleForContext } from '../../utils/settingsPolicyResolver';
import type { AppNotification, BusinessCategory } from '../../types/index';

const ALL_BUSINESS_CATEGORIES: readonly BusinessCategory[] = [
  'membership_session',
  'appointment_service',
  'pos_inventory',
  'education_cohort',
  'freelance_solo',
  'rental_booking',
  'trading_commercial',
  'medical_clinic',
  'auto_garage',
  'real_estate',
  'manufacturing_production',
  'legal_accounting',
  'logistics_delivery',
  'construction_contractor',
  'agriculture_farming',
  'project_milestone',
];

describe('notificationCenter core logic', () => {
  it('generates deterministic UUIDs that match valid UUID format', () => {
    const a = buildDeterministicNotificationUuid('notif_site_sub_123');
    const b = buildDeterministicNotificationUuid('notif_site_sub_123');
    const c = buildDeterministicNotificationUuid('notif_site_sub_456');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(isRealServerNotificationId(a)).toBe(true);
    expect(isRealServerNotificationId('notif-1730000000-abc12')).toBe(false);
  });

  it('derives notification bucket independently from BusinessCategory DB column', () => {
    expect(deriveNotificationBucketFromKind('site_new_order', 'info')).toBe('activity');
    expect(deriveNotificationBucketFromKind('task_overdue', 'info')).toBe('alert');
    expect(deriveNotificationBucketFromKind('sync_failed', 'info', 'error')).toBe('system');
    expect(deriveNotificationBucketFromKind('task_assigned', 'error')).toBe('alert');
  });

  it('keeps distinct website orders in separate groups while grouping identical alerts', () => {
    const orderA = computeNotificationGroupKey({
      businessId: 'biz_1',
      branchId: 'br_1',
      kind: 'site_new_order',
      entityId: 'sub_1',
      title: 'New Website Order',
    });
    const orderB = computeNotificationGroupKey({
      businessId: 'biz_1',
      branchId: 'br_1',
      kind: 'site_new_order',
      entityId: 'sub_2',
      title: 'New Website Order',
    });
    expect(orderA).not.toBe(orderB);

    const errA = computeNotificationGroupKey({
      businessId: 'biz_1',
      branchId: 'br_1',
      category: 'alert',
      type: 'error',
      table: 'invoices',
      title: 'Save failed',
    });
    const errB = computeNotificationGroupKey({
      businessId: 'biz_1',
      branchId: 'br_1',
      category: 'alert',
      type: 'error',
      table: 'invoices',
      title: 'Save failed',
    });
    expect(errA).toBe(errB);
  });

  it('merges duplicate notifications, caps occurrences, and re-surfaces archived/read items', () => {
    let list: AppNotification[] = [];
    const baseTime = 1700000000000;

    // Seed initial error
    const first = upsertGroupedNotification(list, {
      id: 'notif-1',
      businessId: 'biz_1',
      branchId: 'br_1',
      title: 'Save failed',
      message: 'Network timeout #1',
      type: 'error',
      category: 'alert',
      read: false,
      createdAt: baseTime,
    });
    list = first.list;
    expect(first.wasNew).toBe(true);
    expect(list).toHaveLength(1);
    expect(list[0].count).toBe(1);

    // Mark read & archived
    list = list.map((n) => ({ ...n, read: true, archivedAt: baseTime + 5000 }));
    expect(isNotificationInHistory(list[0])).toBe(true);
    expect(isNotificationInInbox(list[0])).toBe(false);

    // New matching occurrence arrives -> re-surfaces as unread in Inbox with count 2
    const second = upsertGroupedNotification(list, {
      id: 'notif-2',
      businessId: 'biz_1',
      branchId: 'br_1',
      title: 'Save failed',
      message: 'Network timeout #2',
      type: 'error',
      category: 'alert',
      read: false,
      createdAt: baseTime + 10000,
    });
    list = second.list;
    expect(second.incremented).toBe(true);
    expect(list).toHaveLength(1);
    expect(list[0].count).toBe(2);
    expect(list[0].read).toBe(false);
    expect(list[0].archivedAt).toBeNull();
    expect(isNotificationInInbox(list[0])).toBe(true);

    // Flood 35 occurrences -> occurrence log remains capped at MAX_OCCURRENCES_PER_GROUP
    for (let i = 3; i <= 35; i++) {
      list = upsertGroupedNotification(list, {
        id: `notif-${i}`,
        businessId: 'biz_1',
        branchId: 'br_1',
        title: 'Save failed',
        message: `Network timeout #${i}`,
        type: 'error',
        category: 'alert',
        read: false,
        createdAt: baseTime + i * 10000,
      }).list;
    }
    expect(list).toHaveLength(1);
    expect(list[0].count).toBe(35);
    expect(list[0].occurrences!.length).toBe(MAX_OCCURRENCES_PER_GROUP);
  });

  it('strictly scopes notifications to active businessId and branchId', () => {
    const n1: AppNotification = {
      id: 'a',
      businessId: 'biz_1',
      branchId: 'br_1',
      title: 'A',
      message: 'M',
      type: 'warning',
      category: 'alert',
      read: false,
      createdAt: 1,
    };
    const n2: AppNotification = {
      ...n1,
      id: 'b',
      branchId: 'br_2',
    };
    const legacyMissingScope: AppNotification = {
      ...n1,
      id: 'legacy',
      businessId: undefined,
      branchId: undefined,
    };

    expect(isNotificationInWorkspace(n1, 'biz_1', 'br_1')).toBe(true);
    expect(isNotificationInWorkspace(n1, 'biz_1', 'br_2')).toBe(false);
    expect(isNotificationInWorkspace(n2, 'biz_1', 'br_2')).toBe(true);
    expect(isNotificationInWorkspace(legacyMissingScope, 'biz_1', 'br_1')).toBe(false);
  });

  it('normalizes legacy rows by stripping non-serializable callbacks and keeping navTarget', () => {
    const normalized = normalizeLegacyNotification({
      id: 'old-1',
      title: 'Website Order',
      message: 'WEB-123',
      type: 'info',
      category: 'activity',
      read: false,
      createdAt: 1700000000000,
      targetScreen: 'website',
      action: { label: 'Open', onClick: () => undefined },
    });
    expect(normalized).not.toBeNull();
    expect(normalized!.action).toBeUndefined();
    expect(normalized!.navTarget?.targetScreen).toBe('website');
    expect(normalized!.count).toBe(1);
    expect(normalized!.occurrences?.length).toBe(1);
  });

  it('exposes notification_history tab across all categories including preferencesOnly mode', () => {
    for (const category of ALL_BUSINESS_CATEGORIES) {
      expect(
        isSettingsTabVisibleForContext({
          tab: 'notification_history',
          category,
          preferencesOnly: false,
          isOwner: true,
        })
      ).toBe(true);
      expect(
        isSettingsTabVisibleForContext({
          tab: 'notification_history',
          category,
          preferencesOnly: true,
          isOwner: false,
        })
      ).toBe(true);
    }
  });

  it('resolves localized source labels, relative timestamps, and category-safe navigation', () => {
    const notif: AppNotification = {
      id: 'n-site',
      businessId: 'biz_1',
      branchId: 'br_1',
      kind: 'site_new_order',
      title: 'New order',
      message: 'WEB-99 · Client',
      type: 'info',
      category: 'activity',
      read: false,
      createdAt: Date.now() - 5 * 60000,
      navTarget: {
        linkType: 'site_submission',
        targetScreen: 'website',
        linkUrl: '/website?submission=sub_99',
        entityId: 'sub_99',
      },
    };

    expect(resolveNotificationSourceLabel(notif, 'pos_inventory', 'en')).toBeTruthy();
    expect(resolveNotificationSourceLabel(notif, 'pos_inventory', 'fr')).toBeTruthy();
    expect(resolveNotificationSourceLabel(notif, 'pos_inventory', 'ar')).toBeTruthy();

    const now = Date.now();
    expect(formatNotificationRelativeTime(now - 2 * 60000, 'en', 'Africa/Algiers', now)).toContain('2');
    expect(formatNotificationRelativeTime(now - 2 * 60000, 'fr', 'Africa/Algiers', now)).toContain('2');
    expect(formatNotificationRelativeTime(now - 2 * 60000, 'ar', 'Africa/Algiers', now)).toContain('2');

    const nav = resolveNotificationNavigation(
      notif,
      'pos_inventory',
      {
        isOwner: true,
        isAdmin: true,
        isReadOnlyAuditor: false,
        roleKey: 'owner',
        screenOverrides: {},
      } as any,
      'en'
    );
    expect(nav.targetScreen).toBe('website');
    expect(nav.submissionId).toBe('sub_99');
  });
});

describe('notification store integration & toast filtering', () => {
  beforeEach(async () => {
    if (typeof localStorage !== 'undefined') localStorage.clear();
    const store = await import('../../services/store');
    store.atriumActions.resetAllData();
  });

  it('drops routine info/success and Undo toasts from bell while grouping error/warning toasts', async () => {
    const store = await import('../../services/store');
    const before = store.getGlobalState().notifications.length;

    store.showToast({
      type: 'success',
      title: 'Saved',
      message: 'Member saved',
    });
    store.showToast({
      type: 'info',
      title: 'Copied',
      message: 'Copied to clipboard',
    });
    store.showToast({
      type: 'warning',
      title: 'Deleted',
      message: 'Item removed',
      hasUndo: true,
      undoLabel: 'Undo',
      onUndo: () => undefined,
    });
    expect(store.getGlobalState().notifications.length).toBe(before);

    store.showToast({
      type: 'error',
      title: 'Save failed',
      message: 'Server returned 500',
      table: 'invoices',
    });
    store.showToast({
      type: 'error',
      title: 'Save failed',
      message: 'Server returned 500',
      table: 'invoices',
    });

    const after = store.getGlobalState().notifications;
    expect(after.length).toBe(before + 1);
    expect(after[0].count).toBe(2);
    expect(store.selectUnreadNotificationCountFromState(store.getGlobalState())).toBe(1);
  });
});
