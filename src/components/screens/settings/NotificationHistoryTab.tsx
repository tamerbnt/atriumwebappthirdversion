import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  CircleCheck,
  CircleX,
  History,
  Info,
  MailOpen,
  RotateCcw,
  Search,
  Trash2,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import {
  useAtriumSelector,
  shallowEqualObjects,
  selectCurrentBusinessFromState,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  archiveNotification,
  clearNotificationHistory,
  mergeRemoteNotifications,
  openSettingsTabAction,
  setScreenAction as setScreen,
} from '../../../services/store';
import { buildPermissionStateFromAppState } from '../../../utils/auditorGuard';
import { notificationsService } from '../../../lib/supabase/services/notificationsService';
import { websiteService } from '../../../lib/supabase/services/websiteService';
import { resolveCategoryCapabilities } from '../../../utils/categoryCapabilities';
import { isRemindersEligibleCategory } from '../../../utils/settingsPolicyResolver';
import { useCanAccessScreen } from '../../../hooks/useIsReadOnlyAuditor';
import { t } from '../../../utils/i18n';
import {
  formatNotificationExactTime,
  formatNotificationRelativeTime,
  isNotificationInHistory,
  isNotificationInWorkspace,
  resolveNotificationNavigation,
  resolveNotificationSeverityLabel,
  resolveNotificationSourceLabel,
} from '../../../utils/notificationCenter';
import type { AppNotification, NotificationCategory } from '../../../types/index';

type StatusFilter = 'all' | 'unread' | 'read' | 'archived';
type CategoryFilter = 'all' | NotificationCategory;
type DateRangeFilter = 'today' | '7d' | '30d' | 'all';

const ICON_BY_TYPE: Record<string, LucideIcon> = {
  success: CircleCheck,
  error: CircleX,
  warning: TriangleAlert,
  info: Info,
};

const ICON_COLOR_BY_TYPE: Record<string, string> = {
  success: 'text-[var(--ok-fg)]',
  error: 'text-[var(--atr-danger)]',
  warning: 'text-[var(--atr-warn)]',
  info: 'text-[var(--text-2)]',
};

export interface NotificationHistoryTabProps {
  focusSection?: string | null;
  onClearFocus?: () => void;
}

