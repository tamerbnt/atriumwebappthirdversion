import { useEffect, useMemo } from 'react';
import { useAtriumSelector } from '../../../services/store';
import { isNotificationInWorkspace } from '../../../utils/notificationCenter';

export type HistoryExtraTab = 'archived_tasks' | 'notifications';

const HISTORY_TAB_EVENT = 'atrium:history-tab-request';
let pendingHistoryTab: HistoryExtraTab | null = null;

export function requestHistoryTab(tab: HistoryExtraTab): void {
  pendingHistoryTab = tab;
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent<HistoryExtraTab>(HISTORY_TAB_EVENT, { detail: tab }));
  }
}

export function consumePendingHistoryTab(): HistoryExtraTab | null {
  let next = pendingHistoryTab;
  pendingHistoryTab = null;
  if (!next && typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage.getItem('atrium_pending_history_tab');
      if (stored === 'archived_tasks' || stored === 'notifications') {
        next = stored;
        window.sessionStorage.removeItem('atrium_pending_history_tab');
      }
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export function useHistoryTabRequest(onRequest: (tab: HistoryExtraTab) => void): void {
  useEffect(() => {
    const pending = consumePendingHistoryTab();
    if (pending) onRequest(pending);
    if (typeof window === 'undefined') return;
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<HistoryExtraTab>).detail;
      if (detail === 'archived_tasks' || detail === 'notifications') {
        pendingHistoryTab = null;
        onRequest(detail);
      }
    };
    window.addEventListener(HISTORY_TAB_EVENT, handler);
    return () => window.removeEventListener(HISTORY_TAB_EVENT, handler);
  }, [onRequest]);
}

export function useNotificationHistoryCount(
  businessId: string,
  branchId?: string | null
): number {
  const allNotifications = useAtriumSelector((s) => s.notifications || []);
  return useMemo(() => {
    if (!businessId) return 0;
    const safeBranchId = branchId && branchId !== 'all' && branchId !== 'All' ? branchId : businessId;
    return allNotifications.filter((n) =>
      isNotificationInWorkspace(n, businessId, safeBranchId)
    ).length;
  }, [allNotifications, businessId, branchId]);
}
