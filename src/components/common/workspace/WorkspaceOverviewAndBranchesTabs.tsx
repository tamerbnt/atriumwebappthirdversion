import React, { useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  ArrowUpRight,
  BarChart2,
  ChevronDown,
  ChevronRight,
  Edit3,
  Plus,
  Search,
} from 'lucide-react';
import type { SparkPoint } from '@/atrium';
import type {
  AppTheme,
  AtriumTask,
  Branch,
  Business,
  SupportedLanguage,
  WorkspaceAlert,
  WorkspaceMode,
} from '../../../types/index';
import type {
  WorkspaceBranchMetricsRow,
  WorkspaceBusinessScorecardRow,
} from '../../../utils/workspaceEngine';
import {
  getCategoryCapacityMeta,
  resolveWorkspaceDrilldownScreen,
} from '../../../utils/workspaceEngine';
import { centimesToDzd } from '../../../utils/money';
import { AtriumButton } from '../../ui/AtriumButton';
import {
  ScreenPod,
  ScreenCollectionToolbar,
  KineticCollectionStage,
  KineticFilterModal,
  KineticFloatingBulkBar,
  downloadCsvSafe,
  type ActiveFilterChip,
  type KineticColumnHeader,
  type KineticDetailAction,
  type KineticFilterSection,
  type KineticRowData,
  type KineticRowFanAction,
} from '../../ui/kinetic';
import { EMPTY_STATE_ICONS } from '../../../atrium/components/EmptyState';
import { TabTransitionPanel } from '../../ui/skeleton/TabTransitionPanel';
import { VerticalTabSkeleton } from '../../ui/skeleton/TabSkeletons';
import { LiveSegmentedControl } from '../../ui/live/LiveSegmentedControl';
import { COLLECTION_MORPH_MODES, useTabTransition } from '../../../hooks/useTabTransition';
import { showToast } from '../../../services/store';
import { Motion } from '../../../utils/atriumSprings';
import type {
  WorkspaceInspectRequest,
  WorkspaceInspectorItem,
} from './WorkspaceSlideOverInspector';

function wtxt(lang: SupportedLanguage, en: string, fr: string, ar: string): string {
  return lang === 'ar' ? ar : lang === 'en' ? en : fr;
}

function fmtMoneyCentimes(centimes: number, currency: string): string {
  const val = centimesToDzd(centimes);
  return `${val.toLocaleString(undefined, { maximumFractionDigits: 0 })} ${currency}`;
}

function WorkspaceNavArrow({ compact = false }: { compact?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`${
        compact ? 'w-5 h-5' : 'w-6 h-6'
      } shrink-0 rounded-full inline-flex items-center justify-center text-[var(--text-3)] border border-transparent group-hover/nav:text-[var(--ink)] group-hover/nav:bg-[var(--card)] group-hover/nav:border-[var(--line)] transition-all duration-200`}
    >
      <ArrowUpRight
        size={compact ? 12 : 14}
        strokeWidth={2}
        className="transition-transform duration-200 ease-out group-hover/nav:translate-x-[1.5px] group-hover/nav:-translate-y-[1.5px] rtl:scale-x-[-1] rtl:group-hover/nav:-translate-x-[1.5px]"
      />
    </span>
  );
}

const WS_NAV_TEXT_CLS =
  'border-b border-transparent pb-[1px] group-hover/nav:text-[var(--ink)] group-hover/nav:border-[var(--ink)]/45 transition-colors duration-150';

const WS_NAV_RING_CLS =
  'focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2 rounded-[6px]';

export interface WorkspaceOverviewKpiTrends {
  revenue: SparkPoint[];
  collections: SparkPoint[];
  expenses: SparkPoint[];
  receivables: SparkPoint[];
  margin: SparkPoint[];
}

export interface WorkspaceOverviewOpsSummary {
  activeBranchesCount: number;
  totalBranchesCount: number;
  customersCount: number;
  salesDocsCount: number;
  lowStockCount: number;
  stockValuationCentimes: number;
  activeStaffCount: number;
  totalStaffCount: number;
  openTasksCount: number;
  overdueTasksCount: number;
  leadsCount: number;
  wonLeadsCount: number;
  goalsCount: number;
  avgGoalProgressPct: number;
  resolvedAlertsCount: number;
  openAlertsCount: number;
}

export interface WorkspaceOverviewAgingSummary {
  currentCentimes: number;
  d30Centimes: number;
  d60Centimes: number;
  d90Centimes: number;
}

export interface WorkspaceOverviewTabProps {
  language: SupportedLanguage;
  theme?: AppTheme;
  mode: WorkspaceMode;
  displayCurrency: string;
  activeBusinessId?: string;
  activeBranchId?: string | null;
  totals: {
    revenueCentimes: number;
    collectionsCentimes: number;
    receivablesCentimes: number;
    expensesCentimes: number;
    marginPct: number;
    collectionRatePct: number;
    activeCustomersCount: number;
    openAlertsCount: number;
    overdueTasksCount: number;
  };
  kpiTrends?: WorkspaceOverviewKpiTrends;
  opsSummary?: WorkspaceOverviewOpsSummary;
  agingSummary?: WorkspaceOverviewAgingSummary;
  businessScorecards: WorkspaceBusinessScorecardRow[];
  branchRows: WorkspaceBranchMetricsRow[];
  openAlerts: WorkspaceAlert[];
  tasks: AtriumTask[];
  isOwnerOrExecutive: boolean;
  openItemId?: string | null;
  onInspectItem: (req: WorkspaceInspectRequest) => void;
  onDrilldown: (businessId: string, branchId: string | undefined, screen: string, contextTitle?: string) => void;
  onAddBranch: (businessId: string) => void;
  onEditBranch?: (businessId: string, branchId: string) => void;
  onUpdateAlertStatus?: (alertId: string, status: 'open' | 'snoozed' | 'resolved', note?: string) => void;
  onToggleTaskDone?: (task: AtriumTask) => void;
  onOpenTab: (
    tab:
      | 'branches'
      | 'customers'
      | 'sales'
      | 'finance'
      | 'stock'
      | 'staff'
      | 'tasks'
      | 'marketing'
      | 'goals'
      | 'alerts'
  ) => void;
}

