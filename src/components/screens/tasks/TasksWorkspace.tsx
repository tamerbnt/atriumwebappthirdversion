import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Hand,
  Inbox,
  ListChecks,
  Pencil,
  Play,
  Plus,
  Search,
  Settings2,
  ShieldAlert,
  ShieldOff,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { Button, Toggle } from '@/atrium/core';
import { EmptyState } from '../../../atrium/components/EmptyState';
import {
  ScreenHeaderBar,
  ScreenKpisDropdownFromBanner,
  ScreenPod,
  ScreenCollectionToolbar,
  KineticCollectionStage,
  KineticEmptyStateMotion,
  KineticFilterModal,
  KineticFilterSection,
  KineticFloatingBulkBar,
  KineticModalShell,
  KineticSlideOverInspector,
  InspectorCard,
  InspectorKeyValue,
  InspectorListItem,
  InspectorQuickActions,
  InspectorSection,
  InspectorWideButton,
  KineticRowData,
  KineticRowFanAction,
  KineticDetailAction,
  KineticBulkAction,
  ActiveFilterChip,
  computeInitialsColor,
  extractInitials,
  downloadCsvSafe,
} from '../../ui/kinetic';
import {
  SkeletonCollectionScreen,
  SkeletonTable,
  SkeletonCardGrid,
} from '../../ui/skeleton/StructuralSkeletons';
import { useSkeletonLoading } from '../../../hooks/useSkeletonLoading';
import { preloadTabModule, useTabTransition, COLLECTION_MORPH_MODES } from '../../../hooks/useTabTransition';
import { TabTransitionPanel } from '../../ui/skeleton/TabTransitionPanel';
import { TasksTabSkeleton } from '../../ui/skeleton/TabSkeletons';
import { LabelInput } from '../../ui/LabelInput';
import { AtriumButton } from '../../ui/AtriumButton';
import {
  addNotification,
  selectCurrentBusinessFromState,
  selectCurrentBusinessConfigFromState,
  selectCurrentBranchFromState,
  selectCurrentStaffFromState,
  setScreenAction,
  showToast,
  useAtriumActions,
  useAtriumSelector,
  shallowEqualObjects,
} from '../../../services/store';
import { tasksService } from '../../../lib/supabase/services/tasksService';
import { notificationsService } from '../../../lib/supabase/services/notificationsService';
import {
  canJumpToTaskLink,
  getDefaultWorkweekMode,
  getTaskPresetsForCategory,
  toAlgiersDateString,
} from '../../../utils/categoryContextRegistry';
import { getEffectiveUserRole, normalizeBusinessCategory } from '../../../utils/staffRules';
import { getRoleDefinition } from '../../../utils/roleCatalog';
import type { RolePermissionState } from '../../../utils/routePermissions';
import { TeamDispatchBoard, type DispatchViewMode, type QuickCreatePayload } from './TeamDispatchBoard';
import { useIsReadOnlyAuditor, useScreenAccessMode } from '../../../hooks/useIsReadOnlyAuditor';

const loadTaskSlideOverInspector = () => import('./TaskSlideOverInspector');
const loadTaskCalendarPod = () => import('./TaskCalendarPod');
const loadStaffTasksDrawer = () => import('./StaffTasksInspectorDrawer');

const TaskSlideOverInspector = React.lazy(() =>
  loadTaskSlideOverInspector().then((m) => ({ default: m.TaskSlideOverInspector }))
);
const TaskCalendarPod = React.lazy(() =>
  loadTaskCalendarPod().then((m) => ({ default: m.TaskCalendarPod }))
);
const StaffTasksInspectorDrawer = React.lazy(() =>
  loadStaffTasksDrawer().then((m) => ({ default: m.StaffTasksInspectorDrawer }))
);
import type {
  AtriumTask,
  AutomationRule,
  AutomationRunLog,
  BusinessCategory,
  TaskPriority,
  TaskRoutineTemplate,
  TaskSavedFilter,
  TaskStatus,
  TeamRecord,
} from '../../../types/index';

type TasksQuickScope = 'all' | 'my_day' | 'routines';

