import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  Clock,
  ListChecks,
  Plus,
} from 'lucide-react';
import {
  useAtriumSelector,
  useAtriumActions,
  shallowEqualObjects,
  selectCurrentBusinessFromState,
  selectCurrentStaffFromState,
  setScreenAction as setScreen,
} from '../../services/store';
import { tasksService } from '../../lib/supabase/services/tasksService';
import { toAlgiersDateString } from '../../utils/categoryContextRegistry';
import { normalizeBusinessCategory } from '../../utils/staffRules';
import { playSelectionSound } from '../../utils/soundEngine';
import { checkReducedMotion } from '../ui/kinetic/kineticMotion';
import { calculatePopoverPlacement } from '../../utils/atriumSprings';
import { LiveSegmentedControl } from '../ui/live/LiveSegmentedControl';
import type {
  AtriumTask,
  StaffMember,
  SupportedLanguage,
  TaskPriority,
} from '../../types/index';

export interface UserTaskResolution {
  actorStaffId: string;
  actorDisplayName: string;
  tasks: AtriumTask[];
  openCount: number;
  doneTodayCount: number;
}

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  normal: 2,
  low: 1,
};

export function resolveUserCurrentTasks(params: {
  accountId: string;
  businessId: string;
  branchId?: string | null;
  category: string;
  staffList: StaffMember[];
  currentUserId?: string | null;
  currentUserFullName?: string | null;
  currentUserEmail?: string | null;
  actingStaffId?: string | null;
  actingStaffName?: string | null;
  sessionTouchedIds?: ReadonlySet<string>;
  seedIfMissing?: boolean;
}): UserTaskResolution {
  const {
    accountId,
    businessId,
    branchId,
    category,
    staffList,
    currentUserId,
    currentUserFullName,
    currentUserEmail,
    actingStaffId,
    actingStaffName,
    sessionTouchedIds,
    seedIfMissing = false,
  } = params;

  const matchedStaff = staffList.find(
    (s) =>
      (currentUserId && s.id === currentUserId) ||
      (currentUserEmail &&
        s.email &&
        s.email.toLowerCase() === currentUserEmail.toLowerCase())
  );

  const actorStaffId =
    actingStaffId ||
    matchedStaff?.id ||
    currentUserId ||
    staffList[0]?.id ||
    'staff_owner';

  const actorDisplayName =
    actingStaffName ||
    matchedStaff?.fullName ||
    currentUserFullName ||
    '';

  if (!businessId) {
    return {
      actorStaffId,
      actorDisplayName,
      tasks: [],
      openCount: 0,
      doneTodayCount: 0,
    };
  }

  let rawTasks: AtriumTask[] = [];
  if (typeof window !== 'undefined' && (seedIfMissing || tasksService.hasCachedWorkspace(businessId))) {
    rawTasks = tasksService.loadWorkspace({
      accountId,
      businessId,
      branchId,
      category: normalizeBusinessCategory(category),
      staff: staffList,
    }).tasks;
  }

  const todayStr = toAlgiersDateString(new Date());

  const userTasks = rawTasks.filter((task) => {
    if (task.deletedAt || task.archivedAt) return false;
    if (task.status === 'cancelled') return false;
    if (branchId && task.branchId && task.branchId !== branchId) return false;

    const isAssignedToUser = task.assignees.some(
      (a) =>
        a.staffId === actorStaffId ||
        (currentUserId ? a.staffId === currentUserId : false)
    );
    const isTeamPool = task.assignees.length === 0;
    if (!isAssignedToUser && !isTeamPool) return false;

    if (task.status === 'done') {
      const completedToday = task.completedAt
        ? toAlgiersDateString(new Date(task.completedAt)) === todayStr
        : false;
      const touchedInSession = sessionTouchedIds?.has(task.id) ?? false;
      return completedToday || touchedInSession;
    }

    return true;
  });

  userTasks.sort((a, b) => {
    const aDone = a.status === 'done' ? 1 : 0;
    const bDone = b.status === 'done' ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;

    const aMine = a.assignees.some((x) => x.staffId === actorStaffId) ? 1 : 0;
    const bMine = b.assignees.some((x) => x.staffId === actorStaffId) ? 1 : 0;
    if (aMine !== bMine) return bMine - aMine;

    const aPrio = PRIORITY_WEIGHT[a.priority] || 2;
    const bPrio = PRIORITY_WEIGHT[b.priority] || 2;
    if (aPrio !== bPrio) return bPrio - aPrio;

    const aDue = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
    const bDue = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
    return aDue - bDue;
  });

  const openCount = userTasks.filter((t) => t.status !== 'done').length;
  const doneTodayCount = userTasks.filter((t) => t.status === 'done').length;

  return {
    actorStaffId,
    actorDisplayName,
    tasks: userTasks,
    openCount,
    doneTodayCount,
  };
}