export const NotificationHistoryTab: React.FC<NotificationHistoryTabProps> = ({
  onClearFocus,
}) => {
  const {
    allNotifications,
    language,
    currentBusinessId,
    currentBranchId,
    currentBusiness,
    currentBusinessConfig,
    permState,
  } = useAtriumSelector(
    (s) => ({
      allNotifications: s.notifications || [],
      language: s.language,
      currentBusinessId: s.currentBusinessId || '',
      currentBranchId: s.currentBranchId || s.currentBusinessId || '',
      currentBusiness: selectCurrentBusinessFromState(s),
      currentBusinessConfig: s.businessConfigs?.[s.currentBusinessId],
      permState: buildPermissionStateFromAppState(s),
    }),
    shallowEqualObjects
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('30d');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const isRtl = language === 'ar';
  const activeCategory = currentBusiness?.category || 'membership_session';
  const canOpenOrgSettings = useCanAccessScreen('settings');
  const remindersEligible = isRemindersEligibleCategory(
    activeCategory,
    resolveCategoryCapabilities(activeCategory, 'owner', currentBusinessConfig)
  );

  const fetchServerHistory = useCallback(async () => {
    if (!currentBusinessId) return;
    setIsLoading(true);
    setLoadError(null);
    const res = await notificationsService.fetchNotificationsForWorkspace({
      businessId: currentBusinessId,
      branchId: currentBranchId,
      limit: 200,
    });
    if (res.stale) return;
    setIsLoading(false);
    if (!res.ok) {
      setLoadError(res.error || t('notif_history_load_error', language));
      return;
    }
    if (res.items.length > 0) {
      mergeRemoteNotifications(res.items, currentBusinessId, currentBranchId);
    }
  }, [currentBusinessId, currentBranchId, language]);

  useEffect(() => {
    void fetchServerHistory();
    onClearFocus?.();
  }, [fetchServerHistory, onClearFocus]);

  const workspaceItems = useMemo(
    () =>
      allNotifications
        .filter((n) => isNotificationInWorkspace(n, currentBusinessId, currentBranchId))
        .sort((a, b) => (b.lastOccurredAt || b.createdAt) - (a.lastOccurredAt || a.createdAt)),
    [allNotifications, currentBusinessId, currentBranchId]
  );

  const filteredItems = useMemo(() => {
    const now = Date.now();
    const cutoff =
      dateRange === 'today'
        ? now - 24 * 60 * 60 * 1000
        : dateRange === '7d'
        ? now - 7 * 24 * 60 * 60 * 1000
        : dateRange === '30d'
        ? now - 30 * 24 * 60 * 60 * 1000
        : 0;
    const q = searchQuery.trim().toLowerCase();

    return workspaceItems.filter((n) => {
      const ts = n.lastOccurredAt || n.createdAt;
      if (cutoff > 0 && ts < cutoff) return false;
      if (statusFilter === 'unread' && (n.read || n.archivedAt)) return false;
      if (statusFilter === 'read' && (!n.read || n.archivedAt)) return false;
      if (statusFilter === 'archived' && !n.archivedAt) return false;
      if (categoryFilter !== 'all' && n.category !== categoryFilter) return false;
      if (q) {
        const hay = [
          n.title,
          n.message,
          n.entityLabel || '',
          resolveNotificationSourceLabel(n, activeCategory, language),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [workspaceItems, dateRange, statusFilter, categoryFilter, searchQuery, activeCategory, language]);

  const unreadCount = useMemo(
    () => workspaceItems.filter((n) => !n.read && !n.archivedAt).length,
    [workspaceItems]
  );
  const historyCount = useMemo(
    () => workspaceItems.filter(isNotificationInHistory).length,
    [workspaceItems]
  );
  const hasFilters =
    Boolean(searchQuery.trim()) ||
    statusFilter !== 'all' ||
    categoryFilter !== 'all' ||
    dateRange !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setCategoryFilter('all');
    setDateRange('all');
  };

  const handleMarkAllRead = () => {
    const serverIds = markAllNotificationsAsRead();
    if (serverIds.length > 0) {
      void notificationsService.markNotificationsReadOnServer(serverIds, true);
    }
  };

  const handleClearHistory = () => {
    const scope = clearNotificationHistory();
    if (scope.businessId) {
      void notificationsService.clearNotificationHistoryOnServer(
        scope.businessId,
        scope.branchId
      );
    }
    setConfirmingClear(false);
    setExpandedId(null);
  };

  const handleToggleExpand = (notif: AppNotification) => {
    setExpandedId((prev) => {
      const next = prev === notif.id ? null : notif.id;
      if (next && !notif.read) {
        const sid = markNotificationAsRead(notif.id, true);
        if (sid) void notificationsService.markNotificationReadOnServer(sid, true);
      }
      return next;
    });
  };

  const handleOpenNav = (notif: AppNotification, e: React.MouseEvent) => {
    e.stopPropagation();
    const nav = resolveNotificationNavigation(notif, activeCategory, permState, language);
    if (!nav.allowed || !nav.targetScreen) return;
    if (!notif.read) {
      const sid = markNotificationAsRead(notif.id, true);
      if (sid) void notificationsService.markNotificationReadOnServer(sid, true);
    }
    if (nav.targetScreen === 'website' && nav.submissionId) {
      websiteService.setPendingSubmissionDeepLink(nav.submissionId);
    }
    setScreen(nav.targetScreen as any);
  };

  const statusTabs: Array<{ id: StatusFilter; label: string }> = [
    { id: 'all', label: t('notif_status_all', language) },
    { id: 'unread', label: t('notif_status_unread', language) },
    { id: 'read', label: t('notif_status_read', language) },
    { id: 'archived', label: t('notif_status_archived', language) },
  ];

  const categoryTabs: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'all', label: t('notif_filter_all', language) },
    { id: 'alert', label: t('notif_filter_alerts', language) },
    { id: 'activity', label: t('notif_filter_activity', language) },
    { id: 'system', label: t('notif_filter_system', language) },
  ];

  const rangeTabs: Array<{ id: DateRangeFilter; label: string }> = [
    { id: 'today', label: t('notif_range_today', language) },
    { id: '7d', label: t('notif_range_7d', language) },
    { id: '30d', label: t('notif_range_30d', language) },
    { id: 'all', label: t('notif_range_all', language) },
  ];

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-xl font-semibold text-[var(--ink)]">
            {t('notif_history_title', language)}
          </h2>
          <p className="t-small text-[var(--text-2)]">
            {t('notif_history_desc', language)}
          </p>
          <div className="t-cap text-[var(--text-3)] tabular-nums flex items-center gap-1.5 pt-0.5">
            <span>{t('notif_unread_summary', language, { count: String(unreadCount) })}</span>
            <span aria-hidden="true">·</span>
            <span>{workspaceItems.length}</span>
            {currentBusiness?.name && (
              <>
                <span aria-hidden="true">·</span>
                <span>{currentBusiness.name}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="px-3.5 py-2 rounded-[10px] bg-[var(--chip)] text-[var(--ink)] t-small font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:opacity-90"
            >
              <CheckCheck size={15} strokeWidth={2} aria-hidden="true" />
              <span>{t('notif_mark_all_read', language)}</span>
            </button>
          )}
          {historyCount > 0 && !confirmingClear && (
            <button
              type="button"
              onClick={() => setConfirmingClear(true)}
              className="px-3.5 py-2 rounded-[10px] border border-[var(--atr-divider)] text-[var(--text-2)] hover:text-[var(--atr-danger)] t-small font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Trash2 size={15} strokeWidth={2} aria-hidden="true" />
              <span>{t('notif_clear_history', language)}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Clear History Confirmation */}
      {confirmingClear && (
        <div className="p-3.5 rounded-[var(--r-card,16px)] bg-[var(--chip)] flex flex-wrap items-center justify-between gap-3">
          <span className="t-small font-medium text-[var(--ink)]">
            {t('notif_confirm_clear_history', language)}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmingClear(false)}
              className="px-3 py-1.5 rounded-[10px] t-small text-[var(--text-2)] hover:text-[var(--ink)] cursor-pointer"
            >
              {t('notif_cancel', language)}
            </button>
            <button
              type="button"
              onClick={handleClearHistory}
              className="px-3.5 py-1.5 rounded-[10px] bg-[var(--atr-danger)] text-white t-small font-semibold cursor-pointer"
            >
              {t('notif_confirm', language)}
            </button>
          </div>
        </div>
      )}

      {/* Search & Segmented Filters */}
      <div className="flex flex-col gap-3 pb-1 border-b border-[var(--atr-divider)]">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              size={15}
              strokeWidth={2}
              aria-hidden="true"
              className="absolute top-1/2 -translate-y-1/2 start-3 text-[var(--text-3)] pointer-events-none"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('notif_history_search_placeholder', language)}
              className="w-full ps-9 pe-3 py-2 rounded-[10px] bg-[var(--card)] border border-[var(--atr-divider)] t-small text-[var(--ink)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--brand-accent)]"
            />
          </div>

          <div className="flex items-center gap-0.5 p-0.5 rounded-[10px] bg-[var(--chip)]">
            {statusTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-[8px] t-cap font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-[var(--card)] text-[var(--ink)] shadow-2xs'
                    : 'text-[var(--text-2)] hover:text-[var(--ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex flex-wrap items-center gap-1">
            {categoryTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-2.5 py-1 rounded-[8px] t-cap whitespace-nowrap cursor-pointer transition-colors ${
                  categoryFilter === tab.id
                    ? 'bg-[var(--chip)] text-[var(--ink)] font-semibold'
                    : 'text-[var(--text-2)] hover:text-[var(--ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            {rangeTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDateRange(tab.id)}
                className={`px-2.5 py-1 rounded-[8px] t-cap whitespace-nowrap cursor-pointer transition-colors ${
                  dateRange === tab.id
                    ? 'bg-[var(--chip)] text-[var(--ink)] font-semibold'
                    : 'text-[var(--text-2)] hover:text-[var(--ink)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Non-blocking Server Fetch Error Banner */}
      {loadError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-[var(--r-card,16px)] border border-[var(--atr-danger)]/30 bg-[var(--card)] flex items-center justify-between gap-3"
        >
          <span className="t-small text-[var(--ink)]">
            {t('notif_history_load_error', language)}
          </span>
          <button
            type="button"
            onClick={() => void fetchServerHistory()}
            className="px-3 py-1.5 rounded-[10px] bg-[var(--chip)] text-[var(--ink)] t-cap font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RotateCcw size={13} strokeWidth={2} aria-hidden="true" />
            <span>{t('notif_history_retry', language)}</span>
          </button>
        </div>
      )}

      {/* Main Flat List */}
      <div className="rounded-[var(--r-card,16px)] border border-[var(--atr-divider)] bg-[var(--card)] overflow-hidden divide-y divide-[var(--atr-divider)]">
        {isLoading && filteredItems.length === 0 ? (
          <div className="divide-y divide-[var(--atr-divider)]" aria-busy="true">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="px-4 py-3.5 flex items-center gap-3 animate-shimmer">
                <div className="w-5 h-5 rounded-md bg-[var(--chip)] shrink-0" />
                <div className="flex-1 flex flex-col gap-1.5">
                  <div className="h-3.5 w-48 rounded bg-[var(--chip)]" />
                  <div className="h-3 w-72 max-w-full rounded bg-[var(--chip)]" />
                </div>
                <div className="h-3 w-16 rounded bg-[var(--chip)] shrink-0" />
              </div>
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="px-6 py-12 flex flex-col items-center text-center gap-2">
            <span className="w-11 h-11 rounded-[12px] bg-[var(--chip)] flex items-center justify-center text-[var(--text-2)]">
              <History size={20} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <p className="t-label font-semibold text-[var(--ink)]">
              {hasFilters
                ? t('notif_empty_filtered', language)
                : t('notif_empty_history', language)}
            </p>
            <p className="t-small text-[var(--text-3)] max-w-[360px]">
              {t('notif_empty_history_desc', language)}
            </p>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 px-3.5 py-2 rounded-[10px] bg-[var(--chip)] text-[var(--ink)] t-small font-medium cursor-pointer hover:opacity-90"
              >
                {t('notif_reset_filters', language)}
              </button>
            )}
          </div>
        ) : (
          filteredItems.map((notif) => {
            const isExpanded = expandedId === notif.id;
            const isUnread = !notif.read;
            const Icon = ICON_BY_TYPE[notif.type] || Info;
            const iconColor = ICON_COLOR_BY_TYPE[notif.type] || ICON_COLOR_BY_TYPE.info;
            const count = Math.max(1, notif.count || 1);
            const ts = notif.lastOccurredAt || notif.createdAt;
            const sourceLabel = resolveNotificationSourceLabel(notif, activeCategory, language);
            const severityLabel = resolveNotificationSeverityLabel(notif.type, language);
            const nav = resolveNotificationNavigation(notif, activeCategory, permState, language);
            const statusText = notif.archivedAt
              ? t('notif_status_archived', language)
              : notif.read
              ? t('notif_status_read', language)
              : t('notif_status_unread', language);
            const occurrences = Array.isArray(notif.occurrences) ? notif.occurrences : [];

            return (
              <div
                key={notif.id}
                className={isUnread ? 'bg-[var(--card)]' : 'bg-transparent'}
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => handleToggleExpand(notif)}
                  className="w-full text-start px-4 py-3 flex items-center gap-3 hover:bg-[var(--chip)]/50 transition-colors cursor-pointer"
                >
                  <span className={`shrink-0 ${iconColor}`}>
                    <Icon size={17} strokeWidth={1.9} aria-hidden="true" />
                  </span>

                  <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`t-label truncate ${
                          isUnread
                            ? 'font-semibold text-[var(--ink)]'
                            : 'font-normal text-[var(--text-1)]'
                        }`}
                      >
                        {notif.title}
                      </span>
                      {count > 1 && (
                        <span className="t-cap font-semibold tabular-nums text-[var(--text-2)] shrink-0">
                          {t('notif_count_badge', language, { count: String(count) })}
                        </span>
                      )}
                    </div>
                    <div className="t-cap text-[var(--text-3)] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <span>{sourceLabel}</span>
                      {notif.entityLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{notif.entityLabel}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{statusText}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <time
                      dateTime={new Date(ts).toISOString()}
                      title={formatNotificationExactTime(ts, language)}
                      className="t-cap text-[var(--text-3)] tabular-nums whitespace-nowrap"
                    >
                      {formatNotificationRelativeTime(ts, language)}
                    </time>
                    <ChevronDown
                      size={15}
                      strokeWidth={2}
                      aria-hidden="true"
                      className={`text-[var(--text-3)] transition-transform duration-150 ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {isExpanded && (
                  <div className="px-4 pb-4 ps-[45px] flex flex-col gap-3">
                    <p className="t-small text-[var(--text-1)] leading-relaxed whitespace-pre-wrap break-words max-w-[75ch]">
                      {notif.message}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 t-cap text-[var(--text-3)]">
                      <span>
                        {t('notif_details_status', language)}: {severityLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {t('notif_details_source', language)}: {sourceLabel}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {t('notif_details_time', language)}: {formatNotificationExactTime(ts, language)}
                      </span>
                    </div>

                    {count > 1 && occurrences.length > 0 && (
                      <div className="pt-2.5 border-t border-[var(--atr-divider)] flex flex-col gap-1.5">
                        <span className="t-cap font-semibold text-[var(--text-2)] tabular-nums">
                          {t('notif_occurrences', language, { count: String(count) })}
                        </span>
                        <ul className="divide-y divide-[var(--atr-divider)] max-h-[180px] overflow-y-auto">
                          {occurrences.map((occ) => (
                            <li
                              key={occ.id}
                              className="py-1.5 flex items-start justify-between gap-3 t-cap text-[var(--text-2)]"
                            >
                              <span className="min-w-0 break-words">
                                {occ.message || occ.entityLabel || notif.title}
                              </span>
                              <span className="tabular-nums text-[var(--text-3)] shrink-0 whitespace-nowrap">
                                {formatNotificationExactTime(occ.timestamp, language)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {nav.allowed && (
                        <button
                          type="button"
                          onClick={(e) => handleOpenNav(notif, e)}
                          className="px-3 py-1.5 rounded-[10px] bg-[var(--pri)] text-[var(--on-pri)] t-cap font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer hover:opacity-90"
                        >
                          <span>{nav.label}</span>
                          <ArrowUpRight size={13} strokeWidth={2} aria-hidden="true" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          const nextRead = !notif.read;
                          const sid = markNotificationAsRead(notif.id, nextRead);
                          if (sid) {
                            void notificationsService.markNotificationReadOnServer(sid, nextRead);
                          }
                        }}
                        className="px-3 py-1.5 rounded-[10px] bg-[var(--chip)] text-[var(--ink)] t-cap flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        {notif.read ? (
                          <>
                            <MailOpen size={13} strokeWidth={1.9} aria-hidden="true" />
                            <span>{t('notif_mark_unread', language)}</span>
                          </>
                        ) : (
                          <>
                            <Check size={13} strokeWidth={2} aria-hidden="true" />
                            <span>{t('notif_mark_read', language)}</span>
                          </>
                        )}
                      </button>

                      {!notif.archivedAt && (
                        <button
                          type="button"
                          onClick={() => {
                            const sid = archiveNotification(notif.id);
                            if (sid) {
                              void notificationsService.archiveNotificationsOnServer([sid]);
                            }
                          }}
                          className="px-3 py-1.5 rounded-[10px] bg-[var(--chip)] text-[var(--text-2)] hover:text-[var(--ink)] t-cap flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <Archive size={13} strokeWidth={1.9} aria-hidden="true" />
                          <span>{t('notif_archive', language)}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Clear cross-link to Reminder Engine outbound delivery logs (no overlap) */}
      {canOpenOrgSettings && remindersEligible && (
        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 t-small text-[var(--text-2)]">
          <span>{t('notif_history_reminders_note', language)}</span>
          <button
            type="button"
            onClick={() => openSettingsTabAction('reminders')}
            className="text-[var(--brand-text)] dark:text-[var(--brand-on-dark)] font-medium hover:underline flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Bell size={14} strokeWidth={2} aria-hidden="true" />
            <span>{t('notif_history_open_reminders', language)}</span>
          </button>
        </div>
      )}
    </div>
  );
};

export default NotificationHistoryTab;