export const TasksWorkspace: React.FC = () => {
  const {
    currentBusiness,
    currentBranch,
    currentBranchId,
    currentUser,
    staffList,
    language,
    actingStaffSession,
    isSyncing,
    networkMode,
    activePmRole,
    activeGarageRole,
    activeRealEstateRole,
    activeManufacturingRole,
    activeLegalRole,
    activeLogisticsRole,
    activeContractorRole,
    activeAgriRole,
    activeMembershipRole,
    activeAppointmentRole,
    activePosRole,
    activeEducationRole,
    activeTradingRole,
    activeMedicalRole,
    activeRentalRole,
    activeFreelanceRole,
    businessConfig,
  } = useAtriumSelector(
    (s) => ({
      currentBusiness: selectCurrentBusinessFromState(s),
      currentBranch: selectCurrentBranchFromState(s),
      currentBranchId: s.currentBranchId,
      currentUser: s.currentUser,
      staffList: selectCurrentStaffFromState(s),
      language: s.language,
      actingStaffSession: s.actingStaffSession,
      isSyncing: s.isSyncing,
      networkMode: s.networkMode || 'online',
      activePmRole: s.activePmRole,
      activeGarageRole: s.activeGarageRole,
      activeRealEstateRole: s.activeRealEstateRole,
      activeManufacturingRole: s.activeManufacturingRole,
      activeLegalRole: s.activeLegalRole,
      activeLogisticsRole: s.activeLogisticsRole,
      activeContractorRole: s.activeContractorRole,
      activeAgriRole: s.activeAgriRole,
      activeMembershipRole: s.activeMembershipRole,
      activeAppointmentRole: s.activeAppointmentRole,
      activePosRole: s.activePosRole,
      activeEducationRole: s.activeEducationRole,
      activeTradingRole: s.activeTradingRole,
      activeMedicalRole: s.activeMedicalRole,
      activeRentalRole: s.activeRentalRole,
      activeFreelanceRole: s.activeFreelanceRole,
      businessConfig: selectCurrentBusinessConfigFromState(s),
    }),
    shallowEqualObjects
  );
  const { openQuickTaskModal, extendActingStaffActivity, retryCloudSync } = useAtriumActions();

  const category = normalizeBusinessCategory(currentBusiness.category) as BusinessCategory;
  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const L = useCallback(
    (en: string, fr: string, ar: string) => (isAr ? ar : isFr ? fr : en),
    [isAr, isFr]
  );

  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const tasksAccessMode = useScreenAccessMode('tasks');
  const isReadOnly = isReadOnlyAuditor || tasksAccessMode === 'view_only';

  const permState: RolePermissionState = useMemo(
    () => ({
      currentUser,
      accountId: currentBusiness.accountId,
      businessId: currentBusiness.id,
      branchId: currentBranchId,
      activePmRole,
      activeGarageRole,
      activeRealEstateRole,
      activeManufacturingRole,
      activeLegalRole,
      activeLogisticsRole,
      activeContractorRole,
      activeAgriRole,
      activeMembershipRole,
      activeAppointmentRole,
      activePosRole,
      activeEducationRole,
      activeTradingRole,
      activeMedicalRole,
      activeRentalRole,
      activeFreelanceRole,
      businessConfig,
    }),
    [
      currentUser,
      currentBusiness.accountId,
      currentBusiness.id,
      currentBranchId,
      activePmRole,
      activeGarageRole,
      activeRealEstateRole,
      activeManufacturingRole,
      activeLegalRole,
      activeLogisticsRole,
      activeContractorRole,
      activeAgriRole,
      activeMembershipRole,
      activeAppointmentRole,
      activePosRole,
      activeEducationRole,
      activeTradingRole,
      activeMedicalRole,
      activeRentalRole,
      activeFreelanceRole,
      businessConfig,
    ]
  );

  const actorStaffId =
    actingStaffSession?.staffId || currentUser?.id || staffList[0]?.id || 'staff_owner';
  const effectiveRole = getEffectiveUserRole(category, permState);
  const roleDef = getRoleDefinition(category, effectiveRole);
  const canManageAutomations =
    Boolean(roleDef?.tasksManageAutomations) ||
    currentUser.roleRank >= 6 ||
    ['owner', 'manager', 'gerant', 'direction', 'club_manager', 'branch_manager'].includes(effectiveRole);

  // Core data state (single calm two-column dispatch screen — zero top tabs)
  const isManagerLike = canManageAutomations;
  const [dispatchView, setDispatchView] = useState<DispatchViewMode>('active');
  const [quickScope, setQuickScope] = useState<TasksQuickScope>(() => (isManagerLike ? 'all' : 'my_day'));
  const [tasks, setTasks] = useState<AtriumTask[]>([]);
  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [runLogs, setRunLogs] = useState<AutomationRunLog[]>([]);
  const [savedFilters, setSavedFilters] = useState<TaskSavedFilter[]>([]);
  const [routineTemplates, setRoutineTemplates] = useState<TaskRoutineTemplate[]>([]);

  // View & Collection state (100% Membership Clients pattern)
  const [viewMode, setViewMode] = useState<'list' | 'grid' | 'calendar'>('list');
  const viewTransition = useTabTransition(viewMode, { kind: 'segmented', preserveLayoutBetween: COLLECTION_MORPH_MODES });
  const displayViewMode = viewTransition.settledTab;
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [priorityFilter, setPriorityFilter] = useState<string>('All');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('All');
  const [kindFilter, setKindFilter] = useState<string>('All');
  const [alertsOnly, setAlertsOnly] = useState(false);
  const [selectedSavedFilterId, setSelectedSavedFilterId] = useState('');
  const [sortBy, setSortBy] = useState<string>('dueAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(() => new Set());
  const [expandedTaskIds, setExpandedTaskIds] = useState<Set<string>>(() => new Set());
  const [pinnedTaskIds, setPinnedTaskIds] = useState<Set<string>>(() => new Set());
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null);
  const [detailStaffId, setDetailStaffId] = useState<string | null>(null);
  const [staffDrawerMounted, setStaffDrawerMounted] = useState(false);

  // Modals & Drawers
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [inspectorMounted, setInspectorMounted] = useState(false);
  const [isSaveFilterOpen, setIsSaveFilterOpen] = useState(false);
  const [newFilterName, setNewFilterName] = useState('');
  const [blockTargetTaskId, setBlockTargetTaskId] = useState<string | null>(null);
  const [blockReasonInput, setBlockReasonInput] = useState('');
  const [isBulkReassignOpen, setIsBulkReassignOpen] = useState(false);
  const [bulkReassignStaffIds, setBulkReassignStaffIds] = useState<string[]>([]);

  const filterButtonRef = useRef<HTMLButtonElement | null>(null);
  const ruleFilterButtonRef = useRef<HTMLButtonElement | null>(null);
  const panelOpenerRef = useRef<HTMLElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lastSelectedIndexRef = useRef<number | null>(null);

  const reloadWorkspace = useCallback(() => {
    const bundle = tasksService.loadWorkspace({
      accountId: currentBusiness.accountId,
      businessId: currentBusiness.id,
      branchId: currentBranchId,
      category,
      staff: staffList,
    });
    setTasks(bundle.tasks);
    setTeams(bundle.teams);
    setRules(bundle.automationRules);
    setRunLogs(bundle.runLogs);
    setSavedFilters(bundle.savedFilters);
    setRoutineTemplates(bundle.routineTemplates);
  }, [currentBusiness.accountId, currentBusiness.id, currentBranchId, category, staffList]);

  const handleLoadSampleTasks = useCallback(() => {
    const added = tasksService.seedDemoTeamTasks({
      accountId: currentBusiness.accountId,
      businessId: currentBusiness.id,
      branchId: currentBranchId,
      category,
      staff: staffList,
      language,
    });
    if (added > 0) reloadWorkspace();
  }, [currentBusiness.accountId, currentBusiness.id, currentBranchId, category, staffList, language, reloadWorkspace]);

  useEffect(() => {
    // Populate sample tasks once per business in dev preview so Team Board can be inspected immediately.
    if (import.meta.env.DEV && currentBusiness?.id && typeof window !== 'undefined') {
      const flagKey = `atrium_tasks_demo_seeded_${currentBusiness.id}`;
      if (!window.localStorage.getItem(flagKey)) {
        const existing = tasksService.loadWorkspace({
          accountId: currentBusiness.accountId,
          businessId: currentBusiness.id,
          branchId: currentBranchId,
          category,
          staff: staffList,
        });
        if (existing.tasks.length === 0) {
          tasksService.seedDemoTeamTasks({
            accountId: currentBusiness.accountId,
            businessId: currentBusiness.id,
            branchId: currentBranchId,
            category,
            staff: staffList,
            language,
          });
        }
        window.localStorage.setItem(flagKey, '1');
      }
    }
    reloadWorkspace();
    if (!currentBusiness?.id) return;
    let cancelled = false;
    void tasksService
      .hydrateWorkspaceFromSupabase({
        accountId: currentBusiness.accountId,
        businessId: currentBusiness.id,
        branchId: currentBranchId,
      })
      .then((res) => {
        if (!cancelled && res.ok && res.fetchedCount > 0) {
          reloadWorkspace();
        }
      });
    return () => {
      cancelled = true;
    };
  }, [reloadWorkspace, currentBusiness.accountId, currentBusiness.id, currentBranchId]);

  useEffect(() => {
    if (!currentBusiness?.id) return;
    void notificationsService.fetchPrefsForBusiness(
      currentBusiness.id,
      actorStaffId,
      currentBusiness.accountId
    );
  }, [currentBusiness.id, currentBusiness.accountId, actorStaffId]);

  // Listen to global QuickTaskModal create/update events
  useEffect(() => {
    const onTaskMutated = () => {
      reloadWorkspace();
    };
    window.addEventListener('atrium-task-created', onTaskMutated);
    window.addEventListener('atrium-task-updated', onTaskMutated);
    return () => {
      window.removeEventListener('atrium-task-created', onTaskMutated);
      window.removeEventListener('atrium-task-updated', onTaskMutated);
    };
  }, [reloadWorkspace]);

  // Skeleton & offline handling matching MembershipMembersView
  const { showSkeleton, isTimedOut, isOffline, retry } = useSkeletonLoading({
    isLoading: isSyncing || networkMode === 'force_skeleton',
    hasCachedData: tasks.length > 0,
  });
  const isErrorState = networkMode === 'offline';
  const [mountStage, setMountStage] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => setMountStage(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const metrics = useMemo(() => tasksService.computeSummaryMetrics(tasks), [tasks]);
  const activeStaff = useMemo(
    () => staffList.filter((s) => s.status !== 'frozen' && s.status !== 'terminated'),
    [staffList]
  );

  const statusLabel = useCallback(
    (st: TaskStatus) => {
      switch (st) {
        case 'todo':
          return L('To Do', 'À faire', 'للإنجاز');
        case 'in_progress':
          return L('In Progress', 'En cours', 'قيد التنفيذ');
        case 'blocked':
          return L('Blocked', 'Bloquée', 'متوقفة');
        case 'waiting_external':
          return L('Waiting External', 'Attente tiers', 'انتظار');
        case 'in_review':
          return L('In Review', 'À valider', 'مراجعة');
        case 'done':
          return L('Done', 'Terminée', 'منجزة');
        case 'cancelled':
          return L('Cancelled', 'Annulée', 'ملغاة');
      }
    },
    [L]
  );

  const priorityLabel = useCallback(
    (pr: TaskPriority) => {
      switch (pr) {
        case 'urgent':
          return L('Urgent', 'Urgente', 'عاجلة');
        case 'high':
          return L('High', 'Haute', 'عالية');
        case 'normal':
          return L('Normal', 'Normale', 'عادية');
        case 'low':
          return L('Low', 'Basse', 'منخفضة');
      }
    },
    [L]
  );

  const deferredSearch = useDeferredValue(searchQuery);
  const deferredStatus = useDeferredValue(statusFilter);
  const deferredPriority = useDeferredValue(priorityFilter);
  const deferredAssignee = useDeferredValue(assigneeFilter);
  const deferredKind = useDeferredValue(kindFilter);

  const deferredQuickScope = useDeferredValue(quickScope);

  const matchesSharedTaskFilters = useCallback(
    (task: AtriumTask, includeAssignee: boolean): boolean => {
      if (task.deletedAt || task.archivedAt) return false;
      const q = deferredSearch.trim().toLowerCase();
      const todayStr = toAlgiersDateString(new Date());
      const nowMs = Date.now();
      const saved = savedFilters.find((f) => f.id === selectedSavedFilterId);

      if (deferredQuickScope === 'my_day' && task.status !== 'done') {
        const isMine =
          task.assignees.length === 0 ||
          task.assignees.some((a) => a.staffId === actorStaffId);
        const isDueTodayOrOverdue = task.dueAt
          ? toAlgiersDateString(new Date(task.dueAt)) <= todayStr
          : true;
        if (!isMine || !isDueTodayOrOverdue) return false;
      } else if (deferredQuickScope === 'routines') {
        if (task.kind !== 'routine_checklist') return false;
      }

      if (q) {
        const staffNames = task.assignees
          .map((a) => staffList.find((st) => st.id === a.staffId)?.fullName || '')
          .join(' ')
          .toLowerCase();
        const hay = `${task.title} ${task.description || ''} ${task.linkLabel || ''} ${staffNames}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (alertsOnly && task.status !== 'done') {
        const isOverdue = Boolean(
          task.dueAt &&
            task.status !== 'cancelled' &&
            new Date(task.dueAt).getTime() < nowMs
        );
        if (task.status !== 'blocked' && !isOverdue && !task.reassignmentRequired) {
          return false;
        }
      }

      if (deferredPriority !== 'All' && task.priority !== deferredPriority) return false;
      if (deferredKind !== 'All' && task.kind !== deferredKind) return false;

      if (includeAssignee) {
        if (deferredAssignee === 'unassigned') {
          if (task.assignees.length > 0) return false;
        } else if (deferredAssignee !== 'All') {
          if (!task.assignees.some((a) => a.staffId === deferredAssignee)) return false;
        }
      }

      if (saved && task.status !== 'done') {
        if (saved.filterSpec.status?.length && !saved.filterSpec.status.includes(task.status)) {
          return false;
        }
        if (
          saved.filterSpec.onlyOverdue &&
          (!task.dueAt || new Date(task.dueAt).getTime() >= nowMs)
        ) {
          return false;
        }
      }

      return true;
    },
    [
      deferredQuickScope,
      deferredSearch,
      deferredPriority,
      deferredKind,
      deferredAssignee,
      alertsOnly,
      selectedSavedFilterId,
      savedFilters,
      staffList,
      actorStaffId,
    ]
  );

  // Accurate counts for the right-column calm switcher (Active / Unassigned / Done)
  const dispatchViewCounts = useMemo(() => {
    let active = 0;
    let unassigned = 0;
    let done = 0;
    for (const t of tasks) {
      if (!matchesSharedTaskFilters(t, false)) continue;
      if (t.status === 'cancelled') continue;
      if (t.status === 'done') {
        if (deferredAssignee === 'All' || t.assignees.some((a) => a.staffId === deferredAssignee)) {
          done += 1;
        }
      } else if (t.assignees.length === 0) {
        unassigned += 1;
      } else if (
        deferredAssignee === 'All' ||
        t.assignees.some((a) => a.staffId === deferredAssignee)
      ) {
        active += 1;
      }
    }
    return { active, unassigned, done };
  }, [tasks, matchesSharedTaskFilters, deferredAssignee]);

  const filteredTasks = useMemo(() => {
    const list = tasks.filter((task) => {
      if (task.deletedAt || task.archivedAt) return false;

      const includeAssignee = dispatchView !== 'unassigned';
      if (!matchesSharedTaskFilters(task, includeAssignee)) return false;
      if (task.status === 'cancelled') return false;
      if (dispatchView === 'done') return task.status === 'done';
      if (dispatchView === 'unassigned') {
        return task.status !== 'done' && task.assignees.length === 0;
      }
      return task.status !== 'done' && task.assignees.length > 0;
    });

    // Sort with pinned tasks first
    const priorityRank: Record<TaskPriority, number> = {
      urgent: 4,
      high: 3,
      normal: 2,
      low: 1,
    };
    const sorted = [...list].sort((a, b) => {
      const aPin = pinnedTaskIds.has(a.id) ? 1 : 0;
      const bPin = pinnedTaskIds.has(b.id) ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;

      let cmp = 0;
      if (sortBy === 'title') {
        cmp = a.title.localeCompare(b.title);
      } else if (sortBy === 'status') {
        cmp = a.status.localeCompare(b.status);
      } else if (sortBy === 'priority') {
        cmp = priorityRank[a.priority] - priorityRank[b.priority];
      } else if (sortBy === 'assignees') {
        cmp = a.assignees.length - b.assignees.length;
      } else if (dispatchView === 'done') {
        const aTime = new Date(a.completedAt || a.updatedAt).getTime();
        const bTime = new Date(b.completedAt || b.updatedAt).getTime();
        cmp = bTime - aTime;
      } else {
        const aTime = a.dueAt ? new Date(a.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        const bTime = b.dueAt ? new Date(b.dueAt).getTime() : Number.MAX_SAFE_INTEGER;
        cmp = aTime - bTime;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [
    tasks,
    dispatchView,
    matchesSharedTaskFilters,
    sortBy,
    sortDir,
    pinnedTaskIds,
  ]);

  const detailTask = useMemo(
    () => tasks.find((t) => t.id === detailTaskId && !t.deletedAt) || null,
    [tasks, detailTaskId]
  );

  useEffect(() => {
    if (detailTask) setInspectorMounted(true);
  }, [detailTask]);

  const detailStaff = useMemo(
    () => staffList.find((m) => m.id === detailStaffId) || null,
    [staffList, detailStaffId]
  );

  useEffect(() => {
    if (detailStaff) setStaffDrawerMounted(true);
  }, [detailStaff]);

  const handleResetModalFilters = useCallback(() => {
    setQuickScope('all');
    setPriorityFilter('All');
    setAssigneeFilter('All');
    setKindFilter('All');
    setAlertsOnly(false);
    setSelectedSavedFilterId('');
  }, []);

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setStatusFilter('All');
    handleResetModalFilters();
  }, [handleResetModalFilters]);

  const hasActiveAdvancedFilters = Boolean(
    quickScope !== 'all' ||
      priorityFilter !== 'All' ||
      assigneeFilter !== 'All' ||
      kindFilter !== 'All' ||
      alertsOnly ||
      selectedSavedFilterId
  );

  const activeFiltersCount =
    (quickScope !== 'all' ? 1 : 0) +
    (priorityFilter !== 'All' ? 1 : 0) +
    (assigneeFilter !== 'All' ? 1 : 0) +
    (kindFilter !== 'All' ? 1 : 0) +
    (alertsOnly ? 1 : 0) +
    (selectedSavedFilterId ? 1 : 0);

  const activeChips: ActiveFilterChip[] = useMemo(() => {
    const chips: ActiveFilterChip[] = [];
    if (quickScope !== 'all') {
      chips.push({
        key: 'scope',
        label:
          quickScope === 'my_day'
            ? L('My Day', 'Ma journée', 'يومي')
            : L('Routines', 'Routines', 'الروتين'),
        onRemove: () => setQuickScope('all'),
      });
    }
    if (alertsOnly) {
      chips.push({
        key: 'alerts',
        label: L('Overdue / Blocked', 'Retards & Bloquées', 'متأخرة أو متوقفة'),
        onRemove: () => setAlertsOnly(false),
      });
    }
    if (priorityFilter !== 'All') {
      chips.push({
        key: 'priority',
        label: `${L('Priority', 'Priorité', 'الأولوية')}: ${priorityLabel(priorityFilter as TaskPriority)}`,
        onRemove: () => setPriorityFilter('All'),
      });
    }
    if (kindFilter !== 'All') {
      chips.push({
        key: 'kind',
        label:
          kindFilter === 'routine_checklist'
            ? L('Routines', 'Routines', 'الروتين')
            : L('Follow-ups', 'Relances', 'متابعات'),
        onRemove: () => setKindFilter('All'),
      });
    }
    if (assigneeFilter !== 'All') {
      const name =
        assigneeFilter === 'unassigned'
          ? L('Team Pool', 'Pool libre', 'غير مسند')
          : staffList.find((s) => s.id === assigneeFilter)?.fullName || assigneeFilter;
      chips.push({
        key: 'assignee',
        label: `${L('Staff', 'Membre', 'الموظف')}: ${name}`,
        onRemove: () => setAssigneeFilter('All'),
      });
    }
    if (selectedSavedFilterId) {
      const sv = savedFilters.find((f) => f.id === selectedSavedFilterId);
      if (sv) {
        chips.push({
          key: 'saved',
          label: sv.name,
          onRemove: () => setSelectedSavedFilterId(''),
        });
      }
    }
    return chips;
  }, [
    quickScope,
    alertsOnly,
    priorityFilter,
    kindFilter,
    assigneeFilter,
    selectedSavedFilterId,
    savedFilters,
    staffList,
    L,
    priorityLabel,
  ]);

  // Task CRUD Handlers
  const handleStatusTransition = useCallback(
    (task: AtriumTask, nextStatus: TaskStatus) => {
      if (isReadOnly) return;
      extendActingStaffActivity();
      if (nextStatus === 'blocked') {
        setBlockTargetTaskId(task.id);
        setBlockReasonInput('');
        return;
      }
      const res = tasksService.updateTaskStatus({
        taskId: task.id,
        status: nextStatus,
        actorStaffId,
      });
      if (res.ok) {
        reloadWorkspace();
        showToast({
          type: 'success',
          title: L('Task updated', 'Tâche mise à jour', 'تم تحديث المهمة'),
          message: res.spawnedNextTask
            ? L(
                'Done · Next routine occurrence scheduled.',
                'Terminée · Prochaine récurrence planifiée.',
                'منجزة · تم جدولة الموعد القادم.'
              )
            : statusLabel(nextStatus),
        });
      }
    },
    [isReadOnly, extendActingStaffActivity, actorStaffId, reloadWorkspace, L, statusLabel]
  );

  const handleConfirmBlockedReason = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !blockTargetTaskId || !blockReasonInput.trim()) return;
    const res = tasksService.updateTaskStatus({
      taskId: blockTargetTaskId,
      status: 'blocked',
      blockedReason: blockReasonInput.trim(),
      actorStaffId,
    });
    if (res.ok) {
      setBlockTargetTaskId(null);
      setBlockReasonInput('');
      reloadWorkspace();
      showToast({
        type: 'warning',
        title: L('Task marked blocked', 'Tâche bloquée', 'تم تعليق المهمة'),
        message: blockReasonInput.trim(),
      });
    }
  };

  const handleDeleteTask = useCallback(
    (task: AtriumTask) => {
      if (isReadOnly) return;
      const res = tasksService.deleteTask({ taskId: task.id, actorStaffId });
      if (res.ok) {
        setDetailTaskId((prev) => (prev === task.id ? null : prev));
        setSelectedTaskIds((prev) => {
          const next = new Set(prev);
          next.delete(task.id);
          return next;
        });
        reloadWorkspace();
        showToast({
          type: 'info',
          title: L('Task deleted', 'Tâche supprimée', 'تم حذف المهمة'),
          message: task.title,
          hasUndo: true,
          undoLabel: L('Undo', 'Annuler', 'تراجع'),
          onUndo: () => {
            tasksService.restoreDeletedTask(task.id);
            reloadWorkspace();
          },
        });
      }
    },
    [isReadOnly, actorStaffId, reloadWorkspace, L]
  );

  const handleToggleChecklist = useCallback(
    (task: AtriumTask, itemId: string) => {
      if (isReadOnly) return;
      extendActingStaffActivity();
      tasksService.toggleChecklistItem({ taskId: task.id, itemId, actorStaffId });
      reloadWorkspace();
    },
    [isReadOnly, extendActingStaffActivity, actorStaffId, reloadWorkspace]
  );

  const handleClaimTask = useCallback(
    (task: AtriumTask) => {
      if (isReadOnly) return;
      extendActingStaffActivity();
      const res = tasksService.claimTeamTask({ taskId: task.id, staffId: actorStaffId });
      if (res.ok) {
        reloadWorkspace();
        showToast({
          type: 'success',
          title: L('Task claimed', 'Tâche prise en charge', 'تم استلام المهمة'),
          message: task.title,
        });
      } else {
        showToast({
          type: 'error',
          title: L('Claim unavailable', 'Prise impossible', 'تعذر الاستلام'),
          message: res.error || '',
        });
      }
    },
    [isReadOnly, extendActingStaffActivity, actorStaffId, reloadWorkspace, L]
  );

  const handleToggleAssignee = useCallback(
    (task: AtriumTask, staffId: string) => {
      if (isReadOnly) return;
      const currentIds = task.assignees.map((a) => a.staffId);
      const nextIds = currentIds.includes(staffId)
        ? currentIds.filter((id) => id !== staffId)
        : [...currentIds, staffId];
      tasksService.updateTaskAssignees({
        taskId: task.id,
        assignedStaffIds: nextIds,
        shiftAssignmentMode: nextIds.length === 0 ? 'team_pool' : 'direct',
        actorStaffId,
      });
      reloadWorkspace();
    },
    [isReadOnly, actorStaffId, reloadWorkspace]
  );

  const handleQuickCreateTask = useCallback(
    (payload: QuickCreatePayload) => {
      if (isReadOnly) return;
      extendActingStaffActivity();
      const dueAt = payload.dueToday ? `${toAlgiersDateString(new Date())}T18:00:00` : null;
      const res = tasksService.createTask({
        accountId: currentBusiness.accountId,
        businessId: currentBusiness.id,
        branchId: currentBranchId,
        category,
        title: payload.title,
        kind: quickScope === 'routines' ? 'routine_checklist' : 'follow_up',
        priority: payload.priority,
        dueAt,
        assignedStaffIds: payload.assignToStaffId ? [payload.assignToStaffId] : [],
        shiftAssignmentMode: payload.assignToStaffId ? 'direct' : 'team_pool',
        createdByStaffId: actorStaffId,
        actingStaffId: actorStaffId,
      });
      if (res.ok) {
        reloadWorkspace();
        showToast({
          type: 'success',
          title: payload.assignToStaffId
            ? L('Task added', 'Tâche ajoutée', 'تمت إضافة المهمة')
            : L('Prepared in Unassigned', 'Ajoutée en non assignée', 'أُضيفت إلى غير المعيّنة'),
          message: payload.title,
        });
      }
    },
    [
      isReadOnly,
      extendActingStaffActivity,
      currentBusiness.accountId,
      currentBusiness.id,
      currentBranchId,
      category,
      quickScope,
      actorStaffId,
      reloadWorkspace,
      L,
    ]
  );

  const handleAssignTasks = useCallback(
    (taskIds: string[], targetStaffId: string | 'unassigned', mode: 'replace' | 'add') => {
      if (isReadOnly || taskIds.length === 0) return;
      extendActingStaffActivity();

      const snapshots: Array<{
        taskId: string;
        prevStaffIds: string[];
        prevMode: 'direct' | 'team_pool';
      }> = [];
      let changedCount = 0;

      for (const taskId of taskIds) {
        const task = tasks.find((t) => t.id === taskId && !t.deletedAt);
        if (!task) continue;
        const prevStaffIds = task.assignees.map((a) => a.staffId);
        const prevMode: 'direct' | 'team_pool' =
          prevStaffIds.length === 0 ? 'team_pool' : 'direct';

        let nextIds: string[];
        let nextMode: 'direct' | 'team_pool';
        if (targetStaffId === 'unassigned') {
          nextIds = [];
          nextMode = 'team_pool';
        } else if (mode === 'add') {
          nextIds = prevStaffIds.includes(targetStaffId)
            ? prevStaffIds
            : [...prevStaffIds, targetStaffId];
          nextMode = 'direct';
        } else {
          nextIds = [targetStaffId];
          nextMode = 'direct';
        }

        const isSame =
          prevStaffIds.length === nextIds.length &&
          prevStaffIds.every((id) => nextIds.includes(id));
        if (isSame) continue;

        snapshots.push({ taskId, prevStaffIds, prevMode });
        tasksService.updateTaskAssignees({
          taskId,
          assignedStaffIds: nextIds,
          shiftAssignmentMode: nextMode,
          actorStaffId,
        });
        changedCount += 1;
      }

      if (changedCount === 0) return;
      setSelectedTaskIds((prev) => {
        const next = new Set(prev);
        for (const id of taskIds) next.delete(id);
        return next;
      });
      reloadWorkspace();

      const targetName =
        targetStaffId === 'unassigned'
          ? L('Unassigned', 'Non assigné', 'غير معيّن')
          : staffList.find((s) => s.id === targetStaffId)?.fullName || L('teammate', 'membre', 'عضو');

      const firstChangedTask = tasks.find((t) => t.id === snapshots[0]?.taskId);
      showToast({
        type: 'success',
        title:
          targetStaffId === 'unassigned'
            ? L(
                changedCount === 1 ? 'Moved to Unassigned' : `${changedCount} tasks unassigned`,
                changedCount === 1 ? 'Déplacé vers Non assigné' : `${changedCount} tâches non assignées`,
                changedCount === 1 ? 'نُقلت إلى غير معيّن' : `تم إلغاء تعيين ${changedCount} مهام`
              )
            : mode === 'add'
            ? L(
                changedCount === 1 ? `Added ${targetName}` : `Added ${targetName} to ${changedCount} tasks`,
                changedCount === 1 ? `${targetName} ajouté` : `${targetName} ajouté à ${changedCount} tâches`,
                `تمت إضافة ${targetName}`
              )
            : L(
                changedCount === 1 ? `Assigned to ${targetName}` : `Assigned ${changedCount} tasks to ${targetName}`,
                changedCount === 1 ? `Assigné à ${targetName}` : `${changedCount} tâches assignées à ${targetName}`,
                changedCount === 1 ? `تم التعيين إلى ${targetName}` : `تم تعيين ${changedCount} مهام إلى ${targetName}`
              ),
        message:
          changedCount === 1 && firstChangedTask
            ? firstChangedTask.title
            : L('Click Undo to revert changes.', 'Cliquez sur Annuler pour rétablir.', 'اضغط تراجع للاسترجاع.'),
        hasUndo: true,
        undoLabel: L('Undo', 'Annuler', 'تراجع'),
        onUndo: () => {
          for (const snap of snapshots) {
            tasksService.updateTaskAssignees({
              taskId: snap.taskId,
              assignedStaffIds: snap.prevStaffIds,
              shiftAssignmentMode: snap.prevMode,
              actorStaffId,
            });
          }
          reloadWorkspace();
        },
      });
    },
    [isReadOnly, extendActingStaffActivity, tasks, actorStaffId, reloadWorkspace, staffList, L]
  );

  const handleAddComment = useCallback(
    async (task: AtriumTask, body: string, mentionStaffId?: string) => {
      if (isReadOnly) return;
      extendActingStaffActivity();
      const mentions = mentionStaffId ? [mentionStaffId] : [];
      const { comment } = tasksService.addComment({
        taskId: task.id,
        authorStaffId: actorStaffId,
        body,
        mentionsStaffIds: mentions,
      });
      if (comment && mentions.length > 0) {
        const mentioned = staffList.find((s) => s.id === mentions[0]);
        await notificationsService.dispatchUnifiedNotification({
          notificationId: `notif_cmt_${comment.id}`,
          accountId: currentBusiness.accountId,
          businessId: currentBusiness.id,
          category,
          staffId: mentions[0],
          kind: 'task_comment_mention',
          title: L('You were mentioned in a task', 'Vous êtes mentionné dans une tâche', 'تم ذكرك في مهمة'),
          body: `${task.title}: ${comment.body}`,
          recipientEmail: mentioned?.email,
          language,
          linkUrl: '/tasks',
          emitInApp: (msg) => {
            addNotification({
              id: msg.serverId,
              serverId: msg.serverId,
              kind: 'task_comment_mention',
              entityLabel: task.title,
              title: msg.title,
              message: msg.body,
              type: 'info',
              category: 'activity',
              targetScreen: 'tasks',
              navTarget: {
                targetScreen: 'tasks',
                entityId: task.id,
                entityLabel: task.title,
                labelKey: 'notif_open_tasks',
              },
            });
          },
        });
      }
      reloadWorkspace();
    },
    [
      isReadOnly,
      extendActingStaffActivity,
      actorStaffId,
      staffList,
      currentBusiness.accountId,
      currentBusiness.id,
      category,
      language,
      L,
      reloadWorkspace,
    ]
  );

  // Bulk Actions
  const handleBulkAction = useCallback(
    (action: 'mark_done' | 'set_high_priority' | 'cancel' | 'delete') => {
      if (isReadOnly) return;
      const ids = Array.from(selectedTaskIds);
      if (ids.length === 0) return;
      const count = tasksService.bulkUpdateTasks({
        taskIds: ids,
        action,
        actorStaffId,
      });
      setSelectedTaskIds(new Set());
      reloadWorkspace();
      showToast({
        type: 'success',
        title: L('Bulk update complete', 'Action groupée effectuée', 'تم التحديث الجماعي'),
        message: `${count} ${L('tasks updated', 'tâches traitées', 'مهام')}`,
      });
    },
    [isReadOnly, selectedTaskIds, actorStaffId, reloadWorkspace, L]
  );

  const handleConfirmBulkReassign = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    const ids = Array.from(selectedTaskIds);
    if (ids.length === 0 || bulkReassignStaffIds.length === 0) return;
    const count = tasksService.bulkUpdateTasks({
      taskIds: ids,
      action: 'reassign',
      targetStaffIds: bulkReassignStaffIds,
      actorStaffId,
    });
    setIsBulkReassignOpen(false);
    setBulkReassignStaffIds([]);
    setSelectedTaskIds(new Set());
    reloadWorkspace();
    showToast({
      type: 'success',
      title: L('Team reassigned', 'Équipe réaffectée', 'تمت إعادة الإسناد'),
      message: `${count} ${L('tasks updated', 'tâches réaffectées', 'مهام')}`,
    });
  };

  const handleExportTasksCsv = useCallback(() => {
    const headers = ['ID', 'Title', 'Kind', 'Status', 'Priority', 'DueAt', 'Assignees', 'Linked'];
    const rows = filteredTasks.map((t) => [
      t.id,
      t.title,
      t.kind,
      t.status,
      t.priority,
      t.dueAt || '',
      t.assignees
        .map((a) => staffList.find((s) => s.id === a.staffId)?.fullName || a.staffId)
        .join(' | '),
      t.linkLabel || t.linkType || '',
    ]);
    downloadCsvSafe(`tasks_${dispatchView}_${toAlgiersDateString()}.csv`, headers, rows);
    showToast({
      type: 'success',
      title: L('CSV Exported', 'Export CSV prêt', 'تم تصدير CSV'),
      message: `${rows.length} ${L('tasks exported', 'tâches exportées', 'مهام')}`,
    });
  }, [filteredTasks, staffList, dispatchView, L]);

  const handleSaveCurrentFilter = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !newFilterName.trim()) return;
    const created = tasksService.saveFilter({
      businessId: currentBusiness.id,
      staffId: actorStaffId,
      name: newFilterName.trim(),
      filterSpec: {
        status:
          statusFilter !== 'All' && statusFilter !== 'ActiveOpen'
            ? [statusFilter as TaskStatus]
            : undefined,
        priority: priorityFilter !== 'All' ? [priorityFilter as TaskPriority] : undefined,
        onlyMyDay: quickScope === 'my_day',
        onlyOverdue: alertsOnly,
      },
      isShared: true,
    });
    setSelectedSavedFilterId(created.id);
    setNewFilterName('');
    setIsSaveFilterOpen(false);
    reloadWorkspace();
    showToast({
      type: 'success',
      title: L('View Saved', 'Vue enregistrée', 'تم حفظ الفلتر'),
      message: created.name,
    });
  };

  // Kinetic Collection Stage Configuration for Tasks
  const taskColumns = useMemo(
    () => [
      { key: 'title', label: L('Task', 'Tâche', 'المهمة'), sortable: true },
      { key: 'status', label: L('Status', 'Statut', 'الحالة'), sortable: true },
      { key: 'dueAt', label: L('Due / Steps', 'Échéance', 'الاستحقاق'), sortable: true },
    ],
    [L]
  );

  const getTaskRowData = useCallback(
    (task: AtriumTask): KineticRowData => {
      const doneSteps = task.checklist.filter((c) => c.done).length;
      const totalSteps = task.checklist.length;
      const isOverdue = Boolean(
        task.dueAt &&
          task.status !== 'done' &&
          task.status !== 'cancelled' &&
          new Date(task.dueAt).getTime() < Date.now()
      );
      const assigneeNames = task.assignees.map(
        (a) => staffList.find((s) => s.id === a.staffId)?.fullName || a.staffId
      );
      const assigneeSummary =
        assigneeNames.length === 0
          ? L('Team Pool', 'Pool équipe', 'متاح للفريق')
          : assigneeNames.length === 1
          ? assigneeNames[0]
          : `${assigneeNames[0]} +${assigneeNames.length - 1}`;

      const statusVariant =
        task.status === 'done'
          ? 'active'
          : task.status === 'blocked' || task.status === 'cancelled' || isOverdue
          ? 'blocked'
          : task.status === 'in_progress' || task.status === 'in_review'
          ? 'info'
          : 'warning';

      const dueStr = task.dueAt
        ? toAlgiersDateString(new Date(task.dueAt))
        : L('No deadline', 'Sans date', 'بدون تاريخ');

      return {
        id: task.id,
        title: task.title,
        subline:
          task.blockedReason ||
          task.description ||
          (task.kind === 'routine_checklist'
            ? L('Daily Routine', 'Routine quotidienne', 'روتين يومي')
            : L('Operational Task', 'Tâche opérationnelle', 'مهمة تشغيلية')),
        avatarText: extractInitials(assigneeNames[0] || task.title),
        avatarColor: computeInitialsColor(assigneeNames[0] || task.title),
        vipBadge: task.priority === 'urgent' ? 'URGENT' : undefined,
        categoryLabel: assigneeSummary,
        statusLabel: isOverdue ? `${statusLabel(task.status)} · ${L('Overdue', 'Retard', 'متأخرة')}` : statusLabel(task.status),
        statusVariant,
        metricPrimary: dueStr,
        metricSecondary:
          totalSteps > 0 ? `${doneSteps}/${totalSteps} ${L('steps', 'étapes', 'خطوات')}` : undefined,
        branchName: priorityLabel(task.priority),
        branchCode: task.linkLabel || undefined,
        isPinned: pinnedTaskIds.has(task.id),
        notes: task.description,
        detailCol1: {
          heading: L('Assignees', 'Équipe assignée', 'المكلفون'),
          primaryText: assigneeNames.length > 0 ? assigneeNames.join(', ') : L('Open Pool', 'Pool libre', 'متاح للجميع'),
          secondaryText: `${task.assignees.length} ${L('assigned', 'assignés', 'مكلف')}`,
        },
        detailCol2: {
          heading: L('Checklist', 'Sous-tâches', 'الخطوات'),
          primaryText:
            totalSteps > 0
              ? `${doneSteps}/${totalSteps} (${Math.round((doneSteps / totalSteps) * 100)}%)`
              : L('None', 'Aucune', 'لا يوجد'),
        },
        detailCol3: {
          heading: L('Linked Record', 'Dossier lié', 'السجل المرتبط'),
          primaryText: task.linkLabel || task.linkType || L('General', 'Général', 'عام'),
        },
      };
    },
    [staffList, statusLabel, priorityLabel, pinnedTaskIds, L]
  );

  const getTaskFanActions = useCallback(
    (task: AtriumTask): KineticRowFanAction[] =>
      isReadOnly
        ? []
        : [
            {
              id: 'edit',
              label: L('Edit', 'Modifier', 'تعديل'),
              icon: <Pencil size={20} strokeWidth={1.8} aria-hidden="true" />,
              onClick: (e) => {
                panelOpenerRef.current = e.currentTarget;
                openQuickTaskModal({ editTaskId: task.id });
              },
            },
            {
              id: 'done',
              label:
                task.status === 'done'
                  ? L('Reopen', 'Réouvrir', 'إعادة فتح')
                  : L('Complete', 'Terminer', 'إنجاز'),
              icon: <CheckCircle2 size={16} strokeWidth={2.2} data-icon-role="status-check" aria-hidden="true" />,
              onClick: () => handleStatusTransition(task, task.status === 'done' ? 'todo' : 'done'),
            },
            {
              id: 'delete',
              label: L('Delete', 'Supprimer', 'حذف'),
              icon: <Trash2 size={20} strokeWidth={1.8} aria-hidden="true" />,
              isDanger: true,
              onClick: () => handleDeleteTask(task),
            },
          ],
    [isReadOnly, L, openQuickTaskModal, handleStatusTransition, handleDeleteTask]
  );

  const getTaskDetailActions = useCallback(
    (task: AtriumTask): KineticDetailAction[] => {
      const actions: KineticDetailAction[] = [
        {
          id: 'open',
          label: L('Open Inspector', 'Ouvrir tiroir', 'فتح التفاصيل'),
          onClick: () => setDetailTaskId(task.id),
        },
      ];
      if (!isReadOnly) {
        actions.push({
          id: 'edit',
          label: L('Edit Task', 'Modifier', 'تعديل'),
          onClick: () => openQuickTaskModal({ editTaskId: task.id }),
        });
        if (task.assignees.length === 0) {
          actions.push({
            id: 'claim',
            label: L('Claim', 'Prendre', 'استلام'),
            onClick: () => handleClaimTask(task),
          });
        } else if (task.status !== 'blocked') {
          actions.push({
            id: 'block',
            label: L('Block', 'Bloquer', 'تعليق'),
            onClick: () => handleStatusTransition(task, 'blocked'),
          });
        }
      }
      return actions;
    },
    [isReadOnly, L, openQuickTaskModal, handleClaimTask, handleStatusTransition]
  );

  const renderTaskCustomDetail = useCallback(
    (task: AtriumTask) => {
      if (task.checklist.length === 0) return null;
      return (
        <div
          data-sq="card"
          data-sq-border="solid"
          className="p-3 bg-[var(--chip)] flex flex-col gap-2"
        >
          <div className="flex items-center justify-between">
            <span className="t-cap font-semibold text-[var(--muted)] flex items-center gap-1.5">
              <ListChecks size={20} strokeWidth={1.8} aria-hidden="true" />
              {L('Checklist Steps', 'Étapes de contrôle', 'خطوات الروتين')}
            </span>
            <span className="t-cap font-semibold tabular-nums text-[var(--brand-text)]">
              {task.checklist.filter((c) => c.done).length}/{task.checklist.length}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {task.checklist.map((step) => (
              <button
                key={step.id}
                type="button"
                disabled={isReadOnly}
                onClick={() => handleToggleChecklist(task, step.id)}
                className="px-2.5 py-1.5 rounded-lg bg-[var(--card)] flex items-center gap-2 text-left rtl:text-right cursor-pointer hover:opacity-90 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span
                  className={`w-4 h-4 rounded grid place-items-center shrink-0 border ${
                    step.done
                      ? 'bg-[var(--ok-bg)] border-[var(--ok-fg)]/40 text-[var(--ok-fg)]'
                      : 'border-[var(--atr-divider)] text-transparent'
                  }`}
                >
                  <Check size={16} strokeWidth={2} aria-hidden="true" />
                </span>
                <span
                  className={`t-cap truncate ${
                    step.done ? 'line-through text-[var(--muted)]' : 'text-[var(--ink)]'
                  }`}
                >
                  {step.label}
                </span>
              </button>
            ))}
          </div>
        </div>
      );
    },
    [isReadOnly, L, handleToggleChecklist]
  );

  // Automation stage row mapper
  // Selection handlers
  const handleSelectTaskRow = useCallback(
    (id: string, e: React.MouseEvent) => {
      const idx = filteredTasks.findIndex((t) => t.id === id);
      if (e.shiftKey && lastSelectedIndexRef.current !== null && idx >= 0) {
        const start = Math.min(lastSelectedIndexRef.current, idx);
        const end = Math.max(lastSelectedIndexRef.current, idx);
        setSelectedTaskIds((prev) => {
          const next = new Set(prev);
          for (let i = start; i <= end; i += 1) {
            next.add(filteredTasks[i].id);
          }
          return next;
        });
        return;
      }
      lastSelectedIndexRef.current = idx;
      setSelectedTaskIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    [filteredTasks]
  );

  const handleToggleSelectAllTasks = useCallback(() => {
    setSelectedTaskIds((prev) => {
      if (prev.size === filteredTasks.length && filteredTasks.length > 0) {
        return new Set();
      }
      return new Set(filteredTasks.map((t) => t.id));
    });
  }, [filteredTasks]);

  const handleToggleExpandTask = useCallback((id: string) => {
    setExpandedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleOpenTaskDetails = useCallback((id: string, originEl?: HTMLElement | null) => {
    if (originEl) panelOpenerRef.current = originEl;
    setDetailTaskId(id);
  }, []);

  const handleToggleSort = useCallback((colKey: string) => {
    setSortBy((prev) => {
      if (prev === colKey) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
        return prev;
      }
      setSortDir('asc');
      return colKey;
    });
  }, []);

  // Quick status segmented options
  const taskStatusOptions = useMemo(() => {
    if (quickScope === 'routines') {
      return [
        { value: 'All', label: L('All', 'Toutes', 'الكل') },
        { value: 'todo', label: L('To Do', 'À faire', 'للإنجاز') },
        { value: 'in_progress', label: L('Active', 'En cours', 'قيد التنفيذ') },
        { value: 'done', label: L('Done', 'Terminées', 'منجزة') },
      ];
    }
    return [
      { value: 'All', label: L('All', 'Toutes', 'الكل') },
      { value: 'todo', label: L('To Do', 'À faire', 'للإنجاز') },
      { value: 'in_progress', label: L('In Progress', 'En cours', 'قيد التنفيذ') },
      { value: 'blocked', label: L('Blocked', 'Bloquées', 'متوقفة') },
      { value: 'done', label: L('Done', 'Terminées', 'منجزة') },
    ];
  }, [quickScope, L]);

  // Filter Modal Sections
  const filterSections: KineticFilterSection[] = useMemo(
    () => [
      {
        id: 'scope',
        label: L('View Scope', 'Périmètre', 'النطاق'),
        value: quickScope,
        resetValue: 'all',
        onChange: (v) => setQuickScope((v || 'all') as TasksQuickScope),
        kind: 'segmented',
        options: [
          { value: 'all', label: L('All', 'Toutes', 'الكل') },
          { value: 'my_day', label: L('My Day', 'Ma journée', 'يومي') },
          { value: 'routines', label: L('Routines', 'Routines', 'الروتين') },
        ],
      },
      {
        id: 'priority',
        label: L('Priority', 'Priorité', 'الأولوية'),
        value: priorityFilter,
        onChange: setPriorityFilter,
        kind: 'segmented',
        options: [
          { value: 'urgent', label: L('Urgent', 'Urgente', 'عاجلة') },
          { value: 'high', label: L('High', 'Haute', 'عالية') },
          { value: 'normal', label: L('Normal', 'Normale', 'عادية') },
          { value: 'low', label: L('Low', 'Basse', 'منخفضة') },
        ],
      },
      {
        id: 'kind',
        label: L('Task Type', 'Type de tâche', 'نوع المهمة'),
        value: kindFilter,
        onChange: setKindFilter,
        kind: 'segmented',
        options: [
          { value: 'follow_up', label: L('Follow-up', 'Relance', 'متابعة') },
          { value: 'routine_checklist', label: L('Routine', 'Routine', 'روتين') },
        ],
      },
      {
        id: 'assignee',
        label: L('Assigned Staff', 'Membre assigné', 'الموظف المكلف'),
        value: assigneeFilter,
        onChange: setAssigneeFilter,
        kind: 'tiles',
        columns: 2,
        options: [
          { value: 'unassigned', label: L('Team Pool (Open)', 'Pool équipe libre', 'متاح للفريق') },
          ...activeStaff.map((s) => ({
            value: s.id,
            label: s.fullName,
            sublabel: s.role,
          })),
        ],
      },
      ...(savedFilters.length > 0
        ? [
            {
              id: 'saved',
              label: L('Saved Views', 'Vues enregistrées', 'الفلاتر المحفوظة'),
              value: selectedSavedFilterId,
              resetValue: '',
              onChange: setSelectedSavedFilterId,
              kind: 'tiles' as const,
              columns: 2 as const,
              options: savedFilters.map((f) => ({
                value: f.id,
                label: f.name,
              })),
            },
          ]
        : []),
    ],
    [quickScope, priorityFilter, kindFilter, assigneeFilter, activeStaff, savedFilters, selectedSavedFilterId, L]
  );

  // Empty State builder (100% Membership pattern)
  const taskEmptyState = useMemo(() => {
    if (dispatchView === 'unassigned' && filteredTasks.length === 0 && !isErrorState && !searchQuery.trim() && !hasActiveAdvancedFilters) {
      return (
        <KineticEmptyStateMotion motionKey="tasks_unassigned_empty">
          <EmptyState
            variant="compact"
            icon={<Inbox size={20} strokeWidth={1.8} aria-hidden="true" />}
            title={L('No unassigned tasks', 'Aucune tâche non assignée', 'لا توجد مهام غير معيّنة')}
            description={L(
              'Use the quick-add bar above to prepare tasks, then drag them onto any teammate.',
              'Ajoutez une tâche ci-dessus puis glissez-la sur la carte d’un membre.',
              'أضف مهمة أعلاه ثم اسحبها إلى بطاقة أي عضو في الفريق.'
            )}
          />
        </KineticEmptyStateMotion>
      );
    }

    if (dispatchView === 'done' && filteredTasks.length === 0 && !isErrorState && !searchQuery.trim() && !hasActiveAdvancedFilters) {
      return (
        <KineticEmptyStateMotion motionKey="tasks_done_empty">
          <EmptyState
            variant="compact"
            icon={<CheckCircle2 size={20} strokeWidth={1.8} aria-hidden="true" />}
            title={L('No completed tasks yet', 'Aucune tâche terminée', 'لا توجد مهام منجزة بعد')}
            description={L(
              'Completed tasks will appear here for quick review or reopening.',
              'Les tâches terminées apparaîtront ici pour suivi ou réouverture.',
              'ستظهر المهام المنجزة هنا للمراجعة أو إعادة الفتح.'
            )}
          />
        </KineticEmptyStateMotion>
      );
    }

    if (isErrorState) {
      return (
        <KineticEmptyStateMotion motionKey="tasks_err">
          <EmptyState
            variant="island"
            tone="error"
            ghostRows={3}
            ghostTracks={4}
            icon={<ShieldAlert size={20} strokeWidth={1.8} aria-hidden="true" />}
            title={L('Sync connection interrupted', 'Connexion de synchronisation interrompue', 'تعذر الاتصال بالمزامنة')}
            description={L(
              'Unable to sync cloud tasks right now. Your local tasks remain safe.',
              'Impossible de synchroniser vos tâches maintenant. Vos données locales restent intactes.',
              'تعذر مزامنة المهام حالياً. بياناتك المحلية محفوظة.'
            )}
            primaryAction={{
              label: L('Retry Sync', 'Réessayer', 'إعادة المحاولة'),
              onClick: () => {
                retry();
                void retryCloudSync();
              },
            }}
          />
        </KineticEmptyStateMotion>
      );
    }

    if (filteredTasks.length > 0) return undefined;

    const isFiltered = Boolean(
      searchQuery.trim() ||
        statusFilter !== 'All' ||
        assigneeFilter !== 'All' ||
        hasActiveAdvancedFilters
    );

    if (isFiltered) {
      return (
        <KineticEmptyStateMotion motionKey={`tasks_filtered_${dispatchView}_${quickScope}_${searchQuery}`}>
          <EmptyState
            variant="island"
            ghostRows={4}
            ghostTracks={6}
            icon={<Search size={20} strokeWidth={1.8} aria-hidden="true" />}
            title={L('No matching tasks found', 'Aucune tâche ne correspond', 'لا توجد مهام مطابقة')}
            description={L(
              'Try clearing your search terms or resetting active filters.',
              'Modifiez votre recherche ou réinitialisez les filtres actifs pour tout afficher.',
              'جرّب تعديل البحث أو إعادة ضبط الفلاتر لعرض جميع المهام.'
            )}
            primaryAction={{
              label: L('Reset Filters', 'Réinitialiser filtres', 'إعادة ضبط الفلاتر'),
              onClick: handleResetFilters,
            }}
            secondaryAction={{
              label: L('Create Task', 'Nouvelle tâche', 'مهمة جديدة'),
              icon: <Plus size={16} strokeWidth={2} aria-hidden="true" />,
              onClick: () => openQuickTaskModal(),
            }}
          />
        </KineticEmptyStateMotion>
      );
    }

    if (quickScope === 'routines') {
      return (
        <KineticEmptyStateMotion motionKey="tasks_routines_empty">
          <EmptyState
            variant="island"
            ghostRows={4}
            ghostTracks={6}
            icon={<ListChecks size={20} strokeWidth={1.8} aria-hidden="true" />}
            title={L('No daily routines active', 'Aucune routine quotidienne active', 'لا توجد قوائم روتين نشطة')}
            description={L(
              'Configure recurring daily or weekly checklist templates with steps, schedule, and assigned staff.',
              'Configurez vos modèles de routines quotidiennes avec étapes, horaires et membres assignés.',
              'قم بإعداد قوالب الروتين اليومي والخطوات والموظفين المكلفين.'
            )}
            primaryAction={{
              label: L('New Routine Task', 'Nouvelle routine', 'مهمة روتينية جديدة'),
              icon: <Plus size={16} strokeWidth={2} aria-hidden="true" />,
              onClick: () => {
                if (!isReadOnly) openQuickTaskModal();
              },
            }}
          />
        </KineticEmptyStateMotion>
      );
    }

    if (quickScope === 'my_day') {
      return (
        <KineticEmptyStateMotion motionKey="tasks_myday_empty">
          <EmptyState
            variant="island"
            tone="positive"
            ghostRows={3}
            ghostTracks={4}
            icon={<CheckCircle2 size={20} strokeWidth={1.8} aria-hidden="true" />}
            title={L('You are all caught up for today', 'Toutes vos tâches du jour sont traitées', 'تم إنجاز جميع مهام اليوم')}
            description={L(
              'Create a new follow-up task or switch to the Team Board to review upcoming work.',
              'Créez une nouvelle tâche ou consultez le Tableau d’équipe pour la suite.',
              'أنشئ مهمة جديدة أو انتقل إلى لوحة الفريق لمتابعة المهام القادمة.'
            )}
            primaryAction={{
              label: L('New Task', 'Nouvelle tâche', 'مهمة جديدة'),
              icon: <Plus size={16} strokeWidth={2} aria-hidden="true" />,
              onClick: () => openQuickTaskModal(),
            }}
            secondaryAction={{
              label: L('Show All Tasks', 'Voir toutes les tâches', 'عرض كل المهام'),
              onClick: () => setQuickScope('all'),
            }}
          />
        </KineticEmptyStateMotion>
      );
    }

    return (
      <KineticEmptyStateMotion motionKey="tasks_zero_empty">
        <EmptyState
          variant="island"
          ghostRows={4}
          ghostTracks={6}
          icon={<CheckSquare size={20} strokeWidth={1.8} aria-hidden="true" />}
          title={L('No tasks yet', 'Aucune tâche pour le moment', 'لا توجد مهام بعد')}
          description={L(
            'Assign tasks to one or multiple team members and track checklists from one place.',
            'Créez une première tâche et assignez-la à un ou plusieurs membres de votre équipe.',
            'أنشئ أول مهمة ووزعها على عضو واحد أو عدة أعضاء في فريقك.'
          )}
          primaryAction={{
            label: L('Create First Task', 'Créer une tâche', 'إنشاء أول مهمة'),
            icon: <Plus size={16} strokeWidth={2} aria-hidden="true" />,
            onClick: () => openQuickTaskModal(),
          }}
          secondaryAction={
            !isReadOnly
              ? {
                  label: L('Load Sample Tasks', 'Charger des exemples', 'تحميل مهام تجريبية'),
                  onClick: handleLoadSampleTasks,
                }
              : undefined
          }
        />
      </KineticEmptyStateMotion>
    );
  }, [
    isErrorState,
    filteredTasks.length,
    searchQuery,
    statusFilter,
    assigneeFilter,
    hasActiveAdvancedFilters,
    dispatchView,
    quickScope,
    isReadOnly,
    L,
    retry,
    retryCloudSync,
    handleResetFilters,
    handleLoadSampleTasks,
    openQuickTaskModal,
  ]);

  // Bulk Floating Bar Actions
  const bulkActions: KineticBulkAction[] = useMemo(
    () => [
      {
        id: 'done',
        label: L('Complete', 'Terminer', 'إنجاز'),
        icon: <CheckCircle2 size={20} strokeWidth={1.8} aria-hidden="true" />,
        tone: 'accent',
        onClick: () => handleBulkAction('mark_done'),
      },
      {
        id: 'priority',
        label: L('High Priority', 'Priorité haute', 'أولوية عالية'),
        icon: <ShieldAlert size={20} strokeWidth={1.8} aria-hidden="true" />,
        onClick: () => handleBulkAction('set_high_priority'),
      },
      {
        id: 'reassign',
        label: L('Reassign Staff', 'Réaffecter', 'إعادة إسناد'),
        icon: <Users size={20} strokeWidth={1.8} aria-hidden="true" />,
        onClick: () => {
          setBulkReassignStaffIds(activeStaff[0] ? [activeStaff[0].id] : []);
          setIsBulkReassignOpen(true);
        },
      },
    ],
    [L, handleBulkAction, activeStaff]
  );

  // Skeleton Screen during initial hydration
  if (
    showSkeleton &&
    !isTimedOut &&
    !isErrorState &&
    (tasks.length === 0 || networkMode === 'force_skeleton')
  ) {
    return (
      <SkeletonCollectionScreen
        kpiCount={3}
        columns={[
          { width: '2.5*', minWidth: '180px' },
          { width: '1.2*', minWidth: '100px' },
          { width: '1.2*', minWidth: '100px' },
        ]}
        viewMode={viewMode === 'calendar' ? 'grid' : viewMode}
        isOffline={isOffline}
        isTimedOut={isTimedOut}
        onRetry={retry}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6 sm:gap-8 animate-in fade-in duration-200 relative">
      {/* Header matching MembershipMembersView */}
      <ScreenHeaderBar
        icon={<CheckSquare size={20} strokeWidth={1.8} aria-hidden="true" />}
        title={L('Tasks', 'Tâches', 'المهام')}
        kpis={
          (
            <ScreenKpisDropdownFromBanner
              heading={L('Operations & Execution Health', 'Pilotage Opérationnel & Routines', 'مؤشرات الإنجاز والروتين')}
              language={language}
              primaryCard={{
                label: L('Active Open Tasks', 'Tâches ouvertes', 'المهام المفتوحة'),
                badgeText: `${metrics.counts.dueToday} ${L('due today', 'du jour', 'لليوم')}`,
                count: metrics.counts.open,
                isActive: statusFilter === 'ActiveOpen',
                onToggle: () => {
                  setAlertsOnly(false);
                  setStatusFilter((prev) => (prev === 'ActiveOpen' ? 'All' : 'ActiveOpen'));
                },
                title: L('Filter active open tasks', 'Filtrer les tâches ouvertes', 'تصفية المهام المفتوحة'),
              }}
              secondaryCard={{
                label: L('Overdue & Blocked Alerts', 'Alertes retards & blocages', 'التأخير والتوقف'),
                badgeText: L('require attention', 'nécessitent action', 'تتطلب متابعة'),
                count: metrics.counts.overdue + metrics.counts.blocked,
                tone: 'terracotta',
                isActive: alertsOnly,
                onToggle: () => setAlertsOnly((prev) => !prev),
                title: L('Filter overdue & blocked tasks', 'Filtrer retards et blocages', 'تصفية المتأخرة والمتوقفة'),
              }}
              darkCard={{
                label: L('Daily Routine Rate', 'Taux de routines quotidiennes', 'نسبة إنجاز الروتين'),
                badgeCount: metrics.routineRate.completedChecklistItems,
                badgePrefix: '',
                badgeSuffix: `/ ${metrics.routineRate.totalChecklistItems} ${L('steps', 'étapes', 'خطوات')}`,
                valueCount: metrics.routineRate.completionRatePct,
                valuePrefix: '',
                valueSuffix: '%',
                caption: `${routineTemplates.filter((rt) => rt.isActive).length} ${L(
                  'active routine templates configured',
                  'modèles de routines configurés',
                  'قوالب روتين نشطة'
                )}`,
              }}
            />
          )
        }
        primaryAction={{
          label: L('New Task', 'Nouvelle tâche', 'مهمة جديدة'),
          icon: <Plus size={16} strokeWidth={2} aria-hidden="true" />,
          onClick: () => {
            if (!isReadOnly) openQuickTaskModal();
          },
          disabled: isReadOnly,
          dataAction: 'add-task',
        }}
      />

      {/* Main Single-Screen Calm Dispatch Stage */}
        <div className="flex flex-col gap-6 sm:gap-8">
          <ScreenPod variant="plain">
          <ScreenCollectionToolbar
            ariaLabel={L('Tasks', 'Tâches', 'المهام')}
            liveRegionText={`${filteredTasks.length} ${L('tasks', 'tâches', 'مهمة')}`}
            language={language}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder={L('Search tasks or people...', 'Rechercher tâche ou membre...', 'بحث في المهام...')}
            statusOptions={[
              {
                value: 'active',
                'aria-label': L('Active', 'En cours', 'النشطة'),
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <span>{L('Active', 'En cours', 'النشطة')}</span>
                    <span className="text-[11.5px] opacity-60 tabular-nums">
                      {dispatchViewCounts.active}
                    </span>
                  </span>
                ),
              },
              {
                value: 'unassigned',
                'aria-label': L('Unassigned', 'Non assignées', 'غير معيّنة'),
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <span>{L('Unassigned', 'Non assignées', 'غير معيّنة')}</span>
                    <span className="text-[11.5px] opacity-60 tabular-nums">
                      {dispatchViewCounts.unassigned}
                    </span>
                  </span>
                ),
              },
              {
                value: 'done',
                'aria-label': L('Done', 'Terminées', 'المنجزة'),
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <span>{L('Done', 'Terminées', 'المنجزة')}</span>
                    <span className="text-[11.5px] opacity-60 tabular-nums">
                      {dispatchViewCounts.done}
                    </span>
                  </span>
                ),
              },
            ]}
            statusValue={dispatchView}
            onStatusChange={(val) => {
              const next = val as DispatchViewMode;
              setDispatchView(next);
              setSelectedTaskIds(new Set());
              if (next === 'unassigned' && assigneeFilter !== 'All') {
                setAssigneeFilter('All');
              }
            }}
            hasActiveAdvancedFilters={hasActiveAdvancedFilters}
            activeFiltersCount={activeFiltersCount}
            isFilterModalOpen={isFilterModalOpen}
            filterButtonRef={filterButtonRef}
            onToggleFilterModal={() => setIsFilterModalOpen((prev) => !prev)}
            viewMode="list"
            onViewModeChange={() => {}}
            showViewToggle={false}
            showCalendarToggle={false}
            onExport={handleExportTasksCsv}
            exportTooltip={L('Export tasks CSV', 'Exporter les tâches en CSV', 'تصدير CSV')}
            extraTrailingControls={
              (
                <button
                  type="button"
                  data-no-liquid="true"
                  data-sq="ctl"
                  data-sq-border="none"
                  disabled={isReadOnly}
                  onClick={() => {
                    if (!isReadOnly) setIsSaveFilterOpen(true);
                  }}
                  className="w-[var(--btn-h,40px)] h-[var(--btn-h,40px)] bg-[var(--chip)] hover:bg-[var(--hover)] text-[var(--brand-text)] inline-flex items-center justify-center cursor-pointer transition-colors shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                  title={L('Save current filter view', 'Enregistrer la vue actuelle', 'حفظ الفلتر الحالي')}
                  aria-label={L('Save current filter view', 'Enregistrer la vue actuelle', 'حفظ الفلتر الحالي')}
                >
                  <Bookmark size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              )
            }
            activeChips={activeChips}
            onResetAllFilters={handleResetFilters}
          />

          <TeamDispatchBoard
            tasks={isErrorState ? [] : filteredTasks}
            allTasks={isErrorState ? [] : tasks}
            staffList={staffList}
            assigneeFilter={assigneeFilter}
            onAssigneeFilterChange={setAssigneeFilter}
            dispatchView={dispatchView}
            selectedTaskIds={selectedTaskIds}
            onToggleSelectTask={(id) =>
              setSelectedTaskIds((prev) => {
                const next = new Set(prev);
                if (next.has(id)) next.delete(id);
                else next.add(id);
                return next;
              })
            }
            onAssignTasks={handleAssignTasks}
            onQuickCreateTask={handleQuickCreateTask}
            onToggleDone={(task) =>
              handleStatusTransition(task, task.status === 'done' ? 'todo' : 'done')
            }
            onOpenTask={(taskId, openerEl) => {
              setDetailStaffId(null);
              handleOpenTaskDetails(taskId, openerEl ?? undefined);
            }}
            onOpenStaff={(staffId, openerEl) => {
              if (openerEl) panelOpenerRef.current = openerEl;
              setDetailTaskId(null);
              setDetailStaffId(staffId);
            }}
            emptyState={taskEmptyState}
            isReadOnly={isReadOnly}
            language={language}
            openTaskId={detailTask ? detailTask.id : null}
            openStaffId={detailStaff ? detailStaff.id : null}
          />
        </ScreenPod>
        </div>

      {/* Filter Modal */}
      <KineticFilterModal
        isOpen={isFilterModalOpen}
        onClose={() => setIsFilterModalOpen(false)}
        triggerRef={filterButtonRef}
        language={language}
        displayCount={filteredTasks.length}
        entityPluralLabel={L('tasks', 'tâches', 'مهام')}
        hasActiveFilters={hasActiveAdvancedFilters}
        onResetFilters={handleResetModalFilters}
        sections={filterSections}
      />

      {/* Task Slide-In Drawer */}
      {(inspectorMounted || Boolean(detailTask)) && (
        <React.Suspense fallback={null}>
          <TaskSlideOverInspector
            isOpen={Boolean(detailTask)}
            task={detailTask}
            allTasks={filteredTasks}
            staffList={staffList}
            openerElement={panelOpenerRef.current}
            language={language}
            isReadOnly={isReadOnly}
            canJumpToLink={(task) => canJumpToTaskLink(category, permState, task.linkType).allowed}
            onClose={() => setDetailTaskId(null)}
            onSelectTask={(t) => setDetailTaskId(t.id)}
            onEditModal={(t) => {
              if (!isReadOnly) openQuickTaskModal({ editTaskId: t.id });
            }}
            onStatusChange={handleStatusTransition}
            onPriorityChange={(t, nextPriority) => {
              if (isReadOnly) return;
              tasksService.updateTask({
                taskId: t.id,
                priority: nextPriority,
                actorStaffId,
              });
              reloadWorkspace();
            }}
            onToggleAssignee={handleToggleAssignee}
            onClaimTask={handleClaimTask}
            onUpdateNotes={(t, notes) => {
              if (isReadOnly) return;
              tasksService.updateTask({
                taskId: t.id,
                description: notes,
                actorStaffId,
              });
              reloadWorkspace();
            }}
            onToggleChecklist={handleToggleChecklist}
            onAddChecklistItem={(t, label) => {
              if (isReadOnly) return;
              tasksService.addChecklistItem({ taskId: t.id, label, actorStaffId });
              reloadWorkspace();
            }}
            onRemoveChecklistItem={(t, itemId) => {
              if (isReadOnly) return;
              tasksService.removeChecklistItem({ taskId: t.id, itemId, actorStaffId });
              reloadWorkspace();
            }}
            onAddComment={handleAddComment}
            onJumpToLink={(t) => {
              const jump = canJumpToTaskLink(category, permState, t.linkType);
              if (jump.allowed && jump.targetScreen) {
                setScreenAction(jump.targetScreen as any);
              }
            }}
            routineTemplate={
              detailTask?.recurrenceId
                ? routineTemplates.find((rt) => rt.id === detailTask.recurrenceId) || null
                : null
            }
            onToggleRoutineActive={(tpl) => {
              if (isReadOnly) return;
              tasksService.upsertRoutineTemplate({
                id: tpl.id,
                accountId: tpl.accountId,
                businessId: tpl.businessId,
                branchId: tpl.branchId,
                category,
                title: tpl.title,
                description: tpl.description,
                priority: tpl.priority,
                frequency: tpl.frequency,
                timeOfDay: tpl.timeOfDay,
                workweekMode: tpl.workweekMode,
                skipWeekends: tpl.skipWeekends,
                skipHolidays: tpl.skipHolidays,
                steps: tpl.steps,
                assignedStaffIds: tpl.assignedStaffIds,
                shiftAssignmentMode: tpl.shiftAssignmentMode,
                isActive: !tpl.isActive,
                syncTodayTask: false,
                actorStaffId,
              });
              reloadWorkspace();
              showToast({
                type: 'info',
                title: !tpl.isActive
                  ? L('Routine resumed', 'Routine reprise', 'تم استئناف الروتين')
                  : L('Routine paused', 'Routine en pause', 'تم إيقاف الروتين مؤقتاً'),
                message: tpl.title,
              });
            }}
            onDeleteRoutine={(tpl) => {
              if (isReadOnly) return;
              tasksService.deleteRoutineTemplate(tpl.id);
              reloadWorkspace();
              showToast({
                type: 'info',
                title: L('Routine deleted', 'Routine supprimée', 'تم حذف الروتين'),
                message: tpl.title,
              });
            }}
            onDelete={handleDeleteTask}
            onCopied={(txt) =>
              showToast({
                type: 'info',
                title: L('Copied', 'Copié', 'تم النسخ'),
                message: txt,
              })
            }
          />
        </React.Suspense>
      )}

      {/* App-standard Slide-In Drawer for Staff Tasks & State */}
      {(staffDrawerMounted || Boolean(detailStaff)) && (
        <React.Suspense fallback={null}>
          <StaffTasksInspectorDrawer
            isOpen={Boolean(detailStaff)}
            staff={detailStaff}
            allStaff={staffList}
            allTasks={tasks}
            openerElement={panelOpenerRef.current}
            isReadOnly={isReadOnly}
            language={language}
            onClose={() => setDetailStaffId(null)}
            onSelectStaff={(m) => setDetailStaffId(m.id)}
            onOpenTask={(taskId) => {
              setDetailStaffId(null);
              handleOpenTaskDetails(taskId);
            }}
            onAddTaskForStaff={(staffId) => {
              if (isReadOnly) return;
              setDetailStaffId(null);
              setAssigneeFilter(staffId);
              setDispatchView('active');
              openQuickTaskModal();
            }}
          />
        </React.Suspense>
      )}

      {/* Floating Bulk Actions Bar */}
      <KineticFloatingBulkBar
        selectedCount={selectedTaskIds.size}
        language={language}
        actions={isReadOnly ? [] : bulkActions}
        onExport={handleExportTasksCsv}
        onDelete={isReadOnly ? undefined : () => handleBulkAction('delete')}
        onClear={() => setSelectedTaskIds(new Set())}
      />

      {/* Blocked Reason Modal */}
      <KineticModalShell
        isOpen={Boolean(blockTargetTaskId)}
        onClose={() => setBlockTargetTaskId(null)}
        maxWidthClass="max-w-md"
        zIndexClass="z-[9999]"
        ariaLabel={L('Reason for Blocking', 'Motif de blocage', 'سبب التوقف')}
      >
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          data-sq="panel"
          data-sq-border="solid"
          className="bg-[var(--atr-pop)] [--sq-stroke:var(--sq-stroke-pop)] w-full max-h-[90dvh] flex flex-col overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-[var(--atr-divider)] flex items-center justify-between gap-3 shrink-0">
            <h3 className="t-card font-semibold text-[var(--ink)] truncate">
              {L('Reason for Blocking', 'Motif du blocage', 'سبب التوقف')}
            </h3>
            <button
              type="button"
              onClick={() => setBlockTargetTaskId(null)}
              aria-label={L('Close', 'Fermer', 'إغلاق')}
              className="w-8 h-8 rounded-full grid place-items-center text-[var(--muted)] hover:bg-[var(--hover)] cursor-pointer shrink-0"
            >
              <X size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
          <form id="tasks-block-reason-form" onSubmit={handleConfirmBlockedReason} className="min-h-0 flex-1 overflow-y-auto p-6">
            <LabelInput
              label={L('What is blocking this task? *', 'Expliquez le blocage *', 'ما الذي يمنع إتمام المهمة؟ *')}
              required
              value={blockReasonInput}
              onChange={setBlockReasonInput}
            />
          </form>
          <div className="px-6 py-3.5 border-t border-[var(--atr-divider)] bg-[var(--atr-pop)] flex justify-end gap-2 shrink-0">
            <Button type="button" tone="soft" size={40} onClick={() => setBlockTargetTaskId(null)}>
              {L('Cancel', 'Annuler', 'إلغاء')}
            </Button>
            <AtriumButton type="submit" form="tasks-block-reason-form" size="md">
              {L('Confirm Blocked', 'Valider blocage', 'تأكيد التعليق')}
            </AtriumButton>
          </div>
        </div>
      </KineticModalShell>

      {/* Save View Modal */}
      <KineticModalShell
        isOpen={isSaveFilterOpen}
        onClose={() => setIsSaveFilterOpen(false)}
        maxWidthClass="max-w-md"
        zIndexClass="z-[9999]"
        ariaLabel={L('Save Task View', 'Enregistrer la vue', 'حفظ الفلتر')}
      >
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          data-sq="panel"
          data-sq-border="solid"
          className="bg-[var(--atr-pop)] [--sq-stroke:var(--sq-stroke-pop)] w-full max-h-[90dvh] flex flex-col overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-[var(--atr-divider)] flex items-center justify-between gap-3 shrink-0">
            <h3 className="t-card font-semibold text-[var(--ink)] truncate">
              {L('Save Filter View', 'Enregistrer la vue filtrée', 'حفظ الفلتر الحالي')}
            </h3>
            <button
              type="button"
              onClick={() => setIsSaveFilterOpen(false)}
              aria-label={L('Close', 'Fermer', 'إغلاق')}
              className="w-8 h-8 rounded-full grid place-items-center text-[var(--muted)] hover:bg-[var(--hover)] cursor-pointer shrink-0"
            >
              <X size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
          <form id="tasks-save-view-form" onSubmit={handleSaveCurrentFilter} className="min-h-0 flex-1 overflow-y-auto p-6">
            <LabelInput
              label={L('View Name *', 'Nom de la vue *', 'اسم الفلتر *')}
              required
              value={newFilterName}
              onChange={setNewFilterName}
              placeholder={L('e.g. Urgent Afternoon', 'Ex: Urgences après-midi', 'مثال: مهام عاجلة')}
            />
          </form>
          <div className="px-6 py-3.5 border-t border-[var(--atr-divider)] bg-[var(--atr-pop)] flex justify-end gap-2 shrink-0">
            <Button type="button" tone="soft" size={40} onClick={() => setIsSaveFilterOpen(false)}>
              {L('Cancel', 'Annuler', 'إلغاء')}
            </Button>
            <AtriumButton type="submit" form="tasks-save-view-form" size="md">
              {L('Save View', 'Enregistrer', 'حفظ')}
            </AtriumButton>
          </div>
        </div>
      </KineticModalShell>

      {/* Bulk Multi-Staff Reassign Modal */}
      <KineticModalShell
        isOpen={isBulkReassignOpen}
        onClose={() => setIsBulkReassignOpen(false)}
        maxWidthClass="max-w-md"
        zIndexClass="z-[9999]"
        ariaLabel={L('Reassign Selected Tasks', 'Réaffecter les tâches', 'إعادة إسناد المهام')}
      >
        <div
          dir={isAr ? 'rtl' : 'ltr'}
          data-sq="panel"
          data-sq-border="solid"
          className="bg-[var(--atr-pop)] [--sq-stroke:var(--sq-stroke-pop)] w-full max-h-[90dvh] flex flex-col overflow-hidden"
        >
          <div className="px-6 py-4 border-b border-[var(--atr-divider)] flex items-center justify-between gap-3 shrink-0">
            <h3 className="t-card font-semibold text-[var(--ink)] truncate">
              {L('Reassign Staff (One or Many)', 'Réaffecter à l’équipe', 'إعادة إسناد للفريق')}
            </h3>
            <button
              type="button"
              onClick={() => setIsBulkReassignOpen(false)}
              aria-label={L('Close', 'Fermer', 'إغلاق')}
              className="w-8 h-8 rounded-full grid place-items-center text-[var(--muted)] hover:bg-[var(--hover)] cursor-pointer shrink-0"
            >
              <X size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
          <form id="tasks-bulk-reassign-form" onSubmit={handleConfirmBulkReassign} className="min-h-0 flex-1 overflow-y-auto p-6">
            <div className="grid grid-cols-1 gap-2">
              {activeStaff.map((member) => {
                const selected = bulkReassignStaffIds.includes(member.id);
                return (
                  <button
                    key={member.id}
                    type="button"
                    data-no-liquid="true"
                    data-sq="ctl-sm"
                    data-sq-border="solid"
                    onClick={() =>
                      setBulkReassignStaffIds((prev) =>
                        prev.includes(member.id)
                          ? prev.filter((id) => id !== member.id)
                          : [...prev, member.id]
                      )
                    }
                    className={`px-3 py-2 flex items-center justify-between gap-2 cursor-pointer ${
                      selected
                        ? 'bg-[var(--chip)] [--sq-stroke:var(--pri)]'
                        : 'bg-[var(--card)]'
                    }`}
                  >
                    <div className="text-start min-w-0">
                      <div className="t-small font-semibold truncate">{member.fullName}</div>
                      <div className="t-cap text-[var(--muted)] truncate">{member.role}</div>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md grid place-items-center border shrink-0 ${
                        selected
                          ? 'bg-[var(--pri)] border-[var(--pri)] text-[var(--on-pri)]'
                          : 'border-[var(--atr-divider)] text-transparent'
                      }`}
                    >
                      <Check size={16} strokeWidth={2} aria-hidden="true" />
                    </span>
                  </button>
                );
              })}
            </div>
          </form>
          <div className="px-6 py-3.5 border-t border-[var(--atr-divider)] bg-[var(--atr-pop)] flex justify-end gap-2 shrink-0">
            <Button type="button" tone="soft" size={40} onClick={() => setIsBulkReassignOpen(false)}>
              {L('Cancel', 'Annuler', 'إلغاء')}
            </Button>
            <AtriumButton type="submit" form="tasks-bulk-reassign-form" size="md" disabled={bulkReassignStaffIds.length === 0}>
              {L('Apply Assignment', 'Appliquer', 'تطبيق')}
            </AtriumButton>
          </div>
        </div>
      </KineticModalShell>
    </div>
  );
};