export const WorkspaceOverviewTab: React.FC<WorkspaceOverviewTabProps> = React.memo(({
  language,
  theme = 'light',
  mode,
  displayCurrency,
  activeBusinessId,
  activeBranchId,
  totals,
  opsSummary,
  agingSummary,
  businessScorecards,
  branchRows,
  openAlerts,
  tasks,
  isOwnerOrExecutive,
  openItemId,
  onInspectItem,
  onDrilldown,
  onAddBranch,
  onEditBranch,
  onUpdateAlertStatus,
  onToggleTaskDone,
  onOpenTab,
}) => {
  const [scorecardLayout, setScorecardLayout] = useState<'tree' | 'table'>('tree');
  const [scorecardView, setScorecardView] = useState<'grid' | 'list'>('list');
  const [scorecardSearch, setScorecardSearch] = useState('');
  const deferredScorecardSearch = useDeferredValue(scorecardSearch);
  const [scorecardHealthFilter, setScorecardHealthFilter] = useState<'all' | 'healthy' | 'attention'>('all');
  const [scorecardCurrencyFilter, setScorecardCurrencyFilter] = useState<string>('all');
  const [scorecardSortBy, setScorecardSortBy] = useState<string>('revenue');
  const [scorecardSortDir, setScorecardSortDir] = useState<'asc' | 'desc'>('desc');
  const [scorecardExpandedIds, setScorecardExpandedIds] = useState<Set<string>>(() => new Set());
  const [treeExpandedIds, setTreeExpandedIds] = useState<Set<string>>(() => {
    const init = new Set<string>();
    if (businessScorecards.length === 1) {
      init.add(businessScorecards[0].businessId);
    } else if (activeBusinessId) {
      init.add(activeBusinessId);
    }
    return init;
  });
  const [scorecardSelectedIds, setScorecardSelectedIds] = useState<Set<string>>(() => new Set());
  const [isScorecardFilterOpen, setIsScorecardFilterOpen] = useState(false);
  const scorecardFilterBtnRef = useRef<HTMLButtonElement | null>(null);

  const scorecardTransition = useTabTransition(scorecardView, {
    kind: 'segmented',
    preserveLayoutBetween: COLLECTION_MORPH_MODES,
  });

  const dueOrOverdueTasks = useMemo(
    () =>
      tasks
        .filter((t) => !t.deletedAt && t.status !== 'done' && t.status !== 'cancelled')
        .slice(0, 8),
    [tasks]
  );

  const branchesByBusiness = useMemo(() => {
    const map = new Map<string, WorkspaceBranchMetricsRow[]>();
    for (const row of branchRows) {
      const list = map.get(row.businessId);
      if (list) list.push(row);
      else map.set(row.businessId, [row]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.revenueCentimes - a.revenueCentimes);
    }
    return map;
  }, [branchRows]);

  const toggleTreeExpand = useCallback((bizId: string) => {
    setTreeExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(bizId)) next.delete(bizId);
      else next.add(bizId);
      return next;
    });
  }, []);

  const scorecardInspectorItems = useMemo<WorkspaceInspectorItem[]>(
    () =>
      businessScorecards.map((sc) => ({
        kind: 'scorecard',
        id: sc.businessId,
        scorecard: sc,
      })),
    [businessScorecards]
  );

  const alertInspectorItems = useMemo<WorkspaceInspectorItem[]>(
    () =>
      openAlerts.slice(0, 5).map((al) => {
        const sc = businessScorecards.find((b) => b.businessId === al.businessId);
        const br = branchRows.find((r) => r.branchId === al.branchId);
        return {
          kind: 'alert',
          id: al.id,
          alert: al,
          businessName: sc?.businessName || '—',
          branchName: br?.branchName || al.branchId,
          category: sc?.category,
        };
      }),
    [openAlerts, businessScorecards, branchRows]
  );

  const taskInspectorItems = useMemo<WorkspaceInspectorItem[]>(
    () =>
      dueOrOverdueTasks.map((tk) => {
        const sc = businessScorecards.find((b) => b.businessId === tk.businessId);
        const br = branchRows.find((r) => r.branchId === tk.branchId);
        return {
          kind: 'task',
          id: tk.id,
          task: tk,
          businessName: sc?.businessName || '—',
          branchName: br?.branchName || wtxt(language, 'Business-wide', 'Tout l’établissement', 'كامل المنشأة'),
          category: sc?.category,
        };
      }),
    [dueOrOverdueTasks, businessScorecards, branchRows, language]
  );

  const collectionPctRounded = Math.round(totals.collectionRatePct);
  const marginPctRounded = Math.round(totals.marginPct * 10) / 10;

  // Concept mode: Member-screen collection pipeline for Business Portfolio Scorecards
  const healthyScorecardsCount = useMemo(
    () =>
      businessScorecards.filter(
        (sc) => sc.openAlertsCount === 0 && sc.overdueTasksCount === 0
      ).length,
    [businessScorecards]
  );
  const attentionScorecardsCount = businessScorecards.length - healthyScorecardsCount;

  const uniqueScorecardCurrencies = useMemo(
    () => Array.from(new Set(businessScorecards.map((sc) => sc.currency))),
    [businessScorecards]
  );

  const filteredScorecards = useMemo(() => {
    const q = deferredScorecardSearch.trim().toLowerCase();
    return businessScorecards.filter((sc) => {
      const hasIssues = sc.openAlertsCount > 0 || sc.overdueTasksCount > 0;
      if (scorecardHealthFilter === 'healthy' && hasIssues) return false;
      if (scorecardHealthFilter === 'attention' && !hasIssues) return false;
      if (scorecardCurrencyFilter !== 'all' && sc.currency !== scorecardCurrencyFilter) return false;
      if (q) {
        const hay = `${sc.businessName} ${sc.currency} ${sc.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [businessScorecards, deferredScorecardSearch, scorecardHealthFilter, scorecardCurrencyFilter]);

  const sortedScorecards = useMemo(() => {
    const list = [...filteredScorecards];
    list.sort((a, b) => {
      let cmp = 0;
      if (scorecardSortBy === 'business') cmp = a.businessName.localeCompare(b.businessName);
      else if (scorecardSortBy === 'category') cmp = a.category.localeCompare(b.category);
      else if (scorecardSortBy === 'status') {
        const aScore = a.openAlertsCount + a.overdueTasksCount;
        const bScore = b.openAlertsCount + b.overdueTasksCount;
        cmp = aScore - bScore;
      } else if (scorecardSortBy === 'branches') cmp = a.branchCount - b.branchCount;
      else cmp = a.revenueNormalizedCentimes - b.revenueNormalizedCentimes;
      return scorecardSortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [filteredScorecards, scorecardSortBy, scorecardSortDir]);

  const sortedScorecardsRef = useRef(sortedScorecards);
  sortedScorecardsRef.current = sortedScorecards;
  const scorecardInspectorItemsRef = useRef(scorecardInspectorItems);
  scorecardInspectorItemsRef.current = scorecardInspectorItems;
  const scorecardSelectedIdsRef = useRef(scorecardSelectedIds);
  scorecardSelectedIdsRef.current = scorecardSelectedIds;
  const onInspectItemRef = useRef(onInspectItem);
  onInspectItemRef.current = onInspectItem;
  const onDrilldownRef = useRef(onDrilldown);
  onDrilldownRef.current = onDrilldown;
  const onAddBranchRef = useRef(onAddBranch);
  onAddBranchRef.current = onAddBranch;

  const handleToggleScorecardSort = useCallback(
    (colKey: string) => {
      if (scorecardSortBy === colKey) {
        setScorecardSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      } else {
        setScorecardSortBy(colKey);
        setScorecardSortDir(colKey === 'business' || colKey === 'category' ? 'asc' : 'desc');
      }
    },
    [scorecardSortBy]
  );

  const handleToggleSelectAllScorecards = useCallback(() => {
    const rows = sortedScorecardsRef.current;
    setScorecardSelectedIds((prev) => {
      if (prev.size === rows.length && rows.length > 0) return new Set();
      return new Set(rows.map((r) => r.businessId));
    });
  }, []);

  const handleSelectScorecardRow = useCallback((id: string) => {
    setScorecardSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleToggleScorecardExpand = useCallback((id: string) => {
    setScorecardExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handlePruneScorecardSelection = useCallback((hiddenIds: string[]) => {
    if (hiddenIds.length === 0) return;
    setScorecardSelectedIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const id of hiddenIds) {
        if (next.delete(id)) changed = true;
      }
      return changed ? next : prev;
    });
  }, []);

  const handleResetScorecardFilters = useCallback(() => {
    setScorecardSearch('');
    setScorecardHealthFilter('all');
    setScorecardCurrencyFilter('all');
  }, []);

  const handleExportScorecardsCsv = useCallback(
    (onlySelected = false) => {
      const rows = sortedScorecardsRef.current;
      const sel = scorecardSelectedIdsRef.current;
      const sourceList = onlySelected ? rows.filter((r) => sel.has(r.businessId)) : rows;
      downloadCsvSafe(
        `atrium-workspace-scorecards-${new Date().toISOString().slice(0, 10)}.csv`,
        [
          wtxt(language, 'Business', 'Activité', 'النشاط'),
          wtxt(language, 'Sector', 'Secteur', 'القطاع'),
          wtxt(language, 'Revenue', 'CA', 'الإيرادات'),
          wtxt(language, 'Margin %', 'Marge %', 'الهامش %'),
          wtxt(language, 'Goals %', 'Objectifs %', 'الأهداف %'),
          wtxt(language, 'Branches', 'Succursales', 'الفروع'),
        ],
        sourceList.map((sc) => [
          sc.businessName,
          getCategoryCapacityMeta(sc.category, language).label,
          fmtMoneyCentimes(sc.revenueNormalizedCentimes, displayCurrency),
          `${sc.marginPct.toFixed(1)}%`,
          `${sc.goalsOnTrackPct}%`,
          String(sc.branchCount),
        ])
      );
      showToast({
        type: 'success',
        title: wtxt(language, 'Scorecards exported', 'Tableaux exportés', 'تم التصدير'),
        message: `${sourceList.length}`,
      });
    },
    [language, displayCurrency]
  );

  const scorecardColumns = useMemo<KineticColumnHeader[]>(
    () => [
      { key: 'business', label: wtxt(language, 'Business', 'Activité', 'النشاط'), sortable: true },
      { key: 'status', label: wtxt(language, 'Health', 'Santé', 'الحالة'), sortable: true },
      { key: 'revenue', label: wtxt(language, 'Revenue & Goals', 'CA & Objectifs', 'الإيراد والأهداف'), sortable: true },
    ],
    [language]
  );

  const getScorecardRowData = useCallback(
    (sc: WorkspaceBusinessScorecardRow): KineticRowData => {
      const hasIssues = sc.openAlertsCount > 0 || sc.overdueTasksCount > 0;
      const capMeta = getCategoryCapacityMeta(sc.category, language);
      return {
        id: sc.businessId,
        title: sc.businessName,
        subline: `${sc.marginPct.toFixed(1)}% ${wtxt(language, 'margin', 'marge', 'هامش')} · ${sc.collectionEfficiencyPct.toFixed(0)}% ${wtxt(
          language,
          'collected',
          'recouvré',
          'محصل'
        )}`,
        categoryLabel: capMeta.label,
        statusLabel: hasIssues
          ? `${sc.openAlertsCount + sc.overdueTasksCount} ${wtxt(language, 'attention', 'à suivre', 'تنبيه')}`
          : wtxt(language, 'On Track', 'Conforme', 'منتظم'),
        statusVariant: hasIssues ? 'warning' : 'active',
        metricPrimary: fmtMoneyCentimes(sc.revenueNormalizedCentimes, displayCurrency),
        metricSecondary: `${wtxt(language, 'Goals', 'Objectifs', 'الأهداف')}: ${sc.goalsOnTrackPct}%`,
        branchName:
          sc.branchCount > 1
            ? `${sc.branchCount} ${wtxt(language, 'sites', 'sites', 'مواقع')} · ${sc.currency}`
            : sc.currency,
        detailCol1: {
          heading: wtxt(language, 'Financials', 'Finances', 'المالية'),
          primaryText: `${wtxt(language, 'Revenue', 'CA', 'الإيرادات')}: ${fmtMoneyCentimes(
            sc.revenueNormalizedCentimes,
            displayCurrency
          )}`,
          secondaryText: `${wtxt(language, 'Expenses', 'Charges', 'المصاريف')}: ${fmtMoneyCentimes(
            sc.expensesNormalizedCentimes,
            displayCurrency
          )}`,
          tertiaryText: `${wtxt(language, 'Margin', 'Marge', 'الهامش')}: ${sc.marginPct.toFixed(1)}%`,
        },
        detailCol2: {
          heading: wtxt(language, 'Receivables & Goals', 'Créances & Objectifs', 'الذمم والأهداف'),
          primaryText: `${wtxt(language, 'Receivables', 'Créances', 'الذمم')}: ${fmtMoneyCentimes(
            sc.receivablesNormalizedCentimes,
            displayCurrency
          )}`,
          secondaryText: `${wtxt(language, 'Collections', 'Recouvrement', 'التحصيل')}: ${sc.collectionEfficiencyPct.toFixed(0)}%`,
          tertiaryText: `${wtxt(language, 'Goals achieved', 'Objectifs atteints', 'تحقيق الأهداف')}: ${sc.goalsOnTrackPct}%`,
        },
        detailCol3: {
          heading: wtxt(language, 'Operations & Sites', 'Opérations & Sites', 'العمليات والفروع'),
          primaryText: `${sc.branchCount} ${wtxt(language, 'branch(es)', 'succursale(s)', 'فروع')} · ${sc.currency}`,
          secondaryText: `${sc.openAlertsCount} ${wtxt(language, 'open alerts', 'alertes ouvertes', 'تنبيهات مفتوحة')}`,
          tertiaryText: `${sc.overdueTasksCount} ${wtxt(language, 'overdue tasks', 'tâches en retard', 'مهام متأخرة')}`,
        },
      };
    },
    [language, displayCurrency]
  );

  const getScorecardFanActions = useCallback(
    (sc: WorkspaceBusinessScorecardRow): KineticRowFanAction[] => {
      const acts: KineticRowFanAction[] = [
        {
          id: 'open',
          label: wtxt(language, 'Open Business', 'Ouvrir', 'فتح'),
          icon: <ArrowUpRight size={20} strokeWidth={1.8} aria-hidden="true" />,
          onClick: () => onDrilldownRef.current(sc.businessId, undefined, 'home', sc.businessName),
        },
      ];
      if (isOwnerOrExecutive) {
        acts.push({
          id: 'add-branch',
          label: wtxt(language, 'Add branch', 'Ajouter succursale', 'إضافة فرع'),
          icon: <Plus size={20} strokeWidth={1.8} aria-hidden="true" />,
          onClick: () => onAddBranchRef.current(sc.businessId),
        });
      }
      return acts;
    },
    [language, isOwnerOrExecutive]
  );

  const getScorecardDetailActions = useCallback(
    (sc: WorkspaceBusinessScorecardRow): KineticDetailAction[] => {
      const acts: KineticDetailAction[] = [
        {
          id: 'open',
          label: wtxt(language, 'Open Business', 'Ouvrir', 'فتح'),
          icon: <ArrowUpRight size={20} strokeWidth={1.8} aria-hidden="true" />,
          onClick: () => onDrilldownRef.current(sc.businessId, undefined, 'home', sc.businessName),
        },
        {
          id: 'inspect',
          label: wtxt(language, 'Inspect', 'Inspecter', 'معاينة'),
          icon: <BarChart2 size={20} strokeWidth={1.8} aria-hidden="true" />,
          onClick: () =>
            onInspectItemRef.current({
              items: scorecardInspectorItemsRef.current,
              activeId: sc.businessId,
            }),
        },
      ];
      if (isOwnerOrExecutive) {
        acts.push({
          id: 'add-branch',
          label: wtxt(language, 'Add branch', 'Ajouter succursale', 'إضافة فرع'),
          icon: <Plus size={20} strokeWidth={1.8} aria-hidden="true" />,
          onClick: () => onAddBranchRef.current(sc.businessId),
        });
      }
      return acts;
    },
    [language, isOwnerOrExecutive]
  );

  const handleOpenScorecardInspector = useCallback((id: string, opener?: HTMLElement | null) => {
    onInspectItemRef.current({
      items: scorecardInspectorItemsRef.current,
      activeId: id,
      opener,
    });
  }, []);

  const scorecardFilterSections = useMemo<KineticFilterSection[]>(() => {
    const sections: KineticFilterSection[] = [
      {
        id: 'health',
        label: wtxt(language, 'Operational Health', 'Santé opérationnelle', 'الحالة التشغيلية'),
        value: scorecardHealthFilter,
        onChange: (val) => setScorecardHealthFilter(val as 'all' | 'healthy' | 'attention'),
        resetValue: 'all',
        kind: 'segmented',
        options: [
          { value: 'all', label: wtxt(language, 'All', 'Tous', 'الكل') },
          { value: 'healthy', label: wtxt(language, 'On Track', 'Conformes', 'منتظم') },
          { value: 'attention', label: wtxt(language, 'Attention', 'À suivre', 'تنبيه') },
        ],
      },
    ];
    if (uniqueScorecardCurrencies.length > 1) {
      sections.push({
        id: 'currency',
        label: wtxt(language, 'Base Currency', 'Devise', 'العملة'),
        value: scorecardCurrencyFilter,
        onChange: setScorecardCurrencyFilter,
        resetValue: 'all',
        kind: 'tiles',
        options: [
          { value: 'all', label: wtxt(language, 'All', 'Toutes', 'الكل'), count: businessScorecards.length },
          ...uniqueScorecardCurrencies.map((cur) => ({
            value: cur,
            label: cur,
            count: businessScorecards.filter((b) => b.currency === cur).length,
          })),
        ],
      });
    }
    return sections;
  }, [language, scorecardHealthFilter, scorecardCurrencyFilter, uniqueScorecardCurrencies, businessScorecards]);

  const scorecardActiveChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = [];
    if (scorecardHealthFilter !== 'all') {
      chips.push({
        key: 'health',
        label:
          scorecardHealthFilter === 'healthy'
            ? wtxt(language, 'On Track', 'Conformes', 'منتظم')
            : wtxt(language, 'Attention', 'À suivre', 'تنبيه'),
        onRemove: () => setScorecardHealthFilter('all'),
      });
    }
    if (scorecardCurrencyFilter !== 'all') {
      chips.push({
        key: 'currency',
        label: scorecardCurrencyFilter,
        onRemove: () => setScorecardCurrencyFilter('all'),
      });
    }
    return chips;
  }, [scorecardHealthFilter, scorecardCurrencyFilter, language]);

  const displayScorecardMode = (scorecardTransition.settledTab === 'grid' ? 'grid' : 'list') as
    | 'list'
    | 'grid';

  const attentionFeed = useMemo(() => {
    const alertEntries = openAlerts.slice(0, 6).map((al) => {
      const sc = businessScorecards.find((b) => b.businessId === al.businessId);
      const br = branchRows.find((r) => r.branchId === al.branchId);
      const rank = al.severity === 'critical' ? 0 : al.severity === 'warning' ? 1 : 2;
      return {
        kind: 'alert' as const,
        id: `al_${al.id}`,
        sortRank: rank,
        rawId: al.id,
        title: al.title,
        branchName: br?.branchName || sc?.businessName || '',
        metaDetail: al.metricValue || al.ruleCode,
        severityLabel:
          al.severity === 'critical'
            ? wtxt(language, 'Critical', 'Critique', 'حرج')
            : al.severity === 'warning'
            ? wtxt(language, 'Attention', 'À suivre', 'تنبيه')
            : wtxt(language, 'Info', 'Info', 'معلومة'),
        isUrgent: al.severity === 'critical',
        alert: al,
      };
    });

    const todayIso = new Date().toISOString().slice(0, 10);
    const taskEntries = dueOrOverdueTasks.map((tk) => {
      const sc = businessScorecards.find((b) => b.businessId === tk.businessId);
      const br = branchRows.find((r) => r.branchId === tk.branchId);
      const dueStr = tk.dueAt ? tk.dueAt.slice(0, 10) : '';
      const isOverdue = Boolean(dueStr && dueStr < todayIso);
      const isUrgent = isOverdue || tk.priority === 'urgent' || tk.priority === 'high';
      const rank = isOverdue ? 0 : tk.priority === 'urgent' ? 1 : 2;
      return {
        kind: 'task' as const,
        id: `tk_${tk.id}`,
        sortRank: rank,
        rawId: tk.id,
        title: tk.title,
        branchName: br?.branchName || sc?.businessName || '',
        metaDetail: dueStr || wtxt(language, 'No due date', 'Sans échéance', 'بدون موعد'),
        severityLabel: isOverdue
          ? wtxt(language, 'Overdue', 'En retard', 'متأخرة')
          : tk.priority === 'urgent'
          ? wtxt(language, 'Urgent', 'Urgente', 'عاجلة')
          : tk.priority === 'high'
          ? wtxt(language, 'High', 'Haute', 'عالية')
          : wtxt(language, 'Task', 'Tâche', 'مهمة'),
        isUrgent,
        task: tk,
      };
    });

    return [...alertEntries, ...taskEntries]
      .sort((a, b) => a.sortRank - b.sortRank)
      .slice(0, 8);
  }, [openAlerts, dueOrOverdueTasks, businessScorecards, branchRows, language]);

  const branchInspectorItems = useMemo<WorkspaceInspectorItem[]>(
    () =>
      branchRows.map((row) => ({
        kind: 'branch',
        id: row.branchId,
        branchRow: row,
      })),
    [branchRows]
  );

  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      {/* Row 1: Calm Executive Hero — 3 primary numbers + 1 quiet secondary strip */}
      <section
        data-atrium-theme={theme === 'dark' ? 'dark' : 'light'}
        data-workspace-kpi-rail="true"
        aria-label={wtxt(
          language,
          'Executive & Treasury KPIs',
          'Indicateurs clés & Trésorerie',
          'مؤشرات الأداء والخزينة'
        )}
        className="flex flex-col gap-5 px-0.5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="t-pod font-semibold tracking-[-0.02em] text-[var(--ink)] truncate">
            {mode === 'M' || mode === 'G'
              ? wtxt(language, 'Group Performance Overview', 'Synthèse Performance Groupe', 'ملخص أداء المجموعة')
              : wtxt(language, 'Executive Performance Overview', 'Synthèse Performance', 'ملخص الأداء التنفيذي')}
          </h2>

          <button
            type="button"
            onClick={() => onOpenTab('finance')}
            className={`group/nav inline-flex items-center gap-1 t-small font-medium text-[var(--text-3)] hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${WS_NAV_RING_CLS}`}
          >
            <span className={WS_NAV_TEXT_CLS}>
              {wtxt(language, 'View Treasury', 'Voir Trésorerie', 'عرض الخزينة')}
            </span>
            <WorkspaceNavArrow />
          </button>
        </div>

        <div
          data-kpi-rail-scroller="true"
          data-swipe-rail="true"
          className="grid grid-cols-1 sm:grid-cols-3 gap-[var(--s4,16px)] lg:gap-[var(--pod-gap,24px)]"
        >
          <div
            data-testid="ws-kpi-revenue"
            data-sq="card"
            data-sq-border="solid"
            className="sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-[var(--card-pad,20px)] flex flex-col justify-between gap-[var(--s2,8px)] min-w-0"
          >
            <div className="t-cap text-[var(--text-3)]">
              {wtxt(language, 'Group Revenue', 'Chiffre d’affaires', 'إجمالي الإيرادات')}
            </div>
            <div className="text-[28px] sm:text-[34px] font-semibold tracking-[-0.035em] leading-[1.08] text-[var(--ink)] tabular-nums truncate">
              {fmtMoneyCentimes(totals.revenueCentimes, displayCurrency)}
            </div>
          </div>

          <div
            data-testid="ws-kpi-collections"
            data-sq="card"
            data-sq-border="solid"
            className="sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-[var(--card-pad,20px)] flex flex-col justify-between gap-[var(--s2,8px)] min-w-0"
          >
            <div className="t-cap text-[var(--text-3)]">
              {wtxt(language, 'Cash Collections', 'Encaissements', 'التحصيلات النقدية')}
            </div>
            <div className="flex flex-col gap-[var(--s1,4px)] min-w-0">
              <div className="text-[28px] sm:text-[34px] font-semibold tracking-[-0.035em] leading-[1.08] text-[var(--ink)] tabular-nums truncate">
                {fmtMoneyCentimes(totals.collectionsCentimes, displayCurrency)}
              </div>
              <div className="t-cap text-[var(--text-3)] tabular-nums">
                {collectionPctRounded}% {wtxt(language, 'collected', 'recouvré', 'محصل')}
              </div>
            </div>
          </div>

          <div
            data-testid="ws-kpi-margin"
            data-sq="card"
            data-sq-border="solid"
            className="sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-[var(--card-pad,20px)] flex flex-col justify-between gap-[var(--s2,8px)] min-w-0"
          >
            <div className="t-cap text-[var(--text-3)]">
              {wtxt(language, 'Operating Margin', 'Marge opérationnelle', 'هامش التشغيل')}
            </div>
            <div className="text-[28px] sm:text-[34px] font-semibold tracking-[-0.035em] leading-[1.08] text-[var(--ink)] tabular-nums truncate">
              {marginPctRounded.toFixed(1)}%
            </div>
          </div>
        </div>

        {/* Quiet secondary metrics cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-[var(--s4,16px)] t-small tabular-nums">
          <div
            data-testid="ws-kpi-receivables"
            data-sq="card"
            data-sq-border="solid"
            className="sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] px-[var(--s4,16px)] py-[var(--s3,12px)] flex items-baseline justify-between gap-2 min-w-0"
          >
            <span className="text-[var(--text-3)] truncate">
              {wtxt(language, 'Open Receivables', 'Créances clients', 'الذمم المدينة')}
            </span>
            <span className="font-semibold text-[var(--ink)] whitespace-nowrap">
              {fmtMoneyCentimes(totals.receivablesCentimes, displayCurrency)}
            </span>
          </div>

          <div
            data-testid="ws-kpi-expenses"
            data-sq="card"
            data-sq-border="solid"
            className="sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] px-[var(--s4,16px)] py-[var(--s3,12px)] flex items-baseline justify-between gap-2 min-w-0"
          >
            <span className="text-[var(--text-3)] truncate">
              {wtxt(language, 'Operating Expenses', 'Charges d’exploitation', 'مصاريف التشغيل')}
            </span>
            <span className="font-semibold text-[var(--ink)] whitespace-nowrap">
              {fmtMoneyCentimes(totals.expensesCentimes, displayCurrency)}
            </span>
          </div>

          <button
            type="button"
            data-testid="ws-kpi-attention"
            data-sq="card"
            data-sq-border="solid"
            onClick={() => onOpenTab('alerts')}
            className={`group/nav sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] px-[var(--s4,16px)] py-[var(--s3,12px)] flex items-center justify-between gap-2 hover:bg-[var(--hover)] transition-colors cursor-pointer min-w-0 ${WS_NAV_RING_CLS}`}
          >
            <span className={`inline-flex items-baseline gap-2 min-w-0 ${WS_NAV_TEXT_CLS}`}>
              <span className="text-[var(--text-3)] group-hover/nav:text-[var(--ink)] transition-colors truncate">
                {wtxt(language, 'Owner Attention', 'Points d’attention', 'تتطلب الانتباه')}
              </span>
              <span className="font-semibold text-[var(--ink)]">
                {openAlerts.length}
              </span>
              {totals.overdueTasksCount > 0 && (
                <span className="t-cap text-[var(--text-3)] group-hover/nav:text-[var(--ink)] transition-colors whitespace-nowrap">
                  · {totals.overdueTasksCount} {wtxt(language, 'overdue', 'en retard', 'متأخرة')}
                </span>
              )}
            </span>
            <WorkspaceNavArrow compact />
          </button>
        </div>
      </section>

      {/* Row 2: Calm Two-Column Core — Businesses & Branches | Aging & Needs Attention */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.55fr)_minmax(290px,1fr)] gap-10 xl:gap-12 items-start">
        {/* Left: Businesses & Branches */}
        <section data-workspace-scorecards-kinetic="true" className="space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
            <div className="min-w-0">
              <h2 className="t-pod font-semibold tracking-[-0.02em] text-[var(--ink)] truncate">
                {mode === 'M' || mode === 'G'
                  ? wtxt(language, 'Business Portfolio Scorecards', 'Tableaux de bord par activité', 'بطاقات أداء الأنشطة')
                  : wtxt(language, 'Business Scorecard', 'Tableau de bord de l’activité', 'بطاقة أداء النشاط')}
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {businessScorecards.length >= 3 && scorecardLayout === 'tree' && (
                <div className="relative hidden sm:block">
                  <Search
                    size={13}
                    strokeWidth={1.8}
                    aria-hidden="true"
                    className="absolute start-2.5 top-[9px] text-[var(--text-3)] pointer-events-none"
                  />
                  <input
                    type="text"
                    value={scorecardSearch}
                    onChange={(e) => setScorecardSearch(e.target.value)}
                    placeholder={wtxt(language, 'Filter businesses...', 'Filtrer activités...', 'تصفية الأنشطة...')}
                    className="w-[168px] h-8 ps-8 pe-2.5 rounded-lg bg-[var(--hover)] text-[var(--ink)] placeholder:text-[var(--text-3)] t-small border-0 focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  />
                </div>
              )}

              <LiveSegmentedControl
                size="sm"
                variant="neutral"
                aria-label={wtxt(language, 'Portfolio layout', 'Disposition portefeuille', 'طريقة العرض')}
                value={scorecardLayout}
                onValueChange={(v) => setScorecardLayout(v === 'table' ? 'table' : 'tree')}
                options={[
                  { value: 'tree', label: wtxt(language, 'Tree', 'Arbre', 'شجرة') },
                  { value: 'table', label: wtxt(language, 'Table', 'Tableau', 'جدول') },
                ]}
              />

              {(mode === 'B' || mode === 'G') && (
                <button
                  type="button"
                  onClick={() => onOpenTab('branches')}
                  className={`group/nav inline-flex items-center gap-1 h-8 px-1 t-small font-medium text-[var(--text-3)] hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${WS_NAV_RING_CLS}`}
                >
                  <span className={WS_NAV_TEXT_CLS}>
                    {wtxt(language, 'Compare', 'Comparer', 'مقارنة')}
                  </span>
                  <WorkspaceNavArrow />
                </button>
              )}
            </div>
          </div>

          {scorecardLayout === 'tree' ? (
            <div data-ws-tree="true" className="flex flex-col gap-[var(--s2,8px)]">
              {sortedScorecards.length === 0 ? (
                <div
                  data-sq="card"
                  data-sq-border="solid"
                  className="sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] py-10 px-4 text-center space-y-2"
                >
                  <p className="t-small text-[var(--text-2)]">
                    {wtxt(
                      language,
                      'No businesses match current filters',
                      'Aucun établissement dans ce périmètre',
                      'لا توجد منشآت في النطاق المحدد'
                    )}
                  </p>
                  {(scorecardHealthFilter !== 'all' || scorecardCurrencyFilter !== 'all' || scorecardSearch) && (
                    <button
                      type="button"
                      onClick={handleResetScorecardFilters}
                      className="t-small font-medium text-[var(--ink)] underline underline-offset-4 cursor-pointer"
                    >
                      {wtxt(language, 'Reset Filters', 'Réinitialiser', 'إعادة ضبط')}
                    </button>
                  )}
                </div>
              ) : (
                sortedScorecards.map((sc) => {
                  const bizBranches = branchesByBusiness.get(sc.businessId) || [];
                  const isExpanded = treeExpandedIds.has(sc.businessId);
                  const isCurrentBiz = activeBusinessId === sc.businessId && !activeBranchId;
                  const issueCount = sc.openAlertsCount + sc.overdueTasksCount;

                  return (
                    <div key={sc.businessId} className="flex flex-col gap-[var(--s2,8px)]">
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        data-sq="row"
                        data-sq-border="solid"
                        onClick={(e) => {
                          if ((e.target as HTMLElement).closest('button')) return;
                          toggleTreeExpand(sc.businessId);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleTreeExpand(sc.businessId);
                          }
                        }}
                        className="group sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-css-row)] px-[var(--s4,16px)] py-[var(--s3,12px)] hover:bg-[var(--hover)] transition-colors cursor-pointer flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <span className="mt-0.5 text-[var(--text-3)] group-hover:text-[var(--ink)] transition-colors shrink-0">
                            {isExpanded ? (
                              <ChevronDown size={15} strokeWidth={1.8} aria-hidden="true" />
                            ) : (
                              <ChevronRight size={15} strokeWidth={1.8} aria-hidden="true" className="rtl:rotate-180" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-baseline gap-x-2">
                              <span className="t-label font-semibold text-[var(--ink)] truncate">
                                {sc.businessName}
                              </span>
                              {isCurrentBiz && businessScorecards.length > 1 && (
                                <span className="t-cap text-[var(--text-3)]">
                                  {wtxt(language, 'Current', 'Actuel', 'الحالي')}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 t-cap text-[var(--text-3)] tabular-nums">
                              {(bizBranches.length || sc.branchCount) > 1 && (
                                <>
                                  <span>
                                    {bizBranches.length || sc.branchCount}{' '}
                                    {wtxt(language, 'sites', 'sites', 'مواقع')}
                                  </span>
                                  <span>·</span>
                                </>
                              )}
                              <span>
                                {sc.marginPct.toFixed(1)}% {wtxt(language, 'margin', 'marge', 'هامش')}
                              </span>
                              {issueCount > 0 && (
                                <>
                                  <span>·</span>
                                  <span className="text-[var(--ink)] font-medium">
                                    {issueCount} {wtxt(language, 'to review', 'à revoir', 'للمراجعة')}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-3 ps-6 sm:ps-0 shrink-0">
                          <div className="text-end tabular-nums">
                            <div className="t-label font-semibold text-[var(--ink)]">
                              {fmtMoneyCentimes(sc.revenueNormalizedCentimes, displayCurrency)}
                            </div>
                            <div className="t-cap text-[var(--text-3)]">
                              {sc.collectionEfficiencyPct.toFixed(0)}% {wtxt(language, 'collected', 'recouvré', 'محصل')}
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onInspectItem({
                                  items: scorecardInspectorItems,
                                  activeId: sc.businessId,
                                  opener: e.currentTarget,
                                });
                              }}
                              className="h-7 px-2 rounded-lg t-cap font-medium text-[var(--text-2)] hover:text-[var(--ink)] hover:bg-[var(--chip)] transition-colors cursor-pointer"
                            >
                              {wtxt(language, 'Inspect', 'Détails', 'معاينة')}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDrilldown(sc.businessId, undefined, 'home', sc.businessName);
                              }}
                              title={wtxt(language, 'Open Business', 'Ouvrir', 'فتح')}
                              aria-label={`${wtxt(language, 'Open', 'Ouvrir', 'فتح')} ${sc.businessName}`}
                              className={`group/nav w-7 h-7 rounded-full inline-flex items-center justify-center text-[var(--text-3)] border border-transparent hover:text-[var(--ink)] hover:bg-[var(--card)] hover:border-[var(--line)] transition-all duration-200 cursor-pointer ${WS_NAV_RING_CLS}`}
                            >
                              <ArrowUpRight
                                size={15}
                                strokeWidth={2}
                                aria-hidden="true"
                                className="transition-transform duration-200 ease-out group-hover/nav:translate-x-[1.5px] group-hover/nav:-translate-y-[1.5px] rtl:scale-x-[-1] rtl:group-hover/nav:-translate-x-[1.5px]"
                              />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Inline Expanded Nested Branches */}
                      <AnimatePresence initial={false}>
                        {isExpanded && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: Motion.isReduced || Motion.isInstant ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
                            className="overflow-hidden"
                          >
                            <div className="ps-7 sm:ps-9 pe-2 pb-2.5 pt-0.5 space-y-0.5">
                              {bizBranches.length === 0 ? (
                                <div className="px-2.5 py-2 t-cap text-[var(--text-3)]">
                                  {wtxt(language, 'No branches yet in this scope.', 'Aucun site dans ce périmètre.', 'لا توجد فروع في هذا النطاق.')}
                                </div>
                              ) : (
                                bizBranches.map((br) => {
                                  const isCurrentBr = activeBranchId === br.branchId;
                                  const st = br.operationalStatus || 'active';
                                  const stLabel =
                                    st === 'paused'
                                      ? wtxt(language, 'Paused', 'Pause', 'متوقف')
                                      : st === 'ramping'
                                      ? wtxt(language, 'Ramping', 'Montée', 'افتتاح')
                                      : wtxt(language, 'Active', 'Actif', 'نشط');

                                  return (
                                    <div
                                      key={br.branchId}
                                      role="button"
                                      tabIndex={0}
                                      onClick={(e) => {
                                        if ((e.target as HTMLElement).closest('button')) return;
                                        onInspectItem({
                                          items: branchInspectorItems,
                                          activeId: br.branchId,
                                          opener: e.currentTarget,
                                        });
                                      }}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          onInspectItem({
                                            items: branchInspectorItems,
                                            activeId: br.branchId,
                                            opener: e.currentTarget,
                                          });
                                        }
                                      }}
                                      data-sq="row"
                                      data-sq-border="solid"
                                      className="group/br bg-[var(--card)] [--sq-stroke:var(--sq-css-row)] px-[var(--s3,12px)] py-[var(--s2,8px)] hover:bg-[var(--hover)] transition-colors cursor-pointer flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-baseline gap-x-2">
                                          <span className="t-small font-medium text-[var(--ink)] truncate">
                                            {br.branchName}
                                          </span>
                                          {isCurrentBr && bizBranches.length > 1 && (
                                            <span className="t-cap text-[var(--text-3)]">
                                              {wtxt(language, 'Current', 'Actuel', 'الحالي')}
                                            </span>
                                          )}
                                        </div>
                                        <div className="t-cap text-[var(--text-3)] tabular-nums flex flex-wrap items-center gap-x-1.5">
                                          {st !== 'active' && (
                                            <>
                                              <span
                                                className={
                                                  st === 'paused'
                                                    ? 'text-[var(--ink)] font-medium'
                                                    : 'text-[var(--text-3)]'
                                                }
                                              >
                                                {stLabel}
                                              </span>
                                              <span>·</span>
                                            </>
                                          )}
                                          <span>{br.marginPct.toFixed(1)}% {wtxt(language, 'margin', 'marge', 'هامش')}</span>
                                          {br.auditScore != null && (
                                            <>
                                              <span>·</span>
                                              <span>{br.auditScore}/100</span>
                                            </>
                                          )}
                                        </div>
                                      </div>

                                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                                        <span className="t-small font-medium text-[var(--ink)] tabular-nums">
                                          {fmtMoneyCentimes(br.revenueCentimes, br.currency)}
                                        </span>

                                        <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover/br:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                                          {isOwnerOrExecutive && onEditBranch && (
                                            <button
                                              type="button"
                                              title={wtxt(language, 'Edit branch', 'Modifier', 'تعديل')}
                                              aria-label={`${wtxt(language, 'Edit', 'Modifier', 'تعديل')} ${br.branchName}`}
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                onEditBranch(br.businessId, br.branchId);
                                              }}
                                              className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-[var(--text-3)] hover:text-[var(--ink)] hover:bg-[var(--chip)] transition-colors cursor-pointer"
                                            >
                                              <Edit3 size={13} strokeWidth={1.8} aria-hidden="true" />
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              onDrilldown(
                                                br.businessId,
                                                br.branchId,
                                                'home',
                                                `${br.businessName} · ${br.branchName}`
                                              );
                                            }}
                                            className={`group/nav h-7 px-1 t-cap font-medium text-[var(--text-2)] hover:text-[var(--ink)] inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${WS_NAV_RING_CLS}`}
                                          >
                                            <span className={WS_NAV_TEXT_CLS}>
                                              {wtxt(language, 'Open site', 'Ouvrir', 'فتح')}
                                            </span>
                                            <WorkspaceNavArrow compact />
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })
                              )}

                              {isOwnerOrExecutive && (
                                <button
                                  type="button"
                                  onClick={() => onAddBranch(sc.businessId)}
                                  className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg t-cap font-medium text-[var(--text-3)] hover:text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer"
                                >
                                  <Plus size={13} strokeWidth={2} aria-hidden="true" />
                                  {wtxt(language, 'Add branch', 'Ajouter une succursale', 'إضافة فرع')}
                                </button>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })
              )}
            </div>
          ) : (
            <ScreenPod>
              <ScreenCollectionToolbar
                title={wtxt(language, 'Compare Activities', 'Comparer les activités', 'مقارنة الأنشطة')}
                liveRegionText={`${sortedScorecards.length} ${wtxt(language, 'activities', 'activités', 'أنشطة')}`}
                language={language}
                searchQuery={scorecardSearch}
                onSearchChange={setScorecardSearch}
                searchPlaceholder={wtxt(
                  language,
                  'Search business, sector or currency...',
                  'Rechercher activité, secteur, devise...',
                  'بحث عن نشاط أو قطاع...'
                )}
                statusOptions={[
                  { value: 'all', label: wtxt(language, 'All', 'Tous', 'الكل'), count: businessScorecards.length },
                  {
                    value: 'healthy',
                    label: wtxt(language, 'On Track', 'Conformes', 'منتظم'),
                    count: healthyScorecardsCount,
                  },
                  {
                    value: 'attention',
                    label: wtxt(language, 'Attention', 'À suivre', 'تنبيه'),
                    count: attentionScorecardsCount,
                  },
                ]}
                statusValue={scorecardHealthFilter}
                onStatusChange={(v) => setScorecardHealthFilter(v as 'all' | 'healthy' | 'attention')}
                hasActiveAdvancedFilters={scorecardCurrencyFilter !== 'all'}
                activeFiltersCount={scorecardCurrencyFilter !== 'all' ? 1 : 0}
                isFilterModalOpen={isScorecardFilterOpen}
                filterButtonRef={scorecardFilterBtnRef}
                onToggleFilterModal={() => setIsScorecardFilterOpen((p) => !p)}
                viewMode={scorecardView}
                onViewModeChange={(m) => setScorecardView(m === 'grid' ? 'grid' : 'list')}
                onViewTransitionSettle={scorecardTransition.notifySettled}
                activeChips={scorecardActiveChips}
                onResetAllFilters={handleResetScorecardFilters}
              />

              <TabTransitionPanel
                isSwitching={scorecardTransition.isSwitching}
                revealKey={scorecardTransition.revealKey}
                skeleton={
                  <VerticalTabSkeleton
                    preset={scorecardView === 'grid' ? 'collection_grid' : 'collection_table'}
                  />
                }
              >
                <KineticCollectionStage<WorkspaceBusinessScorecardRow>
                  items={sortedScorecards}
                  keyExtractor={(sc) => sc.businessId}
                  columns={scorecardColumns}
                  getRowData={getScorecardRowData}
                  viewMode={displayScorecardMode}
                  filterKey={`${scorecardHealthFilter}|${scorecardCurrencyFilter}|${deferredScorecardSearch}`}
                  expandedIds={scorecardExpandedIds}
                  selectedIds={scorecardSelectedIds}
                  openItemId={openItemId}
                  sortBy={scorecardSortBy}
                  sortDir={scorecardSortDir}
                  language={language}
                  ariaLabel={wtxt(
                    language,
                    'Business portfolio scorecards',
                    'Tableaux de bord par activité',
                    'بطاقات أداء الأنشطة'
                  )}
                  emptyState={{
                    variant: 'island',
                    tone: 'neutral',
                    icon: <EMPTY_STATE_ICONS.Funnel />,
                    title: wtxt(
                      language,
                      'No businesses match current filters',
                      'Aucun établissement dans ce périmètre',
                      'لا توجد منشآت في النطاق المحدد'
                    ),
                    primaryAction:
                      scorecardHealthFilter !== 'all' ||
                      scorecardCurrencyFilter !== 'all' ||
                      scorecardSearch
                        ? {
                            label: wtxt(language, 'Reset Filters', 'Réinitialiser', 'إعادة ضبط'),
                            onClick: handleResetScorecardFilters,
                          }
                        : undefined,
                  }}
                  onPruneSelection={handlePruneScorecardSelection}
                  onToggleSelectAll={handleToggleSelectAllScorecards}
                  onToggleSort={handleToggleScorecardSort}
                  onSelectRow={handleSelectScorecardRow}
                  onToggleExpand={handleToggleScorecardExpand}
                  onOpenDetails={handleOpenScorecardInspector}
                  getFanActions={getScorecardFanActions}
                  getDetailActions={getScorecardDetailActions}
                />
              </TabTransitionPanel>
            </ScreenPod>
          )}

          <KineticFilterModal
            isOpen={isScorecardFilterOpen}
            onClose={() => setIsScorecardFilterOpen(false)}
            triggerRef={scorecardFilterBtnRef}
            language={language}
            displayCount={sortedScorecards.length}
            entityPluralLabel={wtxt(language, 'activities', 'activités', 'أنشطة')}
            hasActiveFilters={scorecardHealthFilter !== 'all' || scorecardCurrencyFilter !== 'all'}
            onResetFilters={handleResetScorecardFilters}
            sections={scorecardFilterSections}
          />

          <KineticFloatingBulkBar
            selectedCount={scorecardSelectedIds.size}
            language={language}
            onExport={() => handleExportScorecardsCsv(true)}
            onClear={() => setScorecardSelectedIds(new Set())}
          />
        </section>

        {/* Right: Receivables Aging + Needs Attention */}
        <aside className="flex flex-col gap-6 sm:gap-8 min-w-0">
          {agingSummary && (
            <section
              aria-label={wtxt(
                language,
                'Receivables Aging Balance',
                'Balance âgée des créances',
                'أعمار الذمم المدينة'
              )}
              className="space-y-3"
            >
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <h2 className="t-pod font-semibold tracking-[-0.02em] text-[var(--ink)] truncate">
                  {wtxt(language, 'Receivables Aging', 'Balance âgée', 'أعمار الذمم')}
                </h2>
                <button
                  type="button"
                  onClick={() => onOpenTab('finance')}
                  className={`group/nav inline-flex items-center gap-1 t-small font-medium text-[var(--text-3)] hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${WS_NAV_RING_CLS}`}
                >
                  <span className={WS_NAV_TEXT_CLS}>
                    {wtxt(language, 'View details', 'Voir le détail', 'عرض التفاصيل')}
                  </span>
                  <WorkspaceNavArrow />
                </button>
              </div>

              <div
                data-sq="card"
                data-sq-border="solid"
                className="sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-[var(--card-pad,20px)] flex flex-col gap-[var(--s3,12px)] t-small tabular-nums"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[var(--text-3)]">
                    {wtxt(language, '0–30 days', '0–30 jours', '0–30 يوم')}
                  </span>
                  <span className="text-[var(--ink)] font-medium">
                    {fmtMoneyCentimes(agingSummary.currentCentimes, displayCurrency)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[var(--text-3)]">
                    {wtxt(language, '31–60 days', '31–60 jours', '31–60 يوم')}
                  </span>
                  <span className="text-[var(--ink)] font-medium">
                    {fmtMoneyCentimes(agingSummary.d30Centimes, displayCurrency)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[var(--text-3)]">
                    {wtxt(language, '61–90 days', '61–90 jours', '61–90 يوم')}
                  </span>
                  <span className="text-[var(--ink)] font-medium">
                    {fmtMoneyCentimes(agingSummary.d60Centimes, displayCurrency)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className={agingSummary.d90Centimes > 0 ? 'text-[var(--ink)] font-medium' : 'text-[var(--text-3)]'}>
                    {wtxt(language, '>90 days', '>90 jours', '+90 يوم')}
                  </span>
                  <span className={agingSummary.d90Centimes > 0 ? 'text-[var(--ink)] font-semibold' : 'text-[var(--ink)] font-medium'}>
                    {fmtMoneyCentimes(agingSummary.d90Centimes, displayCurrency)}
                  </span>
                </div>
              </div>
            </section>
          )}

          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 px-0.5">
              <h2 className="t-pod font-semibold tracking-[-0.02em] text-[var(--ink)]">
                {wtxt(language, 'Needs Attention', 'À surveiller', 'يتطلب المتابعة')}
              </h2>

              <div className="flex items-center gap-3.5 t-small text-[var(--text-3)]">
                <button
                  type="button"
                  onClick={() => onOpenTab('alerts')}
                  className={`group/nav inline-flex items-center gap-0.5 hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap ${WS_NAV_RING_CLS}`}
                >
                  <span className={WS_NAV_TEXT_CLS}>
                    {wtxt(language, 'Alerts', 'Alertes', 'التنبيهات')}
                  </span>
                  <WorkspaceNavArrow compact />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTab('tasks')}
                  className={`group/nav inline-flex items-center gap-0.5 hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap ${WS_NAV_RING_CLS}`}
                >
                  <span className={WS_NAV_TEXT_CLS}>
                    {wtxt(language, 'Tasks', 'Tâches', 'المهام')}
                  </span>
                  <WorkspaceNavArrow compact />
                </button>
              </div>
            </div>

            {attentionFeed.length === 0 ? (
              <div
                data-sq="card"
                data-sq-border="solid"
                className="sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-[var(--card-pad,20px)]"
              >
                <p className="t-small text-[var(--text-3)]">
                  {wtxt(language, 'All clear', 'Tout est calme', 'الوضع مستقر')}
                </p>
              </div>
            ) : (
              <div
                data-ws-attention-feed="true"
                className="flex flex-col gap-[var(--s2,8px)]"
              >
                {attentionFeed.map((entry) => {
                  const isOpen = openItemId === entry.rawId;
                  return (
                    <div
                      key={entry.id}
                      role="button"
                      tabIndex={0}
                      data-sq="row"
                      data-sq-border="solid"
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest('button')) return;
                        if (entry.kind === 'alert') {
                          onInspectItem({
                            items: alertInspectorItems,
                            activeId: entry.alert.id,
                            opener: e.currentTarget,
                          });
                        } else {
                          onInspectItem({
                            items: taskInspectorItems,
                            activeId: entry.task.id,
                            opener: e.currentTarget,
                          });
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (entry.kind === 'alert') {
                            onInspectItem({
                              items: alertInspectorItems,
                              activeId: entry.alert.id,
                              opener: e.currentTarget,
                            });
                          } else {
                            onInspectItem({
                              items: taskInspectorItems,
                              activeId: entry.task.id,
                              opener: e.currentTarget,
                            });
                          }
                        }
                      }}
                      className={`group sq-elev-card [--sq-stroke:var(--sq-css-row)] px-[var(--s4,16px)] py-[var(--s3,12px)] cursor-pointer transition-colors flex flex-col gap-1.5 ${
                        isOpen ? 'bg-[var(--hover)]' : 'bg-[var(--card)] hover:bg-[var(--hover)]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="t-small font-medium text-[var(--ink)] truncate">
                          {entry.title}
                        </div>
                        <div className="mt-0.5 t-cap text-[var(--text-3)] flex flex-wrap items-center gap-x-1.5 tabular-nums">
                          {entry.branchName && (
                            <>
                              <span>{entry.branchName}</span>
                              <span>·</span>
                            </>
                          )}
                          <span className={entry.isUrgent ? 'text-[var(--ink)] font-medium' : ''}>
                            {entry.severityLabel}
                          </span>
                          {entry.metaDetail && (
                            <>
                              <span>·</span>
                              <span className="truncate max-w-[160px]">{entry.metaDetail}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
                        {entry.kind === 'alert' && onUpdateAlertStatus && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateAlertStatus(entry.alert.id, 'snoozed', 'Snoozed from Overview');
                              }}
                              className="h-6 px-2 rounded-lg t-cap text-[var(--text-3)] hover:text-[var(--ink)] hover:bg-[var(--chip)] transition-colors cursor-pointer"
                            >
                              {wtxt(language, 'Snooze', 'Reporter', 'تأجيل')}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateAlertStatus(entry.alert.id, 'resolved', 'Resolved from Overview');
                              }}
                              className="h-6 px-2 rounded-lg t-cap font-medium text-[var(--ink)] hover:bg-[var(--chip)] transition-colors cursor-pointer"
                            >
                              {wtxt(language, 'Resolve', 'Résoudre', 'حل')}
                            </button>
                          </>
                        )}
                        {entry.kind === 'task' && onToggleTaskDone && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleTaskDone(entry.task);
                            }}
                            className="h-6 px-2 rounded-lg t-cap font-medium text-[var(--ink)] hover:bg-[var(--chip)] transition-colors cursor-pointer"
                          >
                            {wtxt(language, 'Done', 'Terminé', 'إنجاز')}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (entry.kind === 'alert') {
                              onDrilldown(entry.alert.businessId, entry.alert.branchId, 'home', entry.alert.title);
                            } else {
                              const taskCat =
                                businessScorecards.find((b) => b.businessId === entry.task.businessId)?.category ||
                                'membership_session';
                              onDrilldown(
                                entry.task.businessId,
                                entry.task.branchId || undefined,
                                resolveWorkspaceDrilldownScreen(taskCat, 'task'),
                                entry.task.title
                              );
                            }
                          }}
                          className={`group/nav h-6 px-1 t-cap font-medium text-[var(--text-2)] hover:text-[var(--ink)] inline-flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap ${WS_NAV_RING_CLS}`}
                        >
                          <span className={WS_NAV_TEXT_CLS}>
                            {wtxt(language, 'Open site', 'Ouvrir', 'فتح')}
                          </span>
                          <WorkspaceNavArrow compact />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </div>

      {/* Row 3: Quiet Operations Pulse — clickable text summary strip */}
      {opsSummary && (
        <section
          aria-label={wtxt(
            language,
            'Cross-tab operational KPIs',
            'Indicateurs opérationnels consolidés',
            'مؤشرات الأقسام الموحدة'
          )}
          data-sq="card"
          data-sq-border="solid"
          className="sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] px-[var(--card-pad,20px)] py-[var(--s4,16px)] flex flex-wrap items-center gap-x-6 gap-y-3 t-small tabular-nums text-[var(--text-3)]"
        >
          <button
            type="button"
            onClick={() => onOpenTab('branches')}
            className={`group/nav inline-flex items-center gap-0.5 hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap ${WS_NAV_RING_CLS}`}
          >
            <span className={WS_NAV_TEXT_CLS}>
              {wtxt(language, 'Branches', 'Succursales', 'الفروع')}{' '}
              <span className="font-medium text-[var(--ink)]">
                {opsSummary.activeBranchesCount}/{opsSummary.totalBranchesCount}
              </span>
            </span>
            <WorkspaceNavArrow compact />
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('customers')}
            className={`group/nav inline-flex items-center gap-0.5 hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap ${WS_NAV_RING_CLS}`}
          >
            <span className={WS_NAV_TEXT_CLS}>
              {wtxt(language, 'Customers', 'Clients', 'العملاء')}{' '}
              <span className="font-medium text-[var(--ink)]">{opsSummary.customersCount}</span>
            </span>
            <WorkspaceNavArrow compact />
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('sales')}
            className={`group/nav inline-flex items-center gap-0.5 hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap ${WS_NAV_RING_CLS}`}
          >
            <span className={WS_NAV_TEXT_CLS}>
              {wtxt(language, 'Sales', 'Ventes', 'المبيعات')}{' '}
              <span className="font-medium text-[var(--ink)]">{opsSummary.salesDocsCount}</span>
            </span>
            <WorkspaceNavArrow compact />
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('stock')}
            className={`group/nav inline-flex items-center gap-0.5 hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap ${WS_NAV_RING_CLS}`}
          >
            <span className={WS_NAV_TEXT_CLS}>
              {wtxt(language, 'Inventory', 'Stocks', 'المخزون')}{' '}
              <span className="font-medium text-[var(--ink)]">
                {fmtMoneyCentimes(opsSummary.stockValuationCentimes, displayCurrency)}
              </span>
              {opsSummary.lowStockCount > 0 && (
                <span className="text-[var(--ink)] font-medium">
                  {' '}· {opsSummary.lowStockCount} {wtxt(language, 'low', 'bas', 'ناقص')}
                </span>
              )}
            </span>
            <WorkspaceNavArrow compact />
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('staff')}
            className={`group/nav inline-flex items-center gap-0.5 hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap ${WS_NAV_RING_CLS}`}
          >
            <span className={WS_NAV_TEXT_CLS}>
              {wtxt(language, 'Team', 'Équipes', 'الفريق')}{' '}
              <span className="font-medium text-[var(--ink)]">
                {opsSummary.activeStaffCount}/{opsSummary.totalStaffCount}
              </span>
            </span>
            <WorkspaceNavArrow compact />
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('tasks')}
            className={`group/nav inline-flex items-center gap-0.5 hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap ${WS_NAV_RING_CLS}`}
          >
            <span className={WS_NAV_TEXT_CLS}>
              {wtxt(language, 'Tasks', 'Tâches', 'المهام')}{' '}
              <span className="font-medium text-[var(--ink)]">{opsSummary.openTasksCount}</span>
              {opsSummary.overdueTasksCount > 0 && (
                <span className="text-[var(--ink)] font-medium">
                  {' '}· {opsSummary.overdueTasksCount} {wtxt(language, 'overdue', 'en retard', 'متأخرة')}
                </span>
              )}
            </span>
            <WorkspaceNavArrow compact />
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('marketing')}
            className={`group/nav inline-flex items-center gap-0.5 hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap ${WS_NAV_RING_CLS}`}
          >
            <span className={WS_NAV_TEXT_CLS}>
              {wtxt(language, 'Leads', 'Prospects', 'المحتملون')}{' '}
              <span className="font-medium text-[var(--ink)]">{opsSummary.leadsCount}</span>
              {opsSummary.wonLeadsCount > 0 && (
                <span>
                  {' '}· {opsSummary.wonLeadsCount} {wtxt(language, 'won', 'convertis', 'محولون')}
                </span>
              )}
            </span>
            <WorkspaceNavArrow compact />
          </button>

          <button
            type="button"
            onClick={() => onOpenTab('goals')}
            className={`group/nav inline-flex items-center gap-0.5 hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap ${WS_NAV_RING_CLS}`}
          >
            <span className={WS_NAV_TEXT_CLS}>
              {wtxt(language, 'Goals', 'Objectifs', 'الأهداف')}{' '}
              <span className="font-medium text-[var(--ink)]">{opsSummary.avgGoalProgressPct}%</span>
              <span>
                {' '}({opsSummary.goalsCount})
              </span>
            </span>
            <WorkspaceNavArrow compact />
          </button>
        </section>
      )}
    </div>
  );
});