interface TaskDropdownProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  canOpenTasksScreen?: boolean;
}

export const TaskDropdown: React.FC<TaskDropdownProps> = ({
  isOpen,
  onClose,
  anchorRef,
  canOpenTasksScreen = true,
}) => {
  const reducedMotion = checkReducedMotion();
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof document !== 'undefined' && document.body) {
      setPortalTarget(document.body);
    }
  }, []);

  if (!portalTarget) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <TaskDropdownBody
          key="topbar-task-dropdown"
          onClose={onClose}
          anchorRef={anchorRef}
          canOpenTasksScreen={canOpenTasksScreen}
          reducedMotion={reducedMotion}
        />
      )}
    </AnimatePresence>,
    portalTarget
  );
};

interface TaskDropdownBodyProps {
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  canOpenTasksScreen: boolean;
  reducedMotion: boolean;
}

const PANEL_WIDTH = 396;

const TaskDropdownBody: React.FC<TaskDropdownBodyProps> = ({
  onClose,
  anchorRef,
  canOpenTasksScreen,
  reducedMotion,
}) => {
  const {
    currentBusiness,
    currentBranchId,
    currentUser,
    staffList,
    language,
    actingStaffSession,
  } = useAtriumSelector(
    (s) => ({
      currentBusiness: selectCurrentBusinessFromState(s),
      currentBranchId: s.currentBranchId,
      currentUser: s.currentUser,
      staffList: selectCurrentStaffFromState(s),
      language: s.language,
      actingStaffSession: s.actingStaffSession || null,
    }),
    shallowEqualObjects
  );

  const { openQuickTaskModal, extendActingStaffActivity } = useAtriumActions();
  const containerRef = useRef<HTMLDivElement>(null);
  const [tasksRevision, setTasksRevision] = useState(0);
  const [filterMode, setFilterMode] = useState<'all' | 'open'>('all');
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(() => new Set());
  const [sessionTouchedIds, setSessionTouchedIds] = useState<Set<string>>(() => new Set());
  // Snapshot initial display order while panel stays open so checking/unchecking doesn't yank rows under the cursor
  const stableOrderRef = useRef<string[] | null>(null);

  const [coords, setCoords] = useState<{ top: number; left: number; origin: string }>({
    top: 76,
    left: 24,
    origin: language === 'ar' ? 'top left' : 'top right',
  });

  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const L = useCallback(
    (en: string, fr: string, ar: string) => (isAr ? ar : isFr ? fr : en),
    [isAr, isFr]
  );

  // Sync with task mutations from TasksWorkspace, QuickTaskModal, or other tabs
  useEffect(() => {
    const bump = () => setTasksRevision((r) => r + 1);
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === 'atrium_tasks_cache_v1') bump();
    };
    window.addEventListener('atrium:tasks-updated', bump);
    window.addEventListener('atrium-task-created', bump);
    window.addEventListener('atrium-task-updated', bump);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('atrium:tasks-updated', bump);
      window.removeEventListener('atrium-task-created', bump);
      window.removeEventListener('atrium-task-updated', bump);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const resolution = useMemo(() => {
    void tasksRevision;
    return resolveUserCurrentTasks({
      accountId: currentBusiness?.accountId || '',
      businessId: currentBusiness?.id || '',
      branchId: currentBranchId,
      category: currentBusiness?.category || 'membership_session',
      staffList,
      currentUserId: currentUser?.id,
      currentUserFullName: currentUser?.fullName,
      currentUserEmail: currentUser?.email,
      actingStaffId: actingStaffSession?.staffId,
      actingStaffName: actingStaffSession?.staffName,
      sessionTouchedIds,
      seedIfMissing: false,
    });
  }, [
    tasksRevision,
    currentBusiness?.accountId,
    currentBusiness?.id,
    currentBusiness?.category,
    currentBranchId,
    staffList,
    currentUser?.id,
    currentUser?.fullName,
    currentUser?.email,
    actingStaffSession?.staffId,
    actingStaffSession?.staffName,
    sessionTouchedIds,
  ]);

  // Reset stable order when active user changes
  useEffect(() => {
    stableOrderRef.current = null;
  }, [resolution.actorStaffId, currentBusiness?.id]);

  const orderedTasks = useMemo(() => {
    if (!stableOrderRef.current) {
      stableOrderRef.current = resolution.tasks.map((t) => t.id);
    } else {
      const existing = new Set(stableOrderRef.current);
      const newIds = resolution.tasks
        .filter((t) => !existing.has(t.id))
        .map((t) => t.id);
      if (newIds.length > 0) {
        stableOrderRef.current = [...newIds, ...stableOrderRef.current];
      }
    }

    const orderIndex = new Map<string, number>();
    stableOrderRef.current.forEach((id, idx) => orderIndex.set(id, idx));

    const list =
      filterMode === 'open'
        ? resolution.tasks.filter(
            (t) => t.status !== 'done' || sessionTouchedIds.has(t.id)
          )
        : resolution.tasks;

    return [...list].sort((a, b) => {
      const ia = orderIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const ib = orderIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return ia - ib;
    });
  }, [resolution.tasks, filterMode, sessionTouchedIds]);

  const updatePlacement = useCallback(() => {
    if (typeof window === 'undefined') return;
    const anchor = anchorRef.current;
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = document.documentElement.clientHeight || window.innerHeight;
    const width = Math.min(PANEL_WIDTH, vw - 24);
    const panelH = containerRef.current?.offsetHeight || 420;

    if (!anchor) {
      setCoords({
        top: 76,
        left: isAr ? 16 : Math.max(12, vw - width - 24),
        origin: isAr ? 'top left' : 'top right',
      });
      return;
    }

    const rect = anchor.getBoundingClientRect();
    const pos = calculatePopoverPlacement(
      rect,
      width,
      panelH,
      isAr ? 'bottom-start' : 'bottom-end',
      10,
      { width: vw, height: vh }
    );
    const clampedLeft = Math.max(12, Math.min(pos.left, vw - width - 12));
    setCoords({
      top: Math.round(pos.top),
      left: Math.round(clampedLeft),
      origin: isAr ? 'top left' : 'top right',
    });
  }, [anchorRef, isAr]);

  useLayoutEffect(() => {
    updatePlacement();
  }, [updatePlacement, orderedTasks.length]);

  useEffect(() => {
    const onResize = () => updatePlacement();
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('scroll', onResize, { passive: true, capture: true });
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [updatePlacement]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        !anchorRef.current?.contains(target) &&
        !target.closest('button[aria-label="Open current tasks menu"]')
      ) {
        onClose();
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('pointerdown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose, anchorRef]);

  const handleToggleTaskDone = useCallback(
    (task: AtriumTask, e?: React.MouseEvent) => {
      e?.stopPropagation();
      extendActingStaffActivity();
      playSelectionSound();

      const nextStatus = task.status === 'done' ? 'todo' : 'done';
      setSessionTouchedIds((prev) => {
        const next = new Set(prev);
        next.add(task.id);
        return next;
      });

      const res = tasksService.updateTaskStatus({
        taskId: task.id,
        status: nextStatus,
        actorStaffId: resolution.actorStaffId,
      });

      if (res.ok) {
        setTasksRevision((r) => r + 1);
        window.dispatchEvent(
          new CustomEvent('atrium-task-updated', { detail: res.task })
        );
      }
    },
    [extendActingStaffActivity, resolution.actorStaffId]
  );

  const handleToggleChecklistItem = useCallback(
    (task: AtriumTask, itemId: string, e: React.MouseEvent) => {
      e.stopPropagation();
      extendActingStaffActivity();
      playSelectionSound();

      const updated = tasksService.toggleChecklistItem({
        taskId: task.id,
        itemId,
        actorStaffId: resolution.actorStaffId,
      });

      if (updated) {
        setTasksRevision((r) => r + 1);
        window.dispatchEvent(
          new CustomEvent('atrium-task-updated', { detail: updated })
        );
      }
    },
    [extendActingStaffActivity, resolution.actorStaffId]
  );

  const toggleExpanded = useCallback((taskId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }, []);

  const formatDueChip = (task: AtriumTask, lang: SupportedLanguage): { label: string; isOverdue: boolean } => {
    if (!task.dueAt) {
      return {
        label: lang === 'ar' ? 'اليوم' : lang === 'fr' ? "Aujourd'hui" : 'Today',
        isOverdue: false,
      };
    }
    const dueMs = new Date(task.dueAt).getTime();
    const nowMs = Date.now();
    const isOverdue = task.status !== 'done' && dueMs < nowMs;
    const dueStr = toAlgiersDateString(new Date(task.dueAt));
    const todayStr = toAlgiersDateString(new Date());

    if (isOverdue) {
      return {
        label: lang === 'ar' ? 'متأخرة' : lang === 'fr' ? 'En retard' : 'Overdue',
        isOverdue: true,
      };
    }
    if (dueStr === todayStr) {
      const dt = new Date(task.dueAt);
      const hh = String(dt.getHours()).padStart(2, '0');
      const mm = String(dt.getMinutes()).padStart(2, '0');
      return {
        label: `${hh}:${mm}`,
        isOverdue: false,
      };
    }
    return {
      label: dueStr.slice(5),
      isOverdue: false,
    };
  };

  const priorityLabel = (priority: TaskPriority, lang: SupportedLanguage): string | null => {
    switch (priority) {
      case 'urgent':
        return lang === 'ar' ? 'عاجلة' : lang === 'fr' ? 'Urgent' : 'Urgent';
      case 'high':
        return lang === 'ar' ? 'مهمة' : lang === 'fr' ? 'Prioritaire' : 'High';
      default:
        return null;
    }
  };

  const panelTransition = reducedMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 460, damping: 32 };

  const itemTransition = reducedMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 480, damping: 32 };

  const firstName = resolution.actorDisplayName
    ? resolution.actorDisplayName.split(' ')[0]
    : L('User', 'Agent', 'المستخدم');

  return (
    <motion.div
      ref={containerRef}
      role="dialog"
      aria-label={L('Current tasks', 'Tâches en cours', 'المهام الحالية')}
      initial={reducedMotion ? false : { opacity: 0, y: -8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
      transition={panelTransition}
      className="fixed z-[99999] w-[400px] max-w-[calc(100vw-24px)] pointer-events-auto select-none outline-none font-sans"
      style={{
        position: 'fixed',
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        zIndex: 99999,
        transformOrigin: coords.origin,
      }}
    >
      <div className="atr-topbar-dropdown overflow-hidden flex flex-col">
        {/* Header: Title, quiet metadata & unified neutral switcher */}
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="t-label font-semibold text-[var(--ink)] truncate">
              {L('Tasks', 'Tâches', 'المهام')}
              <span className="font-normal text-[var(--text-3)]"> · {firstName}</span>
            </span>
            <span className="t-cap text-[var(--text-3)] tabular-nums truncate">
              {resolution.openCount}{' '}
              {L('remaining', 'en cours', 'قيد الإنجاز')}
              {resolution.doneTodayCount > 0
                ? ` · ${resolution.doneTodayCount} ${L('done', 'terminées', 'منجزة')}`
                : ''}
            </span>
          </div>

          <LiveSegmentedControl
            variant="neutral"
            size="sm"
            aria-label={L('Filter tasks', 'Filtrer les tâches', 'تصفية المهام')}
            value={filterMode}
            onValueChange={(val) => {
              playSelectionSound();
              setFilterMode(val === 'open' ? 'open' : 'all');
            }}
            className="shrink-0"
            options={[
              { value: 'all', label: L('All', 'Toutes', 'الكل') },
              { value: 'open', label: L('Active', 'À faire', 'الحالية') },
            ]}
          />
        </div>

        {/* Task List (borderless rows, whitespace & typography separation) */}
        <div className="flex flex-col gap-1 px-2.5 py-1 max-h-[380px] overflow-y-auto">
          <AnimatePresence mode="popLayout" initial={false}>
            {orderedTasks.length === 0 ? (
              <motion.div
                key="empty-tasks"
                initial={reducedMotion ? false : { opacity: 0, y: -4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: reducedMotion ? 0 : 0.16 }}
                className="px-4 py-10 flex flex-col items-center text-center gap-2"
              >
                <span className="w-10 h-10 rounded-[12px] bg-[var(--chip)] flex items-center justify-center text-[var(--ok-fg)]">
                  <CheckCircle2 size={18} strokeWidth={1.85} aria-hidden="true" />
                </span>
                <p className="t-label font-semibold text-[var(--ink)]">
                  {L(
                    'All caught up for now',
                    'Aucune tâche en attente',
                    'لا توجد مهام حالية'
                  )}
                </p>
                <p className="t-cap text-[var(--text-3)] max-w-[260px] leading-[1.45]">
                  {L(
                    'New assigned tasks will appear here as they come in.',
                    'Les prochaines tâches assignées apparaîtront ici.',
                    'ستظهر المهام الجديدة المسندة إليك هنا.'
                  )}
                </p>
              </motion.div>
            ) : (
              orderedTasks.map((task) => {
                const isDone = task.status === 'done';
                const due = formatDueChip(task, language);
                const hasChecklist = task.checklist.length > 0;
                const doneSteps = task.checklist.filter((c) => c.done).length;
                const isExpanded = expandedTaskIds.has(task.id);
                const isPool = task.assignees.length === 0;
                const elevatedPriority = !isDone ? priorityLabel(task.priority, language) : null;

                return (
                  <motion.div
                    key={task.id}
                    layout={!reducedMotion}
                    initial={reducedMotion ? false : { opacity: 0, y: -6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
                    transition={itemTransition}
                    className={`rounded-[14px] transition-colors ${
                      isDone
                        ? 'opacity-65 hover:opacity-85 hover:bg-[var(--hover)]/60'
                        : 'hover:bg-[var(--hover)]/75'
                    }`}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={(e) => handleToggleTaskDone(task, e)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleToggleTaskDone(task);
                        }
                      }}
                      className="flex items-start gap-3 px-2.5 py-3 cursor-pointer rounded-[14px]"
                    >
                      {/* Calm Neutral Checkbox */}
                      <motion.span
                        whileTap={reducedMotion ? undefined : { scale: 0.86 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                        aria-checked={isDone}
                        role="checkbox"
                        className={`mt-0.5 w-[18px] h-[18px] rounded-[6px] grid place-items-center shrink-0 transition-colors ${
                          isDone
                            ? 'bg-[var(--ink)] text-[var(--card)] border border-[var(--ink)]'
                            : 'bg-transparent border border-[color-mix(in_srgb,var(--ink)_26%,transparent)] text-transparent hover:border-[var(--ink)]'
                        }`}
                      >
                        <AnimatePresence initial={false}>
                          {isDone && (
                            <motion.span
                              key="chk"
                              initial={reducedMotion ? false : { scale: 0.4, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              exit={reducedMotion ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
                              transition={
                                reducedMotion
                                  ? { duration: 0 }
                                  : { type: 'spring', stiffness: 580, damping: 24 }
                              }
                              className="grid place-items-center"
                            >
                              <Check size={12} strokeWidth={2.75} data-icon-role="checklist-check" aria-hidden="true" />
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </motion.span>

                      {/* Title & Quiet Unboxed Metadata */}
                      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                        <span
                          className={`t-label leading-[1.35] truncate transition-colors ${
                            isDone
                              ? 'line-through text-[var(--text-3)] font-normal'
                              : 'text-[var(--ink)] font-medium'
                          }`}
                        >
                          {task.title}
                        </span>

                        <div className="flex items-center flex-wrap gap-x-1.5 gap-y-1 t-cap text-[var(--text-3)]">
                          <span
                            className={`inline-flex items-center gap-1 tabular-nums ${
                              due.isOverdue
                                ? 'text-[var(--atr-danger)] font-medium'
                                : ''
                            }`}
                          >
                            {due.isOverdue ? (
                              <AlertCircle size={12} strokeWidth={2} aria-hidden="true" />
                            ) : (
                              <Clock size={12} strokeWidth={1.85} aria-hidden="true" />
                            )}
                            {due.label}
                          </span>

                          {elevatedPriority && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  task.priority === 'urgent'
                                    ? 'text-[var(--atr-danger)] font-medium'
                                    : 'text-[var(--text-2)] font-medium'
                                }
                              >
                                {elevatedPriority}
                              </span>
                            </>
                          )}

                          {isPool && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[var(--text-2)]">
                                {L('Pool', 'Équipe', 'الفريق')}
                              </span>
                            </>
                          )}

                          {hasChecklist && (
                            <>
                              <span aria-hidden="true">·</span>
                              <button
                                type="button"
                                data-no-liquid=""
                                onClick={(e) => toggleExpanded(task.id, e)}
                                className="inline-flex items-center gap-1 text-[var(--text-2)] hover:text-[var(--ink)] tabular-nums cursor-pointer transition-colors"
                                title={L('Show checklist', 'Afficher les étapes', 'عرض الخطوات')}
                              >
                                <ListChecks size={12} strokeWidth={1.9} aria-hidden="true" />
                                <span>
                                  {doneSteps}/{task.checklist.length}
                                </span>
                                <ChevronDown
                                  size={12}
                                  strokeWidth={2}
                                  aria-hidden="true"
                                  className={`transition-transform duration-150 ${isExpanded ? 'rotate-180' : ''}`}
                                />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Expandable Checklist Sub-steps (no divider line, clean indent) */}
                    <AnimatePresence initial={false}>
                      {hasChecklist && isExpanded && (
                        <motion.div
                          initial={reducedMotion ? false : { height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                          transition={
                            reducedMotion
                              ? { duration: 0 }
                              : { type: 'spring', stiffness: 420, damping: 32 }
                          }
                          className="overflow-hidden"
                        >
                          <div className="ps-[40px] pe-3 pb-3 pt-0.5 flex flex-col gap-2">
                            {task.checklist.map((step) => (
                              <button
                                key={step.id}
                                type="button"
                                data-no-liquid=""
                                onClick={(e) =>
                                  handleToggleChecklistItem(task, step.id, e)
                                }
                                className="flex items-center gap-2.5 py-0.5 text-left rtl:text-right cursor-pointer group/step"
                              >
                                <span
                                  className={`w-[15px] h-[15px] rounded-[5px] grid place-items-center shrink-0 transition-colors ${
                                    step.done
                                      ? 'bg-[var(--ok-fg)] text-white border border-[var(--ok-fg)]'
                                      : 'bg-transparent border border-[color-mix(in_srgb,var(--ink)_24%,transparent)] text-transparent group-hover/step:border-[var(--ink)]'
                                  }`}
                                >
                                  <Check size={10} strokeWidth={2.75} aria-hidden="true" />
                                </span>
                                <span
                                  className={`t-cap leading-[1.4] truncate ${
                                    step.done
                                      ? 'line-through text-[var(--text-3)]'
                                      : 'text-[var(--text-2)] group-hover/step:text-[var(--ink)]'
                                  }`}
                                >
                                  {step.label}
                                </span>
                              </button>
                            ))}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })
            )}
          </AnimatePresence>
        </div>

        {/* Footer: Clean borderless neutral links */}
        <div className="px-5 pt-3 pb-4 flex items-center justify-between gap-3">
          <button
            type="button"
            data-no-liquid=""
            onClick={() => {
              onClose();
              openQuickTaskModal();
            }}
            className="t-small font-semibold text-[var(--ink)] hover:opacity-70 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-opacity"
          >
            <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
            <span>{L('New task', 'Nouvelle tâche', 'مهمة جديدة')}</span>
          </button>

          {canOpenTasksScreen && (
            <button
              type="button"
              data-no-liquid=""
              onClick={() => {
                setScreen('tasks');
                onClose();
              }}
              className="t-small font-medium text-[var(--text-2)] hover:text-[var(--ink)] flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <CheckSquare size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>{L('All tasks', 'Toutes les tâches', 'كل المهام')}</span>
              <ArrowUpRight size={13} strokeWidth={2} aria-hidden="true" className="rtl:-scale-x-100" />
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default TaskDropdown;
