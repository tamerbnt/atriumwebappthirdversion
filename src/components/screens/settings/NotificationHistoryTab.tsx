import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  CircleCheck,
  CircleX,
  Info,
  MailOpen,
  Trash2,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { ScreenLinkInline } from '../../common/ScreenLink';
import { CollectionEmptyState } from '../../ui/collection';
import {
  ActiveFilterChip,
  KineticFilterModal,
  KineticFilterSection,
  ScreenCollectionToolbar,
} from '../../ui/kinetic';
import { LiveButton, LiveIconButton, SegmentedOption } from '../../ui/live';
import { ActionTooltip } from '../../ui/shortcuts';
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
  info: 'text-[var(--muted)]',
};

export interface NotificationHistoryTabProps {
  focusSection?: string | null;
  onClearFocus?: () => void;
  /** When hosted inside the History screen tabs, hide duplicate header and footer chrome. */
  embedded?: boolean;
}

export const NotificationHistoryTab: React.FC<NotificationHistoryTabProps> = ({
  onClearFocus,
  embedded = false,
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
  const [dateRange, setDateRange] = useState<DateRangeFilter>('all');
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const filterButtonRef = useRef<HTMLButtonElement | null>(null);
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

  const readCount = useMemo(
    () => workspaceItems.filter((n) => n.read && !n.archivedAt).length,
    [workspaceItems]
  );
  const archivedCount = useMemo(
    () => workspaceItems.filter((n) => Boolean(n.archivedAt)).length,
    [workspaceItems]
  );
  const hasAdvancedFilters = categoryFilter !== 'all' || dateRange !== 'all';
  const activeFiltersCount =
    (categoryFilter !== 'all' ? 1 : 0) + (dateRange !== 'all' ? 1 : 0);

  const statusOptions = useMemo<SegmentedOption[]>(
    () => [
      {
        value: 'all',
        label: t('notif_status_all', language),
        count: workspaceItems.length,
      },
      {
        value: 'unread',
        label: t('notif_status_unread', language),
        count: unreadCount,
      },
      {
        value: 'read',
        label: t('notif_status_read', language),
        count: readCount,
      },
      {
        value: 'archived',
        label: t('notif_status_archived', language),
        count: archivedCount,
      },
    ],
    [language, workspaceItems.length, unreadCount, readCount, archivedCount]
  );

  const categoryLabelMap = useMemo<Record<CategoryFilter, string>>(
    () => ({
      all: t('notif_filter_all', language),
      alert: t('notif_filter_alerts', language),
      activity: t('notif_filter_activity', language),
      system: t('notif_filter_system', language),
    }),
    [language]
  );

  const rangeLabelMap = useMemo<Record<DateRangeFilter, string>>(
    () => ({
      today: t('notif_range_today', language),
      '7d': t('notif_range_7d', language),
      '30d': t('notif_range_30d', language),
      all: t('notif_range_all', language),
    }),
    [language]
  );

  const filterSections = useMemo<KineticFilterSection[]>(
    () => [
      {
        id: 'category',
        label: language === 'ar' ? 'الفئة' : language === 'en' ? 'Category' : 'Catégorie',
        value: categoryFilter,
        resetValue: 'all',
        kind: 'segmented',
        onChange: (val) => setCategoryFilter(val as CategoryFilter),
        options: [
          { value: 'all', label: categoryLabelMap.all },
          { value: 'alert', label: categoryLabelMap.alert },
          { value: 'activity', label: categoryLabelMap.activity },
          { value: 'system', label: categoryLabelMap.system },
        ],
      },
      {
        id: 'dateRange',
        label: language === 'ar' ? 'الفترة' : language === 'en' ? 'Period' : 'Période',
        value: dateRange,
        resetValue: 'all',
        kind: 'segmented',
        onChange: (val) => setDateRange(val as DateRangeFilter),
        options: [
          { value: 'all', label: rangeLabelMap.all },
          { value: 'today', label: rangeLabelMap.today },
          { value: '7d', label: rangeLabelMap['7d'] },
          { value: '30d', label: rangeLabelMap['30d'] },
        ],
      },
    ],
    [language, categoryFilter, dateRange, categoryLabelMap, rangeLabelMap]
  );

  const activeChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = [];
    if (categoryFilter !== 'all') {
      chips.push({
        key: 'category',
        label: categoryLabelMap[categoryFilter],
        onRemove: () => setCategoryFilter('all'),
      });
    }
    if (dateRange !== 'all') {
      chips.push({
        key: 'dateRange',
        label: rangeLabelMap[dateRange],
        onRemove: () => setDateRange('all'),
      });
    }
    return chips;
  }, [categoryFilter, dateRange, categoryLabelMap, rangeLabelMap]);

  const emptyLocale: 'fr' | 'en' | 'ar' =
    language === 'ar' ? 'ar' : language === 'en' ? 'en' : 'fr';

  const trailingControls =
    unreadCount > 0 || (historyCount > 0 && !confirmingClear) ? (
      <>
        {unreadCount > 0 && (
          <ActionTooltip label={t('notif_mark_all_read', language)} side="bottom">
            <LiveIconButton
              type="button"
              size={36}
              shape="squircle"
              tone="ghost"
              onClick={handleMarkAllRead}
              aria-label={t('notif_mark_all_read', language)}
              icon={<CheckCheck size={16} strokeWidth={2} aria-hidden="true" />}
            />
          </ActionTooltip>
        )}
        {historyCount > 0 && !confirmingClear && (
          <ActionTooltip label={t('notif_clear_history', language)} side="bottom">
            <LiveIconButton
              type="button"
              size={36}
              shape="squircle"
              tone="ghost"
              onClick={() => setConfirmingClear(true)}
              aria-label={t('notif_clear_history', language)}
              className="hover:text-[var(--danger-fg)]"
              icon={<Trash2 size={16} strokeWidth={2} aria-hidden="true" />}
            />
          </ActionTooltip>
        )}
      </>
    ) : undefined;

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="flex flex-col gap-6 sm:gap-8">
      {/* Standalone header only (omitted when embedded inside History screen tabs) */}
      {!embedded && (
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="t-dialog font-semibold text-[var(--ink)]">
              {t('notif_history_title', language)}
            </h2>
            <p className="t-small text-[var(--muted)]">
              {t('notif_unread_summary', language, { count: String(unreadCount) })}
            </p>
          </div>
        </div>
      )}

      {/* Standard History Toolbar */}
      <ScreenCollectionToolbar
        ariaLabel={t('notif_history_title', language)}
        liveRegionText={`${filteredItems.length}`}
        language={language}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder={t('notif_history_search_placeholder', language)}
        statusOptions={statusOptions}
        statusValue={statusFilter}
        onStatusChange={(val) =>
          setStatusFilter(
            val === 'unread' || val === 'read' || val === 'archived' ? val : 'all'
          )
        }
        hasActiveAdvancedFilters={hasAdvancedFilters}
        activeFiltersCount={activeFiltersCount}
        isFilterModalOpen={isFilterModalOpen}
        filterButtonRef={filterButtonRef}
        onToggleFilterModal={() => setIsFilterModalOpen((prev) => !prev)}
        viewMode="list"
        onViewModeChange={() => {}}
        showViewToggle={false}
        extraTrailingControls={trailingControls}
        activeChips={activeChips}
        onResetAllFilters={() => {
          resetFilters();
          setIsFilterModalOpen(false);
        }}
      />

      {/* Inline Clear History Confirmation */}
      {confirmingClear && (
        <div
          data-sq="row"
          data-sq-border="solid"
          className="relative bg-[var(--card)] [--sq-stroke:var(--sq-css-row)] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <span className="t-small font-medium text-[var(--ink)]">
            {t('notif_confirm_clear_history', language)}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <LiveButton
              type="button"
              size="sm"
              tone="ghost"
              onClick={() => setConfirmingClear(false)}
            >
              {t('notif_cancel', language)}
            </LiveButton>
            <LiveButton
              type="button"
              size="sm"
              tone="outline"
              data-atr-danger="true"
              onClick={handleClearHistory}
            >
              {t('notif_confirm', language)}
            </LiveButton>
          </div>
        </div>
      )}

      {/* Main Content */}
      {isLoading && filteredItems.length === 0 ? (
        <div className="flex flex-col gap-[var(--row-gap,8px)]" aria-busy="true">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              data-sq="row"
              data-sq-border="solid"
              className="bg-[var(--card)] [--sq-stroke:var(--sq-css-row)] px-4 py-3 flex items-center gap-3 animate-shimmer"
            >
              <div className="w-9 h-9 rounded-[10px] bg-[var(--chip)] shrink-0" />
              <div className="flex-1 flex flex-col gap-1.5">
                <div className="h-3.5 w-48 rounded bg-[var(--chip)]" />
                <div className="h-3 w-64 max-w-full rounded bg-[var(--chip)]" />
              </div>
              <div className="h-3 w-14 rounded bg-[var(--chip)] shrink-0" />
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="w-full min-h-[350px] flex flex-col">
          <CollectionEmptyState
            icon={<Bell size={22} strokeWidth={1.7} aria-hidden="true" />}
            title={
              hasFilters
                ? t('notif_empty_filtered', language)
                : t('notif_empty_history', language)
            }
            description={t('notif_empty_history_desc', language)}
            searchQuery={searchQuery}
            onClearSearch={() => setSearchQuery('')}
            hasActiveFilters={hasFilters}
            onResetFilters={resetFilters}
            totalCount={workspaceItems.length > 0 ? workspaceItems.length : undefined}
            isError={Boolean(loadError)}
            onRetry={() => void fetchServerHistory()}
            locale={emptyLocale}
          />
        </div>
      ) : (
        <div role="list" className="flex flex-col gap-[var(--row-gap,8px)]">
          {filteredItems.map((notif) => {
            const isExpanded = expandedId === notif.id;
            const isUnread = !notif.read;
            const Icon = ICON_BY_TYPE[notif.type] || Info;
            const iconColor = ICON_COLOR_BY_TYPE[notif.type] || ICON_COLOR_BY_TYPE.info;
            const count = Math.max(1, notif.count || 1);
            const ts = notif.lastOccurredAt || notif.createdAt;
            const sourceLabel = resolveNotificationSourceLabel(notif, activeCategory, language);
            const severityLabel = resolveNotificationSeverityLabel(notif.type, language);
            const nav = resolveNotificationNavigation(notif, activeCategory, permState, language);
            const occurrences = Array.isArray(notif.occurrences) ? notif.occurrences : [];

            return (
              <div
                key={notif.id}
                role="listitem"
                data-sq="row"
                data-sq-border="solid"
                className="relative bg-[var(--card)] [--sq-stroke:var(--sq-css-row)] overflow-hidden transition-colors"
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => handleToggleExpand(notif)}
                  className="w-full text-start px-[var(--row-inset,14px)] py-[var(--s3,12px)] flex items-center gap-[var(--av-to-text,12px)] hover:bg-[var(--hover)] transition-colors cursor-pointer"
                >
                  <span
                    className={`relative w-9 h-9 rounded-[10px] bg-[var(--chip)] grid place-items-center shrink-0 ${iconColor}`}
                    aria-hidden="true"
                  >
                    <Icon size={17} strokeWidth={1.85} />
                    {isUnread && (
                      <span className="absolute -top-0.5 -end-0.5 w-2 h-2 rounded-full bg-[var(--ink)] ring-2 ring-[var(--card)]" />
                    )}
                  </span>

                  <div className="flex-1 min-w-0 flex flex-col gap-[var(--name-sub-gap,2px)]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`t-label truncate ${
                          isUnread
                            ? 'font-semibold text-[var(--ink)]'
                            : 'font-medium text-[var(--ink)]/85'
                        }`}
                      >
                        {notif.title}
                      </span>
                      {count > 1 && (
                        <span className="t-cap font-medium tabular-nums text-[var(--muted)] shrink-0">
                          {t('notif_count_badge', language, { count: String(count) })}
                        </span>
                      )}
                    </div>
                    <div className="t-cap text-[var(--muted)] truncate">
                      {notif.entityLabel ? `${sourceLabel} · ${notif.entityLabel}` : sourceLabel}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <time
                      dateTime={new Date(ts).toISOString()}
                      title={formatNotificationExactTime(ts, language)}
                      className="t-cap text-[var(--muted)] tabular-nums whitespace-nowrap"
                    >
                      {formatNotificationRelativeTime(ts, language)}
                    </time>
                    <ChevronDown
                      size={15}
                      strokeWidth={1.9}
                      aria-hidden="true"
                      className={`text-[var(--muted)] transition-transform duration-150 ${
                        isExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {isExpanded && (
                  <div className="px-[var(--row-inset,14px)] pb-[var(--s3,12px)] pt-3 border-t border-[var(--line)] ps-[62px] flex flex-col gap-3">
                    <p className="t-small text-[var(--ink)]/90 leading-relaxed whitespace-pre-wrap break-words max-w-[75ch]">
                      {notif.message}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 t-cap text-[var(--muted)] tabular-nums">
                      <span>{severityLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatNotificationExactTime(ts, language)}</span>
                    </div>

                    {count > 1 && occurrences.length > 0 && (
                      <div className="pt-2.5 border-t border-[var(--line)] flex flex-col gap-1.5">
                        <span className="t-cap font-medium text-[var(--muted)] tabular-nums">
                          {t('notif_occurrences', language, { count: String(count) })}
                        </span>
                        <ul className="divide-y divide-[var(--line)] max-h-[180px] overflow-y-auto">
                          {occurrences.map((occ) => (
                            <li
                              key={occ.id}
                              className="py-1.5 flex items-start justify-between gap-3 t-cap text-[var(--ink)]/85"
                            >
                              <span className="min-w-0 break-words">
                                {occ.message || occ.entityLabel || notif.title}
                              </span>
                              <span className="tabular-nums text-[var(--muted)] shrink-0 whitespace-nowrap">
                                {formatNotificationExactTime(occ.timestamp, language)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {nav.allowed && (
                        <ScreenLinkInline
                          label={nav.label}
                          onClick={(e) => handleOpenNav(notif, e)}
                        />
                      )}

                      <LiveButton
                        type="button"
                        size="sm"
                        tone="soft"
                        leading={
                          notif.read ? (
                            <MailOpen size={13} strokeWidth={1.9} aria-hidden="true" />
                          ) : (
                            <Check size={13} strokeWidth={2} aria-hidden="true" />
                          )
                        }
                        onClick={() => {
                          const nextRead = !notif.read;
                          const sid = markNotificationAsRead(notif.id, nextRead);
                          if (sid) {
                            void notificationsService.markNotificationReadOnServer(sid, nextRead);
                          }
                        }}
                      >
                        {notif.read
                          ? t('notif_mark_unread', language)
                          : t('notif_mark_read', language)}
                      </LiveButton>

                      {!notif.archivedAt && (
                        <LiveButton
                          type="button"
                          size="sm"
                          tone="ghost"
                          leading={<Archive size={13} strokeWidth={1.9} aria-hidden="true" />}
                          onClick={() => {
                            const sid = archiveNotification(notif.id);
                            if (sid) {
                              void notificationsService.archiveNotificationsOnServer([sid]);
                            }
                          }}
                        >
                          {t('notif_archive', language)}
                        </LiveButton>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Standalone reminders cross-link only */}
      {!embedded && canOpenOrgSettings && remindersEligible && (
        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 t-small text-[var(--muted)]">
          <span>{t('notif_history_reminders_note', language)}</span>
          <ScreenLinkInline
            label={t('notif_history_open_reminders', language)}
            onClick={() => openSettingsTabAction('reminders')}
          />
        </div>
      )}

      <KineticFilterModal
        isOpen={isFilterModalOpen}
        onClose={() => setIsFilterModalOpen(false)}
        triggerRef={filterButtonRef}
        language={language}
        displayCount={filteredItems.length}
        entityPluralLabel={t('notif_title', language).toLowerCase()}
        hasActiveFilters={hasAdvancedFilters}
        onResetFilters={() => {
          setCategoryFilter('all');
          setDateRange('all');
        }}
        sections={filterSections}
      />
    </div>
  );
};

export default NotificationHistoryTab;