WorkspaceOverviewTab.displayName = 'WorkspaceOverviewTab';

export interface WorkspaceBranchesTabProps {
  language: SupportedLanguage;
  branchRows: WorkspaceBranchMetricsRow[];
  businesses: Business[];
  branches: Branch[];
  isOwnerOrExecutive: boolean;
  openItemId?: string | null;
  onInspectItem: (req: WorkspaceInspectRequest) => void;
  onDrilldown: (businessId: string, branchId: string, screen: string, contextTitle?: string) => void;
  onOpenLifecycleModal: (params: {
    mode: 'create_branch' | 'edit_branch' | 'delete_or_archive' | 'restore_archived';
    businessId?: string;
    branchId?: string;
    entityType?: 'business' | 'branch';
  }) => void;
}

export const WorkspaceBranchesTab: React.FC<WorkspaceBranchesTabProps> = ({
  language,
  branchRows,
  businesses,
  isOwnerOrExecutive,
  openItemId,
  onInspectItem,
  onDrilldown,
  onOpenLifecycleModal,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'ramping' | 'paused' | 'attention'>('all');
  const [businessFilter, setBusinessFilter] = useState<string>('all');
  const [workweekFilter, setWorkweekFilter] = useState<'all' | 'sat_thu' | 'mon_fri'>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'live_state' | 'snapshot_cache'>('all');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [sortBy, setSortBy] = useState<string>('revenue');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const filterButtonRef = useRef<HTMLButtonElement | null>(null);

  const viewTransition = useTabTransition(viewMode, {
    kind: 'segmented',
    preserveLayoutBetween: COLLECTION_MORPH_MODES,
  });
  const displayViewMode = (viewTransition.settledTab === 'grid' ? 'grid' : 'list') as 'list' | 'grid';

  const activeBranchesCount = useMemo(
    () => branchRows.filter((r) => r.operationalStatus !== 'ramping' && r.operationalStatus !== 'paused').length,
    [branchRows]
  );
  const totalRevenueDzd = useMemo(
    () => Math.round(centimesToDzd(branchRows.reduce((sum, r) => sum + r.revenueCentimes, 0))),
    [branchRows]
  );
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return branchRows.filter((r) => {
      const st = r.operationalStatus || 'active';
      if (statusFilter === 'active' && st !== 'active') return false;
      if (statusFilter === 'ramping' && st !== 'ramping') return false;
      if (statusFilter === 'paused' && st !== 'paused') return false;
      if (statusFilter === 'attention' && st === 'active') return false;
      if (businessFilter !== 'all' && r.businessId !== businessFilter) return false;
      if (workweekFilter !== 'all' && r.workweekMode !== workweekFilter) return false;
      if (sourceFilter !== 'all' && r.dataSource !== sourceFilter) return false;
      if (q) {
        const hay = `${r.branchName} ${r.businessName} ${r.branchCode || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [branchRows, searchQuery, statusFilter, businessFilter, workweekFilter, sourceFilter]);

  const sortedRows = useMemo(() => {
    const list = [...filteredRows];
    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'branch') cmp = a.branchName.localeCompare(b.branchName);
      else if (sortBy === 'business') cmp = a.businessName.localeCompare(b.businessName);
      else if (sortBy === 'status') cmp = (a.operationalStatus || 'active').localeCompare(b.operationalStatus || 'active');
      else if (sortBy === 'audit') cmp = (a.auditScore ?? -1) - (b.auditScore ?? -1);
      else cmp = a.revenueCentimes - b.revenueCentimes;
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [filteredRows, sortBy, sortDir]);

  const handleToggleSort = useCallback(
    (colKey: string) => {
      if (sortBy === colKey) {
        setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      } else {
        setSortBy(colKey);
        setSortDir(colKey === 'branch' || colKey === 'business' ? 'asc' : 'desc');
      }
    },
    [sortBy]
  );

  const handleToggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      if (prev.size === sortedRows.length && sortedRows.length > 0) return new Set();
      return new Set(sortedRows.map((r) => r.branchId));
    });
  }, [sortedRows]);

  const handleSelectRow = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleToggleExpand = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handlePruneSelection = useCallback((hiddenIds: string[]) => {
    if (hiddenIds.length === 0) return;
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const id of hiddenIds) {
        if (next.delete(id)) changed = true;
      }
      return changed ? next : prev;
    });
  }, []);

  const handleResetAllFilters = useCallback(() => {
    setSearchQuery('');
    setStatusFilter('all');
    setBusinessFilter('all');
    setWorkweekFilter('all');
    setSourceFilter('all');
  }, []);

  const handleExportCsv = useCallback(
    (onlySelected = false) => {
      const sourceList = onlySelected
        ? sortedRows.filter((r) => selectedIds.has(r.branchId))
        : sortedRows;
      downloadCsvSafe(
        `atrium-workspace-branches-${new Date().toISOString().slice(0, 10)}.csv`,
        [
          wtxt(language, 'Branch', 'Succursale', 'الفرع'),
          wtxt(language, 'Business', 'Établissement', 'المنشأة'),
          wtxt(language, 'Status', 'Statut', 'الحالة'),
          wtxt(language, 'Revenue', 'Revenu', 'الإيراد'),
          wtxt(language, 'Margin %', 'Marge %', 'الهامش %'),
          wtxt(language, 'Audit Score', 'Score Audit', 'التدقيق'),
        ],
        sourceList.map((r) => [
          r.branchName,
          r.businessName,
          r.operationalStatus || 'active',
          fmtMoneyCentimes(r.revenueCentimes, r.currency),
          `${r.marginPct.toFixed(1)}%`,
          r.auditScore != null ? `${r.auditScore}/100` : '—',
        ])
      );
      showToast({
        type: 'success',
        title: wtxt(language, 'Branches exported', 'Succursales exportées', 'تم تصدير الفروع'),
        message: `${sourceList.length}`,
      });
    },
    [sortedRows, selectedIds, language]
  );

  const hasActiveAdvancedFilters =
    businessFilter !== 'all' || workweekFilter !== 'all' || sourceFilter !== 'all';
  const activeFiltersCount =
    (businessFilter !== 'all' ? 1 : 0) +
    (workweekFilter !== 'all' ? 1 : 0) +
    (sourceFilter !== 'all' ? 1 : 0);

  const activeChips = useMemo<ActiveFilterChip[]>(() => {
    const chips: ActiveFilterChip[] = [];
    if (businessFilter !== 'all') {
      const bizName =
        businesses.find((b) => b.id === businessFilter)?.displayName ||
        businesses.find((b) => b.id === businessFilter)?.name ||
        businessFilter;
      chips.push({
        key: 'business',
        label: bizName,
        onRemove: () => setBusinessFilter('all'),
      });
    }
    if (workweekFilter !== 'all') {
      chips.push({
        key: 'workweek',
        label:
          workweekFilter === 'sat_thu'
            ? wtxt(language, 'Sat–Thu', 'Sam–Jeu', 'السبت-الخميس')
            : wtxt(language, 'Mon–Fri', 'Lun–Ven', 'الإثنين-الجمعة'),
        onRemove: () => setWorkweekFilter('all'),
      });
    }
    if (sourceFilter !== 'all') {
      chips.push({
        key: 'source',
        label:
          sourceFilter === 'snapshot_cache'
            ? wtxt(language, 'Cached Snapshot', 'Cache', 'مخزن مؤقتاً')
            : wtxt(language, 'Live State', 'En direct', 'بيانات حية'),
        onRemove: () => setSourceFilter('all'),
      });
    }
    return chips;
  }, [businessFilter, workweekFilter, sourceFilter, businesses, language]);

  const filterSections = useMemo<KineticFilterSection[]>(() => {
    const sections: KineticFilterSection[] = [];
    if (businesses.length > 1) {
      sections.push({
        id: 'business',
        label: wtxt(language, 'Business Scope', 'Établissement', 'المنشأة'),
        value: businessFilter,
        onChange: setBusinessFilter,
        resetValue: 'all',
        kind: 'tiles',
        options: [
          {
            value: 'all',
            label: wtxt(language, 'All businesses', 'Tous les commerces', 'كل المنشآت'),
            count: branchRows.length,
          },
          ...businesses.map((b) => ({
            value: b.id,
            label: b.displayName || b.name,
            count: branchRows.filter((r) => r.businessId === b.id).length,
          })),
        ],
      });
    }
    sections.push(
      {
        id: 'workweek',
        label: wtxt(language, 'Workweek Rhythm', 'Semaine de travail', 'أيام العمل'),
        value: workweekFilter,
        onChange: (val) => setWorkweekFilter(val as 'all' | 'sat_thu' | 'mon_fri'),
        resetValue: 'all',
        kind: 'segmented',
        options: [
          { value: 'all', label: wtxt(language, 'All', 'Tous', 'الكل') },
          { value: 'sat_thu', label: wtxt(language, 'Sat–Thu', 'Sam–Jeu', 'السبت-الخميس') },
          { value: 'mon_fri', label: wtxt(language, 'Mon–Fri', 'Lun–Ven', 'الإثنين-الجمعة') },
        ],
      },
      {
        id: 'source',
        label: wtxt(language, 'Data Source', 'Source de données', 'مصدر البيانات'),
        value: sourceFilter,
        onChange: (val) => setSourceFilter(val as 'all' | 'live_state' | 'snapshot_cache'),
        resetValue: 'all',
        kind: 'segmented',
        options: [
          { value: 'all', label: wtxt(language, 'All', 'Toutes', 'الكل') },
          { value: 'live_state', label: wtxt(language, 'Live', 'Direct', 'مباشر') },
          { value: 'snapshot_cache', label: wtxt(language, 'Cached', 'Cache', 'مخزن') },
        ],
      }
    );
    return sections;
  }, [businesses, businessFilter, workweekFilter, sourceFilter, branchRows, language]);

  const columns = useMemo<KineticColumnHeader[]>(
    () => [
      { key: 'branch', label: wtxt(language, 'Branch', 'Succursale', 'الفرع'), sortable: true },
      { key: 'status', label: wtxt(language, 'Status', 'Statut', 'الحالة'), sortable: true },
      { key: 'revenue', label: wtxt(language, 'Revenue & Margin', 'CA & Marge', 'الإيراد والهامش'), sortable: true },
    ],
    [language]
  );

  const getRowData = useCallback(
    (row: WorkspaceBranchMetricsRow): KineticRowData => {
      const capLabel = getCategoryCapacityMeta(row.category, language).label;
      const statusLabel =
        row.operationalStatus === 'ramping'
          ? wtxt(language, 'Ramping up', 'Montée', 'افتتاح جديد')
          : row.operationalStatus === 'paused'
          ? wtxt(language, 'Paused', 'Pause', 'متوقف')
          : wtxt(language, 'Active', 'Actif', 'نشط');
      const statusVariant =
        row.operationalStatus === 'paused'
          ? 'blocked'
          : row.operationalStatus === 'ramping'
          ? 'warning'
          : 'active';
      const workweekLabel =
        row.workweekMode === 'sat_thu'
          ? wtxt(language, 'Sat–Thu', 'Sam–Jeu', 'السبت-الخميس')
          : wtxt(language, 'Mon–Fri', 'Lun–Ven', 'الإثنين-الجمعة');
      const revUnitText =
        row.capacityCount > 0
          ? `${fmtMoneyCentimes(row.revenuePerCapacityCentimes, row.currency)} / ${row.capacityCount} ${capLabel}`
          : capLabel;

      const sharePct =
        totalRevenueDzd > 0
          ? Math.round((Math.max(0, centimesToDzd(row.revenueCentimes)) / totalRevenueDzd) * 100)
          : 0;
      return {
        id: row.branchId,
        title: row.branchName,
        subline: [
          row.branchCode || '',
          workweekLabel,
          branchRows.length > 1 ? `${sharePct}% ${wtxt(language, 'share', 'part', 'حصة')}` : '',
          row.dataSource === 'snapshot_cache' ? wtxt(language, 'Cached', 'Cache', 'مخزن') : '',
        ]
          .filter(Boolean)
          .join(' · '),
        categoryLabel: row.businessName,
        statusLabel,
        statusVariant,
        metricPrimary: fmtMoneyCentimes(row.revenueCentimes, row.currency),
        metricSecondary:
          row.gapToTargetPct != null
            ? `${row.marginPct.toFixed(1)}% · ${row.gapToTargetPct >= 0 ? '+' : ''}${row.gapToTargetPct}%`
            : `${row.marginPct.toFixed(1)}%`,
        branchName: row.auditScore != null ? `${row.auditScore}/100` : '—',
        branchCode: row.branchCode || undefined,
        detailCol1: {
          heading: wtxt(language, 'Unit Economics', 'Performance Unitaire', 'أداء الوحدة'),
          primaryText: revUnitText,
          secondaryText: `${wtxt(language, 'Active Accounts', 'Comptes actifs', 'الحسابات النشطة')}: ${
            row.activeCustomersCount
          }`,
          tertiaryText: `${wtxt(language, 'Open Tasks', 'Tâches ouvertes', 'مهام مفتوحة')}: ${
            row.openTasksCount
          }`,
        },
        detailCol2: {
          heading: wtxt(language, 'Target & Audit', 'Objectif & Audit', 'الهدف والتدقيق'),
          primaryText:
            row.targetRevenueCentimes != null
              ? `${wtxt(language, 'Target', 'Cible', 'الهدف')}: ${fmtMoneyCentimes(
                  row.targetRevenueCentimes,
                  row.currency
                )}`
              : wtxt(language, 'Target not set', 'Cible non définie', 'الهدف غير محدد'),
          secondaryText:
            row.auditScore != null
              ? `${wtxt(language, 'Audit Score', 'Score Audit', 'درجة التدقيق')}: ${row.auditScore}/100`
              : undefined,
          tertiaryText:
            row.gapToTargetPct != null
              ? `${wtxt(language, 'Gap', 'Écart', 'الفارق')}: ${
                  row.gapToTargetPct >= 0 ? `+${row.gapToTargetPct}%` : `${row.gapToTargetPct}%`
                }`
              : undefined,
        },
        detailCol3: {
          heading: wtxt(language, 'Schedule & Sync', 'Rythme & Sync', 'الجدول والمزامنة'),
          primaryText: `${row.businessName} · ${workweekLabel}`,
          secondaryText: row.lastSyncedAt
            ? `${wtxt(language, 'Last sync', 'Dernière sync', 'آخر مزامنة')}: ${row.lastSyncedAt.slice(0, 10)}`
            : undefined,
        },
      };
    },
    [language, totalRevenueDzd, branchRows.length]
  );

  const getFanActions = useCallback(
    (row: WorkspaceBranchMetricsRow): KineticRowFanAction[] => {
      const acts: KineticRowFanAction[] = [
        {
          id: 'open',
          label: wtxt(language, 'Open Branch', 'Ouvrir', 'فتح الفرع'),
          icon: <ArrowUpRight size={20} strokeWidth={1.8} aria-hidden="true" />,
          onClick: () => onDrilldown(row.businessId, row.branchId, 'home'),
        },
      ];
      if (isOwnerOrExecutive) {
        acts.push({
          id: 'edit',
          label: wtxt(language, 'Edit Branch', 'Modifier', 'تعديل'),
          icon: <Edit3 size={20} strokeWidth={1.8} aria-hidden="true" />,
          onClick: () =>
            onOpenLifecycleModal({
              mode: 'edit_branch',
              branchId: row.branchId,
              businessId: row.businessId,
            }),
        });
      }
      return acts;
    },
    [language, isOwnerOrExecutive, onDrilldown, onOpenLifecycleModal]
  );

  const getDetailActions = useCallback(
    (row: WorkspaceBranchMetricsRow): KineticDetailAction[] => {
      const acts: KineticDetailAction[] = [
        {
          id: 'open',
          label: wtxt(language, 'Open Branch', 'Ouvrir', 'فتح الفرع'),
          icon: <ArrowUpRight size={20} strokeWidth={1.8} aria-hidden="true" />,
          onClick: () => onDrilldown(row.businessId, row.branchId, 'home'),
        },
      ];
      if (isOwnerOrExecutive) {
        acts.push(
          {
            id: 'edit',
            label: wtxt(language, 'Edit', 'Modifier', 'تعديل'),
            icon: <Edit3 size={20} strokeWidth={1.8} aria-hidden="true" />,
            onClick: () =>
              onOpenLifecycleModal({
                mode: 'edit_branch',
                branchId: row.branchId,
                businessId: row.businessId,
              }),
          },
          {
            id: 'archive',
            label: wtxt(language, 'Archive', 'Archiver', 'أرشفة'),
            icon: <Archive size={20} strokeWidth={1.8} aria-hidden="true" />,
            isDanger: true,
            onClick: () =>
              onOpenLifecycleModal({
                mode: 'delete_or_archive',
                entityType: 'branch',
                branchId: row.branchId,
                businessId: row.businessId,
              }),
          }
        );
      }
      return acts;
    },
    [language, isOwnerOrExecutive, onDrilldown, onOpenLifecycleModal]
  );

  return (
    <div className="flex flex-col gap-6 sm:gap-8">

      <ScreenPod>
        <ScreenCollectionToolbar
          title={wtxt(
            language,
            'Branch Leaderboard & Operations',
            'Classement & performance des succursales',
            'تصنيف وأداء الفروع'
          )}
          liveRegionText={`${sortedRows.length} ${wtxt(language, 'branches', 'succursales', 'فروع')}`}
          language={language}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder={wtxt(
            language,
            'Search branch, business or code...',
            'Rechercher succursale, enseigne...',
            'بحث عن فرع أو منشأة...'
          )}
          statusOptions={[
            { value: 'all', label: wtxt(language, 'All', 'Tous', 'الكل'), count: branchRows.length },
            { value: 'active', label: wtxt(language, 'Active', 'Actifs', 'نشط'), count: activeBranchesCount },
            {
              value: 'ramping',
              label: wtxt(language, 'Ramping', 'Montée', 'افتتاح'),
              count: branchRows.filter((r) => r.operationalStatus === 'ramping').length,
            },
            {
              value: 'paused',
              label: wtxt(language, 'Paused', 'Pause', 'متوقف'),
              count: branchRows.filter((r) => r.operationalStatus === 'paused').length,
            },
          ]}
          statusValue={statusFilter === 'attention' ? 'all' : statusFilter}
          onStatusChange={(v) => setStatusFilter(v as 'all' | 'active' | 'ramping' | 'paused' | 'attention')}
          hasActiveAdvancedFilters={hasActiveAdvancedFilters}
          activeFiltersCount={activeFiltersCount}
          isFilterModalOpen={isFilterModalOpen}
          filterButtonRef={filterButtonRef}
          onToggleFilterModal={() => setIsFilterModalOpen((p) => !p)}
          viewMode={viewMode}
          onViewModeChange={(m) => setViewMode(m === 'grid' ? 'grid' : 'list')}
          onViewTransitionSettle={viewTransition.notifySettled}
          extraTrailingControls={
            isOwnerOrExecutive ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <AtriumButton
                  variant="ghost"
                  size="sm"
                  onClick={() => onOpenLifecycleModal({ mode: 'restore_archived' })}
                >
                  {wtxt(language, 'Archived', 'Archives', 'الأرشيف')}
                </AtriumButton>
                <AtriumButton
                  variant="primary"
                  size="sm"
                  icon={<Plus size={15} strokeWidth={2} aria-hidden="true" />}
                  onClick={() =>
                    onOpenLifecycleModal({
                      mode: 'create_branch',
                      businessId: businesses[0]?.id,
                    })
                  }
                >
                  {wtxt(language, 'New branch', 'Nouveau site', 'فرع جديد')}
                </AtriumButton>
              </div>
            ) : undefined
          }
          activeChips={activeChips}
          onResetAllFilters={handleResetAllFilters}
        />

        <TabTransitionPanel
          isSwitching={viewTransition.isSwitching}
          revealKey={viewTransition.revealKey}
          skeleton={
            <VerticalTabSkeleton
              preset={viewMode === 'grid' ? 'collection_grid' : 'collection_table'}
            />
          }
        >
          <KineticCollectionStage<WorkspaceBranchMetricsRow>
            items={sortedRows}
            keyExtractor={(r) => r.branchId}
            columns={columns}
            getRowData={getRowData}
            viewMode={displayViewMode}
            filterKey={`${statusFilter}|${businessFilter}|${workweekFilter}|${sourceFilter}|${searchQuery}`}
            expandedIds={expandedIds}
            selectedIds={selectedIds}
            openItemId={openItemId}
            sortBy={sortBy}
            sortDir={sortDir}
            language={language}
            ariaLabel={wtxt(language, 'Branches leaderboard', 'Classement succursales', 'تصنيف الفروع')}
            emptyState={{
              variant: 'island',
              tone: 'neutral',
              icon: <EMPTY_STATE_ICONS.Funnel />,
              title: wtxt(
                language,
                'No branches match current filters',
                'Aucune succursale ne correspond aux filtres',
                'لا توجد فروع مطابقة للمرشحات'
              ),
              primaryAction:
                hasActiveAdvancedFilters || statusFilter !== 'all' || searchQuery
                  ? {
                      label: wtxt(language, 'Reset Filters', 'Réinitialiser', 'إعادة ضبط'),
                      onClick: handleResetAllFilters,
                    }
                  : undefined,
            }}
            onPruneSelection={handlePruneSelection}
            onToggleSelectAll={handleToggleSelectAll}
            onToggleSort={handleToggleSort}
            onSelectRow={handleSelectRow}
            onToggleExpand={handleToggleExpand}
            onOpenDetails={(id, originEl) => {
              onInspectItem({
                items: sortedRows.map((r) => ({ kind: 'branch', id: r.branchId, branchRow: r })),
                activeId: id,
                opener: originEl,
              });
            }}
            getFanActions={getFanActions}
            getDetailActions={getDetailActions}
          />
        </TabTransitionPanel>
      </ScreenPod>

      <KineticFilterModal
        isOpen={isFilterModalOpen}
        onClose={() => setIsFilterModalOpen(false)}
        triggerRef={filterButtonRef}
        language={language}
        displayCount={sortedRows.length}
        entityPluralLabel={wtxt(language, 'branches', 'succursales', 'فروع')}
        hasActiveFilters={hasActiveAdvancedFilters}
        onResetFilters={handleResetAllFilters}
        sections={filterSections}
      />

      <KineticFloatingBulkBar
        selectedCount={selectedIds.size}
        language={language}
        onExport={() => handleExportCsv(true)}
        onClear={() => setSelectedIds(new Set())}
      />
    </div>
  );
};
