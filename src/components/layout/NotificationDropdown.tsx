import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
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
  Inbox,
  Info,
  MailOpen,
  RotateCcw,
  Trash2,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import {
  useAtriumSelector,
  shallowEqualObjects,
  selectCurrentBusinessFromState,
  selectUnreadNotificationCountFromState,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  archiveNotification,
  clearAllNotifications,
  clearNotificationHistory,
  openSettingsTabAction,
  setScreenAction as setScreen,
} from '../../services/store';
import { buildPermissionStateFromAppState } from '../../utils/auditorGuard';
import { requestHistoryTab } from '../common/history/historyNavigation';
import { useCanAccessScreen } from '../../hooks/useIsReadOnlyAuditor';
import { resolveCategoryCapabilities } from '../../utils/categoryCapabilities';
import { isRemindersEligibleCategory } from '../../utils/settingsPolicyResolver';
import { notificationsService } from '../../lib/supabase/services/notificationsService';
import { websiteService } from '../../lib/supabase/services/websiteService';
import { calculatePopoverPlacement } from '../../utils/atriumSprings';
import { checkReducedMotion } from '../ui/kinetic/kineticMotion';
import { playSelectionSound } from '../../utils/soundEngine';
import { t } from '../../utils/i18n';
import {
  NOTIFICATION_DROPDOWN_Z_INDEX,
  NOTIFICATION_POPOVER_ATTR,
  NOTIFICATION_TRIGGER_ATTR,
  formatNotificationExactTime,
  formatNotificationRelativeTime,
  isNotificationInHistory,
  isNotificationInInbox,
  isNotificationInWorkspace,
  resolveNotificationNavigation,
  resolveNotificationSeverityLabel,
  resolveNotificationSourceLabel,
} from '../../utils/notificationCenter';
import type { AppNotification, NotificationCategory } from '../../types/index';

interface NotificationDropdownProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef?: React.RefObject<HTMLDivElement | null>;
}

type DropdownTab = 'inbox' | 'history';
type CategoryFilter = 'all' | NotificationCategory;

const PANEL_WIDTH = 416;
const PANEL_ESTIMATED_HEIGHT = 520;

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

export const NotificationDropdown: React.FC<NotificationDropdownProps> = ({
  isOpen,
  onClose,
  anchorRef,
}) => {
  const portalContent = (
    <AnimatePresence>
      {isOpen && (
        <NotificationDropdownBody
          key="notif-dropdown-body"
          onClose={onClose}
          anchorRef={anchorRef}
        />
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(portalContent, document.body);
  }
  return portalContent;
};

interface BodyProps {
  onClose: () => void;
  anchorRef?: React.RefObject<HTMLDivElement | null>;
}

const NotificationDropdownBody: React.FC<BodyProps> = ({ onClose, anchorRef }) => {
  const {
    allNotifications,
    unreadCount,
    language,
    currentBusinessId,
    currentBranchId,
    currentBusiness,
    currentBusinessConfig,
    permState,
  } = useAtriumSelector(
    (s) => ({
      allNotifications: s.notifications || [],
      unreadCount: selectUnreadNotificationCountFromState(s),
      language: s.language,
      currentBusinessId: s.currentBusinessId || '',
      currentBranchId: s.currentBranchId || s.currentBusinessId || '',
      currentBusiness: selectCurrentBusinessFromState(s),
      currentBusinessConfig: s.businessConfigs?.[s.currentBusinessId],
      permState: buildPermissionStateFromAppState(s),
    }),
    shallowEqualObjects
  );

  const [activeTab, setActiveTab] = useState<DropdownTab>('inbox');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; origin: string }>({
    top: 76,
    left: 24,
    origin: 'top right',
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const reducedMotion = checkReducedMotion();
  const isRtl = language === 'ar';
  const activeCategory = currentBusiness?.category || 'membership_session';

  const canOpenOrgSettings = useCanAccessScreen('settings');
  const remindersEligible = isRemindersEligibleCategory(
    activeCategory,
    resolveCategoryCapabilities(activeCategory, 'owner', currentBusinessConfig)
  );

  // Scoped workspace notifications strictly matching active businessId & branchId
  const workspaceNotifications = useMemo(
    () =>
      allNotifications.filter((n) =>
        isNotificationInWorkspace(n, currentBusinessId, currentBranchId)
      ),
    [allNotifications, currentBusinessId, currentBranchId]
  );

  const tabNotifications = useMemo(() => {
    const base = workspaceNotifications.filter((n) =>
      activeTab === 'inbox' ? isNotificationInInbox(n) : isNotificationInHistory(n)
    );
    return base.sort(
      (a, b) => (b.lastOccurredAt || b.createdAt) - (a.lastOccurredAt || a.createdAt)
    );
  }, [workspaceNotifications, activeTab]);

  const filteredNotifications = useMemo(() => {
    if (categoryFilter === 'all') return tabNotifications;
    return tabNotifications.filter((n) => n.category === categoryFilter);
  }, [tabNotifications, categoryFilter]);

  const unreadAlertsCount = useMemo(
    () =>
      workspaceNotifications.filter(
        (n) => isNotificationInInbox(n) && !n.read && n.category === 'alert'
      ).length,
    [workspaceNotifications]
  );

  const updatePosition = useCallback(() => {
    if (typeof window === 'undefined') return;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const effectiveWidth = Math.min(PANEL_WIDTH, viewportW - 24);
    const triggerEl =
      anchorRef?.current ||
      (document.querySelector(`[${NOTIFICATION_TRIGGER_ATTR}="true"]`) as HTMLElement | null);

    if (!triggerEl) {
      setCoords({
        top: 72,
        left: isRtl ? 16 : Math.max(12, viewportW - effectiveWidth - 16),
        origin: isRtl ? 'top left' : 'top right',
      });
      return;
    }

    const rect = triggerEl.getBoundingClientRect();
    const placed = calculatePopoverPlacement(
      rect,
      effectiveWidth,
      PANEL_ESTIMATED_HEIGHT,
      isRtl ? 'bottom-start' : 'bottom-end',
      8,
      { width: viewportW, height: viewportH },
      12
    );

    setCoords({
      top: placed.top,
      left: placed.left,
      origin: `${placed.side === 'up' ? 'bottom' : 'top'} ${isRtl ? 'left' : 'right'}`,
    });
  }, [anchorRef, isRtl]);

  useLayoutEffect(() => {
    updatePosition();
    const onResize = () => updatePosition();
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [updatePosition]);

  // Close on outside click; Escape collapses expanded card first before closing panel
  useEffect(() => {
    const handleClickOutside = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        !target.closest(`[${NOTIFICATION_TRIGGER_ATTR}="true"]`)
      ) {
        onClose();
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmingClear) {
          setConfirmingClear(false);
          return;
        }
        if (expandedId) {
          setExpandedId(null);
          return;
        }
        onClose();
      }
    };

    document.addEventListener('pointerdown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose, expandedId, confirmingClear]);

  // Reset transient expansion/confirmation when switching workspace or tab
  useEffect(() => {
    setExpandedId(null);
    setConfirmingClear(false);
  }, [activeTab, currentBusinessId, currentBranchId]);

  const handleToggleExpand = useCallback((notif: AppNotification) => {
    playSelectionSound();
    setExpandedId((prev) => {
      const next = prev === notif.id ? null : notif.id;
      if (next && !notif.read) {
        const sid = markNotificationAsRead(notif.id, true);
        if (sid) void notificationsService.markNotificationReadOnServer(sid, true);
      }
      return next;
    });
  }, []);

  const handleToggleRead = useCallback((notif: AppNotification, e: React.MouseEvent) => {
    e.stopPropagation();
    playSelectionSound();
    const nextRead = !notif.read;
    const sid = markNotificationAsRead(notif.id, nextRead);
    if (sid) void notificationsService.markNotificationReadOnServer(sid, nextRead);
  }, []);

  const handleArchive = useCallback((notif: AppNotification, e: React.MouseEvent) => {
    e.stopPropagation();
    playSelectionSound();
    const sid = archiveNotification(notif.id);
    if (sid) void notificationsService.archiveNotificationsOnServer([sid]);
    setExpandedId((prev) => (prev === notif.id ? null : prev));
  }, []);

  const handleMarkAllRead = useCallback(() => {
    playSelectionSound();
    const serverIds = markAllNotificationsAsRead();
    if (serverIds.length > 0) {
      void notificationsService.markNotificationsReadOnServer(serverIds, true);
    }
  }, []);

  const handleConfirmClear = useCallback(() => {
    playSelectionSound();
    if (activeTab === 'inbox') {
      const serverIds = clearAllNotifications();
      if (serverIds.length > 0) {
        void notificationsService.archiveNotificationsOnServer(serverIds);
      }
    } else {
      const scope = clearNotificationHistory();
      if (scope.businessId) {
        void notificationsService.clearNotificationHistoryOnServer(
          scope.businessId,
          scope.branchId
        );
      }
    }
    setConfirmingClear(false);
    setExpandedId(null);
  }, [activeTab]);

  const handleOpenNav = useCallback(
    (notif: AppNotification, e: React.MouseEvent) => {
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
      onClose();
    },
    [activeCategory, permState, language, onClose]
  );

  const panelTransition = reducedMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 460, damping: 32 };

  const filterOptions: Array<{ id: CategoryFilter; label: string }> = [
    { id: 'all', label: t('notif_filter_all', language) },
    { id: 'alert', label: t('notif_filter_alerts', language) },
    { id: 'activity', label: t('notif_filter_activity', language) },
    { id: 'system', label: t('notif_filter_system', language) },
  ];

  const hasUnfilteredItems = tabNotifications.length > 0;

  return (
    <motion.div
      ref={containerRef}
      role="dialog"
      aria-label={t('notif_title', language)}
      dir={isRtl ? 'rtl' : 'ltr'}
      {...{ [NOTIFICATION_POPOVER_ATTR]: 'true' }}
      initial={reducedMotion ? false : { opacity: 0, y: -8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
      transition={panelTransition}
      className="fixed w-[416px] max-w-[calc(100vw-24px)] sq-elev-pop pointer-events-auto outline-none font-sans"
      style={{
        position: 'fixed',
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        zIndex: NOTIFICATION_DROPDOWN_Z_INDEX,
        transformOrigin: coords.origin,
      }}
    >
      <div
        data-sq="panel"
        data-sq-border="solid"
        className="rounded-[var(--r-panel,28px)] bg-[var(--atr-pop)] [--sq-stroke:var(--sq-stroke-pop)] overflow-hidden flex flex-col"
      >
        {/* Header: Title, unboxed unread summary, Inbox/History segmented control */}
        <div className="px-[var(--s4,16px)] pt-[var(--s3,12px)] pb-[var(--s2,8px)] border-b border-[var(--atr-divider)] flex items-center justify-between gap-2">
          <div className="min-w-0 flex flex-col">
            <span className="t-label font-semibold text-[var(--ink)] truncate">
              {t('notif_title', language)}
            </span>
            <span className="t-cap text-[var(--text-3)] tabular-nums truncate">
              {t('notif_unread_summary', language, { count: String(unreadCount) })}
              {unreadAlertsCount > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="text-[var(--atr-warn)]">
                    {t('notif_alerts_summary', language, { count: String(unreadAlertsCount) })}
                  </span>
                </>
              )}
            </span>
          </div>

          <div
            role="tablist"
            aria-label={t('notif_title', language)}
            className="flex items-center gap-0.5 p-0.5 rounded-[10px] bg-[var(--chip)] shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'inbox'}
              data-no-liquid=""
              onClick={() => {
                playSelectionSound();
                setActiveTab('inbox');
              }}
              className={`px-2.5 py-1 rounded-[8px] t-cap font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'inbox'
                  ? 'bg-[var(--card)] text-[var(--ink)] shadow-2xs'
                  : 'text-[var(--text-2)] hover:text-[var(--ink)]'
              }`}
            >
              <Inbox size={13} strokeWidth={2} aria-hidden="true" />
              <span>{t('notif_tab_inbox', language)}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'history'}
              data-no-liquid=""
              onClick={() => {
                playSelectionSound();
                setActiveTab('history');
              }}
              className={`px-2.5 py-1 rounded-[8px] t-cap font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === 'history'
                  ? 'bg-[var(--card)] text-[var(--ink)] shadow-2xs'
                  : 'text-[var(--text-2)] hover:text-[var(--ink)]'
              }`}
            >
              <History size={13} strokeWidth={2} aria-hidden="true" />
              <span>{t('notif_tab_history', language)}</span>
            </button>
          </div>
        </div>

        {/* Category Filter & Bulk Actions Bar */}
        <div className="px-[var(--s4,16px)] py-[var(--s2,8px)] border-b border-[var(--atr-divider)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {filterOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-no-liquid=""
                onClick={() => {
                  playSelectionSound();
                  setCategoryFilter(opt.id);
                }}
                className={`px-2 py-1 rounded-[8px] t-cap whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  categoryFilter === opt.id
                    ? 'bg-[var(--chip)] text-[var(--ink)] font-semibold'
                    : 'text-[var(--text-2)] hover:text-[var(--ink)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {hasUnfilteredItems && !confirmingClear && (
            <div className="flex items-center gap-2 shrink-0">
              {activeTab === 'inbox' && unreadCount > 0 && (
                <button
                  type="button"
                  data-no-liquid=""
                  onClick={handleMarkAllRead}
                  className="t-cap text-[var(--brand-text)] dark:text-[var(--brand-on-dark)] hover:underline flex items-center gap-1 whitespace-nowrap cursor-pointer"
                  title={t('notif_mark_all_read', language)}
                >
                  <CheckCheck size={14} strokeWidth={2} aria-hidden="true" />
                  <span className="hidden sm:inline">{t('notif_mark_all_read', language)}</span>
                </button>
              )}
              <button
                type="button"
                data-no-liquid=""
                onClick={() => setConfirmingClear(true)}
                className="t-cap text-[var(--text-2)] hover:text-[var(--atr-danger)] flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
                title={
                  activeTab === 'inbox'
                    ? t('notif_clear_inbox', language)
                    : t('notif_clear_history', language)
                }
                aria-label={
                  activeTab === 'inbox'
                    ? t('notif_clear_inbox', language)
                    : t('notif_clear_history', language)
                }
              >
                <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Inline Confirmation Strip for Clear Actions */}
        {confirmingClear && (
          <div className="px-[var(--s4,16px)] py-2 bg-[var(--chip)] border-b border-[var(--atr-divider)] flex items-center justify-between gap-2">
            <span className="t-cap text-[var(--ink)] font-medium truncate">
              {activeTab === 'inbox'
                ? t('notif_confirm_clear_inbox', language)
                : t('notif_confirm_clear_history', language)}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-no-liquid=""
                onClick={() => setConfirmingClear(false)}
                className="px-2.5 py-1 rounded-[8px] t-cap text-[var(--text-2)] hover:text-[var(--ink)] cursor-pointer"
              >
                {t('notif_cancel', language)}
              </button>
              <button
                type="button"
                data-no-liquid=""
                onClick={handleConfirmClear}
                className="px-2.5 py-1 rounded-[8px] t-cap font-semibold bg-[var(--atr-danger)] text-white cursor-pointer"
              >
                {t('notif_confirm', language)}
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Notification Rows List (intentionally omits no-scrollbar so Atrium fluid scrollbar renders) */}
        <div className="flex flex-col max-h-[380px] overflow-y-auto divide-y divide-[var(--atr-divider)]">
          {filteredNotifications.length === 0 ? (
            <div className="px-[var(--s4,16px)] py-10 flex flex-col items-center text-center gap-2">
              <span className="w-10 h-10 rounded-[12px] bg-[var(--chip)] flex items-center justify-center text-[var(--text-2)]">
                {categoryFilter !== 'all' ? (
                  <RotateCcw size={18} strokeWidth={1.8} aria-hidden="true" />
                ) : activeTab === 'inbox' ? (
                  <Inbox size={18} strokeWidth={1.8} aria-hidden="true" />
                ) : (
                  <History size={18} strokeWidth={1.8} aria-hidden="true" />
                )}
              </span>
              <p className="t-label font-semibold text-[var(--ink)]">
                {categoryFilter !== 'all'
                  ? t('notif_empty_filtered', language)
                  : activeTab === 'inbox'
                  ? t('notif_empty_inbox', language)
                  : t('notif_empty_history', language)}
              </p>
              <p className="t-cap text-[var(--text-3)] max-w-[280px]">
                {categoryFilter !== 'all'
                  ? t('notif_empty_inbox_desc', language)
                  : activeTab === 'inbox'
                  ? t('notif_empty_inbox_desc', language)
                  : t('notif_empty_history_desc', language)}
              </p>
              {categoryFilter !== 'all' && (
                <button
                  type="button"
                  data-no-liquid=""
                  onClick={() => setCategoryFilter('all')}
                  className="mt-1 px-3 py-1.5 rounded-[10px] bg-[var(--chip)] text-[var(--ink)] t-cap font-medium cursor-pointer hover:opacity-90"
                >
                  {t('notif_reset_filters', language)}
                </button>
              )}
            </div>
          ) : (
            filteredNotifications.map((notif: AppNotification) => {
              const isUnread = !notif.read;
              const isExpanded = expandedId === notif.id;
              const Icon = ICON_BY_TYPE[notif.type] || Info;
              const iconColor = ICON_COLOR_BY_TYPE[notif.type] || ICON_COLOR_BY_TYPE.info;
              const count = Math.max(1, notif.count || 1);
              const ts = notif.lastOccurredAt || notif.createdAt;
              const nav = resolveNotificationNavigation(notif, activeCategory, permState, language);
              const sourceLabel = resolveNotificationSourceLabel(notif, activeCategory, language);
              const severityLabel = resolveNotificationSeverityLabel(notif.type, language);
              const occurrences = Array.isArray(notif.occurrences) ? notif.occurrences : [];

              return (
                <div
                  key={notif.id}
                  className={`transition-colors ${
                    isUnread ? 'bg-[var(--card)]' : 'bg-transparent hover:bg-[var(--chip)]/50'
                  }`}
                >
                  {/* Collapsed clickable header */}
                  <button
                    type="button"
                    data-no-liquid=""
                    aria-expanded={isExpanded}
                    onClick={() => handleToggleExpand(notif)}
                    className="w-full text-start px-[var(--s4,16px)] py-3 flex items-start gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-[-2px]"
                  >
                    <span className={`mt-0.5 shrink-0 ${iconColor}`}>
                      <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                    </span>

                    <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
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

                        <div className="flex items-center gap-1.5 shrink-0">
                          <time
                            dateTime={new Date(ts).toISOString()}
                            title={formatNotificationExactTime(ts, language)}
                            className="t-cap text-[var(--text-3)] tabular-nums whitespace-nowrap"
                          >
                            {formatNotificationRelativeTime(ts, language)}
                          </time>
                          <ChevronDown
                            size={14}
                            strokeWidth={2}
                            aria-hidden="true"
                            className={`text-[var(--text-3)] transition-transform duration-150 ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </div>
                      </div>

                      {!isExpanded && (
                        <p className="t-cap text-[var(--text-2)] line-clamp-2 break-words">
                          {notif.message}
                        </p>
                      )}

                      {!isExpanded && (
                        <div className="pt-0.5 flex items-center gap-1.5 t-cap text-[var(--text-3)] truncate">
                          <span>{sourceLabel}</span>
                          {notif.entityLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{notif.entityLabel}</span>
                            </>
                          )}
                          {isUnread && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-[var(--brand-text)] dark:text-[var(--brand-on-dark)]">
                                {t('notif_status_unread', language)}
                              </span>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </button>

                  {/* Expanded Accordion Details */}
                  {isExpanded && (
                    <div className="px-[var(--s4,16px)] pb-3 ps-[46px] flex flex-col gap-2.5">
                      <p className="t-small text-[var(--text-1)] leading-relaxed whitespace-pre-wrap break-words">
                        {notif.message}
                      </p>

                      {/* Unboxed Metadata Line */}
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 t-cap text-[var(--text-3)]">
                        <span>{severityLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{sourceLabel}</span>
                        {notif.entityLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{notif.entityLabel}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatNotificationExactTime(ts, language)}
                        </span>
                      </div>

                      {/* Occurrence Log when grouped (count > 1) */}
                      {count > 1 && occurrences.length > 0 && (
                        <div className="pt-2 border-t border-[var(--atr-divider)] flex flex-col gap-1.5">
                          <span className="t-cap font-semibold text-[var(--text-2)] tabular-nums">
                            {t('notif_occurrences', language, { count: String(count) })}
                          </span>
                          <ul className="flex flex-col gap-1 max-h-[120px] overflow-y-auto">
                            {occurrences.slice(0, 6).map((occ) => (
                              <li
                                key={occ.id}
                                className="flex items-start justify-between gap-2 t-cap text-[var(--text-2)]"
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

                      {/* Action Row */}
                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        {nav.allowed && (
                          <button
                            type="button"
                            data-no-liquid=""
                            onClick={(e) => handleOpenNav(notif, e)}
                            className="px-3 py-1.5 rounded-[10px] bg-[var(--pri)] text-[var(--on-pri)] t-cap font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer hover:opacity-90"
                          >
                            <span>{nav.label}</span>
                            <ArrowUpRight size={13} strokeWidth={2} aria-hidden="true" />
                          </button>
                        )}

                        <button
                          type="button"
                          data-no-liquid=""
                          onClick={(e) => handleToggleRead(notif, e)}
                          className="px-2.5 py-1.5 rounded-[10px] bg-[var(--chip)] text-[var(--text-1)] t-cap flex items-center gap-1 whitespace-nowrap cursor-pointer hover:opacity-85"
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
                            data-no-liquid=""
                            onClick={(e) => handleArchive(notif, e)}
                            className="px-2.5 py-1.5 rounded-[10px] bg-[var(--chip)] text-[var(--text-2)] hover:text-[var(--ink)] t-cap flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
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

        {/* Footer Links: Full History (always accessible) + Reminder Rules or App Preferences */}
        <div className="px-[var(--s4,16px)] py-[var(--s2,8px)] border-t border-[var(--atr-divider)] flex items-center justify-between gap-2">
          <button
            type="button"
            data-no-liquid=""
            data-testid="notif-open-history-btn"
            onClick={() => {
              requestHistoryTab('notifications');
              setScreen('history');
              onClose();
            }}
            className="t-small font-medium text-[var(--brand-text)] dark:text-[var(--brand-on-dark)] hover:underline flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <History size={15} strokeWidth={2} aria-hidden="true" />
            <span>{t('notif_view_full_history', language)}</span>
          </button>

          {canOpenOrgSettings && remindersEligible ? (
            <button
              type="button"
              data-no-liquid=""
              data-testid="notif-manage-reminders-btn"
              onClick={() => {
                openSettingsTabAction('reminders');
                onClose();
              }}
              className="t-small text-[var(--text-2)] hover:text-[var(--ink)] hover:underline flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Bell size={15} strokeWidth={1.9} aria-hidden="true" />
              <span>{t('notif_reminder_rules', language)}</span>
            </button>
          ) : (
            <button
              type="button"
              data-no-liquid=""
              data-testid="notif-open-preferences-btn"
              onClick={() => {
                setScreen('preferences');
                onClose();
              }}
              className="t-small text-[var(--text-2)] hover:text-[var(--ink)] hover:underline flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Bell size={15} strokeWidth={1.9} aria-hidden="true" />
              <span>{t('notif_app_preferences', language)}</span>
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default NotificationDropdown;
