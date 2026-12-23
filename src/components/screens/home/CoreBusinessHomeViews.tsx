import React, { useMemo } from 'react';
import {
  Kanban,
  Layers,
  Radio,
  Users,
  Wallet,
  FileText,
  ShoppingBag,
  Sparkles,
  Clock,
  ShieldCheck,
  Calendar,
  DoorOpen,
  Briefcase,
  Timer,
  Boxes,
  Truck,
  Building2,
  ClipboardList,
  Receipt,
  BarChart3,
} from 'lucide-react';
import {
  useAtriumSelector,
  shallowEqualObjects,
  selectCurrentBranchFromState,
  selectCurrentBusinessConfigFromState,
  selectCurrentPmProjectsFromState,
  selectCurrentPmPrintOrdersFromState,
  selectCurrentPmBatDeliverablesFromState,
  selectCurrentPmTalentsFromState,
  selectCurrentPmMissionsFromState,
  selectCurrentPmAttendancesFromState,
  selectCurrentPmExpensesFromState,
  selectCurrentPmPayrollBatchesFromState,
  selectCurrentPmCcpSlipsFromState,
  selectCurrentPmEquipmentStockFromState,
  selectCurrentRentableUnitsFromState,
  selectCurrentRentalBookingsFromState,
  selectCurrentRentalRentersFromState,
  selectCurrentSecurityDepositsFromState,
  selectCurrentFreelanceClientsFromState,
  selectCurrentFreelanceProjectsFromState,
  selectCurrentTimeLogsFromState,
  selectCurrentFreelanceInvoicesFromState,
  selectCurrentFreelanceProposalsFromState,
  selectCurrentB2bClientsFromState,
  selectCurrentWarehousesFromState,
  selectCurrentCommercialDocsFromState,
  selectCurrentPurchaseDocsFromState,
  selectCurrentProductsFromState,
  setScreenAction,
  setActivePmSubScreenAction,
  openWebsiteInboxAction,
  useTimerSelector,
  type ActiveScreen,
} from '../../../services/store';
import { useTranslation } from '../../../utils/useTranslation';
import { formatMoney } from '../../../utils/rules';
import { useCanAccessScreen, useIsReadOnlyAuditor } from '../../../hooks/useIsReadOnlyAuditor';
import {
  HomeShell,
  HomeHeroRow,
  HomeOperationalRow,
  HomeLiveHistoryPod,
  HomePreviewCard,
  HomeHealthCard,
  HomePreviewRow,
  HomeQuickAction,
  type HomeHealthCheckItem,
  type HomeHealthDropdownItem,
  type HomeHealthStat,
  type HomePreviewCardConfig,
  CATEGORY_HOME_RATIO,
  isSameLocalDay,
  formatNextSlotHint,
  sumTodayAmounts,
  buildAppSyncCheck,
  getHealthVerdictHeadline,
  resolveHealthVerdict,
  l3,
} from '../../common/home';
import {
  buildFreelanceHistorique,
  buildProjectMilestoneHistorique,
  buildTradingHistorique,
  buildVenueHistorique,
} from './homeActivityAdapters';
import type { HomeViewProps } from './CoreServiceHomeViews';

// ============================================================================
// 5. PROJECT & MILESTONE / AGENCY (project_milestone) — 6 Roles — 4-Row Home
// ============================================================================
export const ProjectHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessDashboard = useCanAccessScreen('pm_dir_dashboard');
  const canAccessNewProject = useCanAccessScreen('pm_dir_new_project');
  const canAccessStaff = useCanAccessScreen('staff');
  const {
    role,
    currency,
    branchName,
    projects,
    printOrders,
    bats,
    talents,
    missions,
    attendances,
    expenses,
    payrollBatches,
    ccpSlips,
    equipment,
    networkMode,
    isSyncing,
  } = useAtriumSelector(
    (s) => ({
      role: s.activePmRole || 'direction',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'Agence',
      projects: selectCurrentPmProjectsFromState(s),
      printOrders: selectCurrentPmPrintOrdersFromState(s),
      bats: selectCurrentPmBatDeliverablesFromState(s),
      talents: selectCurrentPmTalentsFromState(s),
      missions: selectCurrentPmMissionsFromState(s),
      attendances: selectCurrentPmAttendancesFromState(s),
      expenses: selectCurrentPmExpensesFromState(s),
      payrollBatches: selectCurrentPmPayrollBatchesFromState(s),
      ccpSlips: selectCurrentPmCcpSlipsFromState(s),
      equipment: selectCurrentPmEquipmentStockFromState(s),
      networkMode: s.networkMode,
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const pendingApprovals = useMemo(
    () =>
      expenses.filter((e) => e.status === 'pending_direction_approval').length +
      payrollBatches.filter((b) => b.status === 'pending_direction_approval').length,
    [expenses, payrollBatches]
  );

  const projectRows: HomePreviewRow[] = useMemo(
    () =>
      projects.slice(0, 4).map((p) => ({
        id: p.id,
        primary: p.title,
        secondary: [p.clientName, p.projectManagerName].filter(Boolean).join(' · '),
        trailing: formatMoney(p.budgetCapDzd, currency),
        statusTone: p.status === 'closed' || p.status === 'completed' ? 'neutral' : 'positive',
      })),
    [projects, currency]
  );

  const batRows: HomePreviewRow[] = useMemo(
    () =>
      bats.slice(0, 4).map((b) => ({
        id: b.id,
        primary: b.title,
        secondary: [b.projectTitle, b.versionCode, `${b.resolutionDpi} DPI`].filter(Boolean).join(' · '),
        trailing:
          b.approvalStatus === 'approved'
            ? l3(language, 'Validé', 'Approved', 'معتمد')
            : b.approvalStatus === 'revision_requested'
            ? l3(language, 'Révision', 'Revision', 'مراجعة')
            : l3(language, 'En revue', 'Pending', 'قيد المراجعة'),
        statusTone:
          b.approvalStatus === 'approved'
            ? 'positive'
            : b.approvalStatus === 'revision_requested'
            ? 'danger'
            : 'warning',
      })),
    [bats, language]
  );

  const printRows: HomePreviewRow[] = useMemo(
    () =>
      printOrders.slice(0, 3).map((po) => ({
        id: po.id,
        primary: `${po.orderNumber} · ${po.projectTitle}`,
        secondary: `${po.items?.length || 0} ${l3(language, 'supports', 'items', 'عناصر')}`,
        trailing: formatMoney(po.totalCostDzd, currency),
        statusTone: po.status === 'delivered' ? 'positive' : 'warning',
      })),
    [printOrders, currency, language]
  );

  const missionRows: HomePreviewRow[] = useMemo(
    () =>
      missions.slice(0, 4).map((m) => ({
        id: m.id,
        primary: `${m.code} · ${m.title}`,
        secondary: [m.wilayaName, m.venueName, `${m.requiredStaffCount} pers.`].filter(Boolean).join(' · '),
        trailing: m.dailyStartHour,
        statusTone: m.status === 'live_today' ? 'positive' : m.status === 'cancelled' ? 'danger' : 'warning',
      })),
    [missions]
  );

  const talentRows: HomePreviewRow[] = useMemo(
    () =>
      talents.slice(0, 4).map((t) => ({
        id: t.id,
        primary: t.fullName,
        secondary: [t.wilayaName, t.desiredRoles?.slice(0, 2).join(', ')].filter(Boolean).join(' · '),
        trailing: `${t.consolidatedScore?.toFixed(1) || '4.5'}/5`,
        statusTone: t.isHrVerified ? 'positive' : 'warning',
      })),
    [talents]
  );

  const payrollRows: HomePreviewRow[] = useMemo(
    () =>
      payrollBatches.slice(0, 4).map((b) => ({
        id: b.id,
        primary: b.batchNumber,
        secondary: [b.projectTitle, `${b.totalBeneficiaries} ${l3(language, 'bénéf.', 'payees', 'مستفيد')}`].join(' · '),
        trailing: formatMoney(b.totalAmountDzd, currency),
        statusTone: b.status === 'disbursed' ? 'positive' : 'warning',
      })),
    [payrollBatches, currency, language]
  );

  const expenseRows: HomePreviewRow[] = useMemo(
    () =>
      expenses.slice(0, 4).map((e) => ({
        id: e.id,
        primary: e.title,
        secondary: [e.projectTitle, e.declaredByUserName].filter(Boolean).join(' · '),
        trailing: formatMoney(e.amountDzd, currency),
        statusTone:
          e.status === 'approved_by_direction' || e.status === 'audited_and_paid'
            ? 'positive'
            : e.status === 'rejected'
            ? 'danger'
            : 'warning',
      })),
    [expenses, currency]
  );

  const roleConfig = useMemo<{
    dashboardTarget: 'pm_dir_dashboard' | null;
    health: {
      summary: string;
      ctaLabel: string;
      onCtaClick: () => void;
      checks: HomeHealthCheckItem[];
      stats: HomeHealthStat[];
      isFreshEmpty: boolean;
    };
    priorityCard: HomePreviewCardConfig;
    primaryCards: HomePreviewCardConfig[];
    quickActions: HomeQuickAction[];
  }>(() => {
    const goPm = (screen: Parameters<typeof setScreenAction>[0], sub: string) => {
      setScreenAction(screen);
      setActivePmSubScreenAction(sub);
    };
    const pendingExpenses = expenses.filter((e) => e.status === 'pending_direction_approval');
    const pendingPayrolls = payrollBatches.filter((b) => b.status === 'pending_direction_approval');
    const pendingBats = bats.filter((b) => b.approvalStatus === 'pending_review');
    const revisionBats = bats.filter((b) => b.approvalStatus === 'revision_requested');
    const openPrints = printOrders.filter((po) => po.status !== 'delivered');
    const liveMissions = missions.filter((m) => m.status === 'live_today');
    const activeProjects = projects.filter((p) => p.status !== 'closed' && p.status !== 'completed');
    const reviewTalents = talents.filter((t) => t.status === 'in_review');
    const verifiedTalents = talents.filter((t) => t.isHrVerified);
    const unverifiedTalents = talents.filter((t) => !t.isHrVerified);
    const lateAttendances = attendances.filter((a) => a.status === 'late');
    const maintEquipment = equipment.filter((eq) => eq.currentStatus === 'in_maintenance');
    const inStockEquipment = equipment.filter((eq) => eq.currentStatus === 'in_stock');
    const isFreshEmpty =
      projects.length === 0 &&
      missions.length === 0 &&
      bats.length === 0 &&
      talents.length === 0 &&
      expenses.length === 0;
    const appSync = buildAppSyncCheck(networkMode, isSyncing, language);

    const makeBatDropdown = (list: typeof bats, screen: ActiveScreen, sub: string): HomeHealthDropdownItem[] =>
      list.slice(0, 5).map((b) => ({
        id: b.id,
        primary: b.title,
        secondary: [b.projectTitle, b.versionCode].filter(Boolean).join(' · '),
        trailing: b.approvalStatus === 'revision_requested'
          ? l3(language, 'Révision', 'Revision', 'مراجعة')
          : l3(language, 'En revue', 'Pending', 'قيد المراجعة'),
        state: b.approvalStatus === 'revision_requested' ? 'unhealthy' : 'attention',
        onClick: () => goPm(screen, sub),
      }));

    const makeApprovalDropdown = (screen: ActiveScreen, sub: string): HomeHealthDropdownItem[] => [
      ...pendingExpenses.slice(0, 3).map((e) => ({
        id: e.id,
        primary: e.title,
        secondary: e.projectTitle || e.declaredByUserName,
        trailing: formatMoney(e.amountDzd, currency),
        state: 'attention' as const,
        onClick: () => goPm(screen, sub),
      })),
      ...pendingPayrolls.slice(0, 3).map((b) => ({
        id: b.id,
        primary: b.batchNumber,
        secondary: b.projectTitle,
        trailing: formatMoney(b.totalAmountDzd, currency),
        state: 'attention' as const,
        onClick: () => goPm(screen, sub),
      })),
    ];

    const makeProjectDropdown = (screen: ActiveScreen, sub: string): HomeHealthDropdownItem[] =>
      activeProjects.slice(0, 5).map((p) => ({
        id: p.id,
        primary: p.title,
        secondary: p.clientName || p.projectManagerName,
        trailing: formatMoney(p.budgetCapDzd, currency),
        state: 'healthy',
        onClick: () => goPm(screen, sub),
      }));

    const makeMissionDropdown = (screen: ActiveScreen, sub: string): HomeHealthDropdownItem[] =>
      missions.slice(0, 5).map((m) => ({
        id: m.id,
        primary: `${m.code} · ${m.title}`,
        secondary: [m.wilayaName, m.venueName].filter(Boolean).join(' · '),
        trailing: m.dailyStartHour,
        state: m.status === 'live_today' ? 'healthy' : m.status === 'cancelled' ? 'unhealthy' : 'attention',
        onClick: () => goPm(screen, sub),
      }));

    if (role === 'chef_projet') {
      const checks: HomeHealthCheckItem[] = [
        appSync.check,
        {
          id: 'bat-rev',
          label: l3(language, 'Révisions BAT', 'BAT revisions', 'تعديلات BAT'),
          state: revisionBats.length > 0 ? 'unhealthy' : 'healthy',
          detail: `${revisionBats.length} ${l3(language, 'à reprendre', 'requested', 'مطلوبة')}`,
          onClick: () => goPm('pm_cp_files', 'bat'),
        },
        {
          id: 'bat-pend',
          label: l3(language, 'BAT en attente', 'Pending proofs', 'ملفات معلقة'),
          state: pendingBats.length > 0 ? 'attention' : 'healthy',
          detail: `${pendingBats.length} ${l3(language, 'en revue', 'in review', 'للمراجعة')}`,
          onClick: () => goPm('pm_cp_files', 'bat'),
        },
        {
          id: 'prints',
          label: l3(language, 'Impressions', 'Print orders', 'الطباعة'),
          state: openPrints.length > 0 ? 'attention' : 'healthy',
          detail: `${openPrints.length} ${l3(language, 'en cours', 'open', 'قيد التنفيذ')}`,
          onClick: () => goPm('pm_cp_orders', 'orders'),
        },
        {
          id: 'exp',
          label: l3(language, 'Notes de frais', 'Expenses', 'المصاريف'),
          state: pendingExpenses.length > 0 ? 'attention' : 'healthy',
          detail: `${pendingExpenses.length} ${l3(language, 'à valider', 'pending', 'للاعتماد')}`,
          onClick: () => goPm('pm_cp_expenses', 'expenses'),
        },
      ];
      return {
        dashboardTarget: null,
        health: {
          summary:
            revisionBats.length > 0
              ? l3(language, `${revisionBats.length} maquette(s) demandent des corrections et ${openPrints.length} impression(s) sont en cours.`, `${revisionBats.length} proof(s) need changes and ${openPrints.length} print order(s) remain open.`, `${revisionBats.length} تصاميم تتطلب تعديلاً و${openPrints.length} طلبات طباعة مفتوحة.`)
              : l3(language, `${activeProjects.length} projet(s) actif(s), ${openPrints.length} impression(s) ouverte(s) et ${pendingBats.length} BAT en revue.`, `${activeProjects.length} active project(s), ${openPrints.length} open print order(s), and ${pendingBats.length} BAT proof(s) in review.`, `${activeProjects.length} مشاريع نشطة، ${openPrints.length} طلبات طباعة و${pendingBats.length} ملفات للمراجعة.`),
          ctaLabel: revisionBats.length > 0 || pendingBats.length > 0
            ? l3(language, 'Ouvrir les BAT', 'Review proofs', 'مراجعة الملفات')
            : l3(language, 'Voir les projets', 'Open projects', 'فتح المشاريع'),
          onCtaClick: () =>
            revisionBats.length > 0 || pendingBats.length > 0
              ? goPm('pm_cp_files', 'bat')
              : goPm('pm_cp_projects', 'portfolio'),
          checks,
          stats: [
            {
              id: 'cp-proj',
              value: activeProjects.length,
              label: l3(language, 'Actifs', 'Active', 'نشطة'),
              dropdownTitle: l3(language, 'Projets actifs', 'Active projects', 'المشاريع النشطة'),
              dropdownItems: makeProjectDropdown('pm_cp_projects', 'portfolio'),
              dropdownEmptyLabel: l3(language, 'Aucun projet actif', 'No active projects', 'لا توجد مشاريع نشطة'),
              dropdownFooterLabel: l3(language, 'Ouvrir portefeuille', 'Open portfolio', 'فتح المشاريع'),
              onDropdownFooterClick: () => goPm('pm_cp_projects', 'portfolio'),
            },
            {
              id: 'cp-bat',
              value: revisionBats.length + pendingBats.length,
              label: l3(language, 'BAT ouverts', 'Open BAT', 'ملفات BAT'),
              dropdownTitle: l3(language, 'BAT à traiter', 'Proofs to review', 'ملفات للمراجعة'),
              dropdownItems: makeBatDropdown([...revisionBats, ...pendingBats], 'pm_cp_files', 'bat'),
              dropdownEmptyLabel: l3(language, 'Tous les BAT sont validés', 'All proofs approved', 'جميع الملفات معتمدة'),
              dropdownFooterLabel: l3(language, 'Ouvrir BAT', 'Open proofs', 'فتح الملفات'),
              onDropdownFooterClick: () => goPm('pm_cp_files', 'bat'),
            },
            {
              id: 'cp-print',
              value: openPrints.length,
              label: l3(language, 'Impressions', 'Print jobs', 'الطباعة'),
              onClick: () => goPm('pm_cp_orders', 'orders'),
            },
          ],
          isFreshEmpty,
        },
        priorityCard: {
          id: 'pm-cp-catalog',
          title: l3(language, 'Catalogue PLV & Stands', 'Collateral Catalog', 'كتالوج الدعامات'),
          icon: <ShoppingBag size={20} strokeWidth={1.8} aria-hidden="true" />,
          statusHint: { value: String(printOrders.length), label: l3(language, 'cmd', 'orders', 'طلبات') },
          items: printRows,
          targetScreen: 'pm_cp_catalog',
          targetPmSubScreen: 'catalog',
          emptyTitle: l3(language, 'Aucune commande catalogue.', 'No collateral orders.', 'لا توجد طلبات طباعة.'),
          emptyCtaLabel: l3(language, 'Ouvrir catalogue', 'Open catalog', 'فتح الكتالوج'),
        },
        primaryCards: [
          {
            id: 'pm-cp-projects',
            title: l3(language, 'Mes Projets & Jalons', 'Project Portfolio', 'المشاريع والمراحل'),
            icon: <Kanban size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(projects.length), label: l3(language, 'projets', 'projects', 'مشاريع') },
            items: projectRows,
            targetScreen: 'pm_cp_projects',
            targetPmSubScreen: 'portfolio',
            emptyTitle: l3(language, 'Aucun projet actif.', 'No active projects.', 'لا توجد مشاريع نشطة.'),
            emptyCtaLabel: l3(language, 'Voir projets', 'View projects', 'عرض المشاريع'),
          },
          {
            id: 'pm-cp-orders',
            title: l3(language, 'Commandes Impression', 'Print Orders', 'طلبات الطباعة'),
            icon: <Sparkles size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(printOrders.filter((p) => p.status === 'delivered').length), label: l3(language, 'livrées', 'done', 'مسلمة') },
            items: printRows,
            targetScreen: 'pm_cp_orders',
            targetPmSubScreen: 'orders',
            emptyTitle: l3(language, 'Aucune commande en cours.', 'No print orders yet.', 'لا توجد طلبات طباعة.'),
            emptyCtaLabel: l3(language, 'Nouvelle commande', 'Create order', 'إنشاء طلب'),
          },
          {
            id: 'pm-cp-bat',
            title: l3(language, 'Livrables & BAT', 'BAT Deliverables', 'الملفات والموافقات'),
            icon: <FileText size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(bats.filter((b) => b.approvalStatus === 'approved').length), label: l3(language, 'validés', 'ok', 'معتمدة') },
            items: batRows,
            targetScreen: 'pm_cp_files',
            targetPmSubScreen: 'bat',
            emptyTitle: l3(language, 'Aucun BAT soumis.', 'No BAT proofs yet.', 'لا توجد ملفات مرسلة.'),
            emptyCtaLabel: l3(language, 'Ouvrir BAT', 'Review BAT', 'مراجعة الملفات'),
          },
          {
            id: 'pm-cp-expenses',
            title: l3(language, 'Notes de Frais Projet', 'Project Expenses', 'مصاريف المشاريع'),
            icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(expenses.length), label: l3(language, 'frais', 'claims', 'مصاريف') },
            items: expenseRows,
            targetScreen: 'pm_cp_expenses',
            targetPmSubScreen: 'expenses',
            emptyTitle: l3(language, 'Aucune note de frais.', 'No project expenses.', 'لا توجد مصاريف.'),
            emptyCtaLabel: l3(language, 'Saisir dépense', 'Log expense', 'إضافة مصروف'),
          },
        ],
        quickActions: [
          {
            id: 'cp-projects',
            label: l3(language, 'Portefeuille Projets', 'Open portfolio', 'فتح المشاريع'),
            icon: <Kanban size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'pm_cp_projects',
            onClick: () => goPm('pm_cp_projects', 'portfolio'),
          },
          {
            id: 'cp-orders',
            label: l3(language, 'Commander PLV', 'New print order', 'طلب طباعة'),
            icon: <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'pm_cp_orders',
            onClick: () => goPm('pm_cp_orders', 'orders'),
          },
        ],
      };
    }

    if (role === 'crea') {
      const checks: HomeHealthCheckItem[] = [
        appSync.check,
        {
          id: 'crea-rev',
          label: l3(language, 'Révisions', 'Revisions', 'التعديلات'),
          state: revisionBats.length > 0 ? 'unhealthy' : 'healthy',
          detail: `${revisionBats.length} ${l3(language, 'demandée(s)', 'requested', 'مطلوبة')}`,
          onClick: () => goPm('pm_crea_production', 'production'),
        },
        {
          id: 'crea-pend',
          label: l3(language, 'En revue', 'In review', 'قيد المراجعة'),
          state: pendingBats.length > 0 ? 'attention' : 'healthy',
          detail: `${pendingBats.length} ${l3(language, 'BAT soumis', 'proofs', 'ملفات')}`,
          onClick: () => goPm('pm_crea_upload', 'upload'),
        },
        {
          id: 'crea-queue',
          label: l3(language, 'Demandes PLV', 'Print queue', 'طابور الطلبات'),
          state: openPrints.length > 0 ? 'attention' : 'healthy',
          detail: `${openPrints.length} ${l3(language, 'ouvertes', 'open', 'مفتوحة')}`,
          onClick: () => goPm('pm_crea_kanban', 'demandes'),
        },
        {
          id: 'crea-briefs',
          label: l3(language, 'Briefs actifs', 'Active briefs', 'الموجزات'),
          state: 'healthy',
          detail: `${activeProjects.length} ${l3(language, 'en cours', 'active', 'نشطة')}`,
          onClick: () => goPm('pm_crea_briefs', 'briefs'),
        },
      ];
      return {
        dashboardTarget: null,
        health: {
          summary: l3(
            language,
            `${revisionBats.length} révision(s) demandée(s), ${pendingBats.length} maquette(s) en revue et ${activeProjects.length} brief(s) actif(s).`,
            `${revisionBats.length} revision(s) requested, ${pendingBats.length} proof(s) awaiting sign-off, and ${activeProjects.length} active brief(s).`,
            `${revisionBats.length} تعديلات، ${pendingBats.length} تصاميم للمراجعة و${activeProjects.length} موجزات نشطة.`
          ),
          ctaLabel: l3(language, 'Ouvrir le Kanban', 'Open Kanban', 'فتح اللوحة'),
          onCtaClick: () => goPm('pm_crea_kanban', 'demandes'),
          checks,
          stats: [
            {
              id: 'crea-s-rev',
              value: revisionBats.length,
              label: l3(language, 'Révisions', 'Revisions', 'تعديلات'),
              dropdownTitle: l3(language, 'Révisions demandées', 'Requested revisions', 'التعديلات المطلوبة'),
              dropdownItems: makeBatDropdown(revisionBats, 'pm_crea_production', 'production'),
              dropdownEmptyLabel: l3(language, 'Aucune révision', 'No revisions needed', 'لا توجد تعديلات'),
              dropdownFooterLabel: l3(language, 'Voir production', 'Open studio', 'فتح الاستوديو'),
              onDropdownFooterClick: () => goPm('pm_crea_production', 'production'),
            },
            {
              id: 'crea-s-pend',
              value: pendingBats.length,
              label: l3(language, 'En revue', 'In review', 'مراجعة'),
              dropdownTitle: l3(language, 'BAT en attente', 'Pending proofs', 'ملفات قيد المراجعة'),
              dropdownItems: makeBatDropdown(pendingBats, 'pm_crea_upload', 'upload'),
              dropdownEmptyLabel: l3(language, 'Aucun BAT en attente', 'No pending proofs', 'لا توجد ملفات معلقة'),
              dropdownFooterLabel: l3(language, 'Déposer un BAT', 'Upload proof', 'رفع ملف'),
              onDropdownFooterClick: () => goPm('pm_crea_upload', 'upload'),
            },
            {
              id: 'crea-s-briefs',
              value: activeProjects.length,
              label: l3(language, 'Briefs', 'Briefs', 'موجزات'),
              onClick: () => goPm('pm_crea_briefs', 'briefs'),
            },
          ],
          isFreshEmpty,
        },
        priorityCard: {
          id: 'pm-crea-briefs',
          title: l3(language, 'Briefs Créatifs', 'Client Briefs', 'موجزات العملاء'),
          icon: <FileText size={20} strokeWidth={1.8} aria-hidden="true" />,
          statusHint: { value: String(projects.length), label: l3(language, 'briefs', 'briefs', 'موجزات') },
          items: projectRows.slice(0, 3),
          targetScreen: 'pm_crea_briefs',
          targetPmSubScreen: 'briefs',
          emptyTitle: l3(language, 'Aucun brief actif.', 'No active briefs.', 'لا توجد موجزات.'),
          emptyCtaLabel: l3(language, 'Lire briefs', 'Open briefs', 'عرض الموجزات'),
        },
        primaryCards: [
          {
            id: 'pm-crea-kanban',
            title: l3(language, 'File des Demandes', 'Studio Kanban', 'طابور الطلبات'),
            icon: <Layers size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(openPrints.length), label: l3(language, 'ouvertes', 'open', 'مفتوحة') },
            items: printRows,
            targetScreen: 'pm_crea_kanban',
            targetPmSubScreen: 'demandes',
            emptyTitle: l3(language, 'Aucune demande créa.', 'No incoming requests.', 'لا توجد طلبات حالية.'),
            emptyCtaLabel: l3(language, 'Voir demandes', 'Open queue', 'فتح الطابور'),
          },
          {
            id: 'pm-crea-production',
            title: l3(language, 'Production en Cours', 'In Production', 'قيد الإنتاج'),
            icon: <Sparkles size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(bats.length), label: l3(language, 'fichiers', 'files', 'ملفات') },
            items: batRows,
            targetScreen: 'pm_crea_production',
            targetPmSubScreen: 'production',
            emptyTitle: l3(language, 'Aucun rendu en cours.', 'No artworks in progress.', 'لا توجد تصاميم قيد العمل.'),
            emptyCtaLabel: l3(language, 'Voir production', 'Open studio', 'فتح الاستوديو'),
          },
          {
            id: 'pm-crea-upload',
            title: l3(language, 'Dépôt Livrables BAT', 'Upload Final Proofs', 'رفع الملفات النهائية'),
            icon: <FileText size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(bats.filter((b) => b.approvalStatus === 'approved').length), label: l3(language, 'validés', 'ok', 'معتمدة') },
            items: batRows,
            targetScreen: 'pm_crea_upload',
            targetPmSubScreen: 'upload',
            emptyTitle: l3(language, 'Aucun fichier déposé.', 'No files uploaded yet.', 'لم يتم رفع ملفات.'),
            emptyCtaLabel: l3(language, 'Déposer un BAT', 'Upload proof', 'رفع ملف'),
          },
        ],
        quickActions: [
          {
            id: 'crea-kanban',
            label: l3(language, 'Ouvrir Kanban Créa', 'Open Studio Kanban', 'فتح لوحة التصميم'),
            icon: <Layers size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'pm_crea_kanban',
            onClick: () => goPm('pm_crea_kanban', 'demandes'),
          },
          {
            id: 'crea-upload',
            label: l3(language, 'Déposer un BAT', 'Upload BAT proof', 'رفع نسخة نهائية'),
            icon: <FileText size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'pm_crea_upload',
            onClick: () => goPm('pm_crea_upload', 'upload'),
          },
        ],
      };
    }

    if (role === 'superviseur') {
      const checks: HomeHealthCheckItem[] = [
        appSync.check,
        {
          id: 'sup-live',
          label: l3(language, 'Missions du jour', 'Live missions', 'مهمات اليوم'),
          state: 'healthy',
          detail: `${liveMissions.length} ${l3(language, 'en direct', 'live', 'مباشرة')}`,
          onClick: () => goPm('pm_sup_missions', 'missions'),
        },
        {
          id: 'sup-late',
          label: l3(language, 'Retards pointage', 'Late check-ins', 'تأخرات'),
          state: lateAttendances.length > 0 ? 'attention' : 'healthy',
          detail: `${lateAttendances.length} ${l3(language, 'retard(s)', 'late', 'متأخر')}`,
          onClick: () => goPm('pm_sup_attendance', 'attendance'),
        },
        {
          id: 'sup-exp',
          label: l3(language, 'Frais terrain', 'Field expenses', 'مصاريف الميدان'),
          state: pendingExpenses.length > 0 ? 'attention' : 'healthy',
          detail: `${pendingExpenses.length} ${l3(language, 'en attente', 'pending', 'معلقة')}`,
          onClick: () => goPm('pm_sup_expenses', 'expense'),
        },
        {
          id: 'sup-crew',
          label: l3(language, 'Staff vérifié', 'Verified crew', 'طواقم موثقة'),
          state: unverifiedTalents.length > 0 ? 'attention' : 'healthy',
          detail: `${verifiedTalents.length}/${talents.length}`,
          onClick: () => goPm('pm_sup_staffing', 'staffing'),
        },
      ];
      return {
        dashboardTarget: null,
        health: {
          summary: l3(
            language,
            `${liveMissions.length} mission(s) en direct sur ${missions.length}, ${attendances.length} pointage(s) et ${pendingExpenses.length} frais en attente.`,
            `${liveMissions.length} live of ${missions.length} mission(s), ${attendances.length} check-in(s), and ${pendingExpenses.length} pending expense(s).`,
            `${liveMissions.length} مهمة مباشرة من ${missions.length}، ${attendances.length} سجلات حضور و${pendingExpenses.length} مصاريف معلقة.`
          ),
          ctaLabel: l3(language, 'Voir les missions', 'Open missions', 'فتح المهمات'),
          onCtaClick: () => goPm('pm_sup_missions', 'missions'),
          checks,
          stats: [
            {
              id: 'sup-s-live',
              value: liveMissions.length,
              label: l3(language, 'En direct', 'Live now', 'مباشرة'),
              dropdownTitle: l3(language, 'Missions terrain', 'Field missions', 'المهمات الميدانية'),
              dropdownItems: makeMissionDropdown('pm_sup_missions', 'missions'),
              dropdownEmptyLabel: l3(language, 'Aucune mission active', 'No live missions', 'لا توجد مهمات'),
              dropdownFooterLabel: l3(language, 'Voir missions', 'Open missions', 'عرض المهمات'),
              onDropdownFooterClick: () => goPm('pm_sup_missions', 'missions'),
            },
            {
              id: 'sup-s-att',
              value: lateAttendances.length,
              label: l3(language, 'Retards', 'Late', 'تأخرات'),
              onClick: () => goPm('pm_sup_attendance', 'attendance'),
            },
            {
              id: 'sup-s-exp',
              value: pendingExpenses.length,
              label: l3(language, 'À valider', 'Pending', 'معلقة'),
              onClick: () => goPm('pm_sup_expenses', 'expense'),
            },
          ],
          isFreshEmpty,
        },
        priorityCard: {
          id: 'pm-sup-expenses',
          title: l3(language, 'Frais Terrain', 'Field Expenses', 'مصاريف الميدان'),
          icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
          statusHint: { value: String(expenses.length), label: l3(language, 'notes', 'logs', 'مصاريف') },
          items: expenseRows.slice(0, 3),
          targetScreen: 'pm_sup_expenses',
          targetPmSubScreen: 'expense',
          emptyTitle: l3(language, 'Aucun frais déclaré.', 'No expenses logged.', 'لا توجد مصاريف.'),
          emptyCtaLabel: l3(language, 'Déclarer frais', 'Log expense', 'تسجيل مصروف'),
        },
        primaryCards: [
          {
            id: 'pm-sup-missions',
            title: l3(language, 'Opérations & Sites', 'Field Missions', 'العمليات والمواقع'),
            icon: <Radio size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(missions.length), label: l3(language, 'sites', 'sites', 'مواقع') },
            items: missionRows,
            targetScreen: 'pm_sup_missions',
            targetPmSubScreen: 'missions',
            emptyTitle: l3(language, 'Aucune mission planifiée.', 'No field missions yet.', 'لا توجد مهمات ميدانية.'),
            emptyCtaLabel: l3(language, 'Voir missions', 'Open missions', 'عرض المهمات'),
          },
          {
            id: 'pm-sup-attendance',
            title: l3(language, 'Pointage Équipes', 'Roll Call Logs', 'سجل الحضور الميداني'),
            icon: <Clock size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(attendances.length), label: l3(language, 'présents', 'logs', 'حضور') },
            items: attendances.slice(0, 4).map((a) => ({
              id: a.id,
              primary: a.talentName,
              secondary: [a.date, a.checkInTime].filter(Boolean).join(' · '),
              trailing: formatMoney(a.grossPayableDzd, currency),
              statusTone: a.status === 'present' ? 'positive' : a.status === 'late' ? 'warning' : 'danger',
            })),
            targetScreen: 'pm_sup_attendance',
            targetPmSubScreen: 'attendance',
            emptyTitle: l3(language, 'Aucun pointage saisi.', 'No attendance logs yet.', 'لا توجد سجلات حضور.'),
            emptyCtaLabel: l3(language, 'Faire le pointage', 'Open roll call', 'فتح كشف الحضور'),
          },
          {
            id: 'pm-sup-staffing',
            title: l3(language, 'Affectation Staff', 'Team Staffing', 'تعيين الطواقم'),
            icon: <Users size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(talents.length), label: l3(language, 'profils', 'crew', 'أفراد') },
            items: talentRows.slice(0, 3),
            targetScreen: 'pm_sup_staffing',
            targetPmSubScreen: 'staffing',
            emptyTitle: l3(language, 'Aucune équipe affectée.', 'No crew assigned yet.', 'لا توجد تعيينات.'),
            emptyCtaLabel: l3(language, 'Gérer équipes', 'Assign crew', 'إدارة الطواقم'),
          },
        ],
        quickActions: [
          {
            id: 'sup-missions',
            label: l3(language, 'Missions du jour', 'Today missions', 'مهمات اليوم'),
            icon: <Radio size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'pm_sup_missions',
            onClick: () => goPm('pm_sup_missions', 'missions'),
          },
          {
            id: 'sup-attendance',
            label: l3(language, 'Pointage terrain', 'Field roll call', 'تسجيل الحضور'),
            icon: <Clock size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'pm_sup_attendance',
            onClick: () => goPm('pm_sup_attendance', 'attendance'),
          },
        ],
      };
    }

    if (role === 'rh') {
      const checks: HomeHealthCheckItem[] = [
        appSync.check,
        {
          id: 'rh-review',
          label: l3(language, 'Entretiens', 'Interviews', 'المقابلات'),
          state: reviewTalents.length > 0 ? 'attention' : 'healthy',
          detail: `${reviewTalents.length} ${l3(language, 'à évaluer', 'in review', 'للتقييم')}`,
          onClick: () => goPm('pm_rh_walkin', 'walkin'),
        },
        {
          id: 'rh-verify',
          label: l3(language, 'Dossiers CNI/CCP', 'Compliance', 'توثيق الملفات'),
          state: unverifiedTalents.length > 0 ? 'attention' : 'healthy',
          detail: `${unverifiedTalents.length} ${l3(language, 'à vérifier', 'unverified', 'غير موثق')}`,
          onClick: () => goPm('pm_rh_dossier', 'dossier'),
        },
        {
          id: 'rh-pool',
          label: l3(language, 'Vivier actif', 'Active pool', 'المواهب الموثقة'),
          state: 'healthy',
          detail: `${verifiedTalents.length}/${talents.length}`,
          onClick: () => goPm('pm_rh_talents', 'talents'),
        },
        {
          id: 'rh-missions',
          label: l3(language, 'Besoins terrain', 'Field demand', 'الاحتياجات'),
          state: 'healthy',
          detail: `${missions.length} ${l3(language, 'mission(s)', 'missions', 'مهمات')}`,
          onClick: () => goPm('pm_rh_talents', 'talents'),
        },
      ];
      return {
        dashboardTarget: null,
        health: {
          summary: l3(
            language,
            `${verifiedTalents.length} profil(s) vérifié(s) sur ${talents.length} et ${reviewTalents.length} entretien(s) en attente.`,
            `${verifiedTalents.length} of ${talents.length} profile(s) verified and ${reviewTalents.length} interview(s) pending.`,
            `${verifiedTalents.length} من أصل ${talents.length} ملف موثق و${reviewTalents.length} مقابلات منتظرة.`
          ),
          ctaLabel: l3(language, 'Ouvrir les entretiens', 'Open screening', 'فتح الاستقبال'),
          onCtaClick: () => goPm('pm_rh_walkin', 'walkin'),
          checks,
          stats: [
            {
              id: 'rh-s-rev',
              value: reviewTalents.length,
              label: l3(language, 'À évaluer', 'Interviews', 'المقابلات'),
              dropdownTitle: l3(language, 'Profils en entretien', 'Candidates in review', 'المرشحون للتقييم'),
              dropdownItems: reviewTalents.slice(0, 5).map((t) => ({
                id: t.id,
                primary: t.fullName,
                secondary: t.wilayaName,
                trailing: `${t.consolidatedScore?.toFixed(1) || '4.5'}/5`,
                state: 'attention',
                onClick: () => goPm('pm_rh_walkin', 'walkin'),
              })),
              dropdownEmptyLabel: l3(language, 'Aucun entretien en attente', 'No pending interviews', 'لا توجد مقابلات'),
              dropdownFooterLabel: l3(language, 'Accueil RH', 'Open intake', 'فتح الاستقبال'),
              onDropdownFooterClick: () => goPm('pm_rh_walkin', 'walkin'),
            },
            {
              id: 'rh-s-ver',
              value: verifiedTalents.length,
              label: l3(language, 'Vérifiés', 'Verified', 'موثقون'),
              onClick: () => goPm('pm_rh_talents', 'talents'),
            },
            {
              id: 'rh-s-unver',
              value: unverifiedTalents.length,
              label: l3(language, 'À vérifier', 'Pending', 'قيد التوثيق'),
              onClick: () => goPm('pm_rh_dossier', 'dossier'),
            },
          ],
          isFreshEmpty,
        },
        priorityCard: {
          id: 'pm-rh-walkin',
          title: l3(language, 'Entretiens & Accueil RH', 'Walk-in Candidates', 'مقابلات التوظيف'),
          icon: <DoorOpen size={20} strokeWidth={1.8} aria-hidden="true" />,
          statusHint: { value: String(reviewTalents.length), label: l3(language, 'en cours', 'open', 'جارية') },
          items: talentRows.filter((r) => r.statusTone === 'warning').slice(0, 3),
          targetScreen: 'pm_rh_walkin',
          targetPmSubScreen: 'walkin',
          emptyTitle: l3(language, 'Aucun candidat en attente.', 'No pending interviews.', 'لا توجد مقابلات منتظرة.'),
          emptyCtaLabel: l3(language, 'Ouvrir accueil RH', 'Open intake', 'فتح الاستقبال'),
        },
        primaryCards: [
          {
            id: 'pm-rh-talents',
            title: l3(language, 'Base Animateurs & Hôtesses', 'Talent Directory', 'دليل المنشطين'),
            icon: <Users size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(talents.length), label: l3(language, 'profils', 'pool', 'مواهب') },
            items: talentRows,
            targetScreen: 'pm_rh_talents',
            targetPmSubScreen: 'talents',
            emptyTitle: l3(language, 'Vivier vide.', 'No talents registered.', 'قاعدة المواهب فارغة.'),
            emptyCtaLabel: l3(language, 'Ajouter un profil', 'Add talent', 'إضافة منشط'),
          },
          {
            id: 'pm-rh-dossier',
            title: l3(language, 'Dossiers & CNI / CCP', 'Dossiers & Compliance', 'الملفات الإدارية'),
            icon: <FileText size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(verifiedTalents.length), label: l3(language, 'conformes', 'ok', 'مطابقة') },
            items: talentRows.slice(0, 3),
            targetScreen: 'pm_rh_dossier',
            targetPmSubScreen: 'dossier',
            emptyTitle: l3(language, 'Aucun dossier.', 'No dossiers yet.', 'لا توجد ملفات.'),
            emptyCtaLabel: l3(language, 'Voir dossiers', 'Open dossiers', 'فتح الملفات'),
          },
          {
            id: 'pm-rh-portal',
            title: l3(language, 'Inscriptions & Portail Candidats', 'Online Candidate Signups', 'بوابة تسجيل المواهب'),
            icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(missions.length), label: l3(language, 'missions', 'jobs', 'مهمات') },
            items: talentRows.slice(0, 3),
            targetScreen: 'website',
            onNavigate: () => openWebsiteInboxAction('talents'),
            emptyTitle: l3(language, 'Aucune candidature en ligne.', 'No online applications.', 'لا توجد ترشحات.'),
            emptyCtaLabel: l3(language, 'Ouvrir Site Web', 'Open Website Inbox', 'فتح الموقع'),
          },
        ],
        quickActions: [
          {
            id: 'rh-talents',
            label: l3(language, 'Annuaire des talents', 'Talent roster', 'قائمة المواهب'),
            icon: <Users size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'pm_rh_talents',
            onClick: () => goPm('pm_rh_talents', 'talents'),
          },
          {
            id: 'rh-walkin',
            label: l3(language, 'Nouvel entretien', 'Walk-in screening', 'تسجيل مرشح'),
            icon: <DoorOpen size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'pm_rh_walkin',
            onClick: () => goPm('pm_rh_walkin', 'walkin'),
          },
        ],
      };
    }

    if (role === 'compta') {
      const checks: HomeHealthCheckItem[] = [
        appSync.check,
        {
          id: 'c-pay',
          label: l3(language, 'Lots de paie', 'Payroll batches', 'حزم الأجور'),
          state: pendingPayrolls.length > 0 ? 'attention' : 'healthy',
          detail: `${pendingPayrolls.length} ${l3(language, 'en attente', 'pending', 'معلقة')}`,
          onClick: () => goPm('pm_compta_payroll', 'payroll'),
        },
        {
          id: 'c-exp',
          label: l3(language, 'Notes de frais', 'Expense audit', 'تدقيق المصاريف'),
          state: pendingExpenses.length > 0 ? 'attention' : 'healthy',
          detail: `${pendingExpenses.length} ${l3(language, 'à auditer', 'to audit', 'للتدقيق')}`,
          onClick: () => goPm('pm_compta_expenses', 'expenses'),
        },
        {
          id: 'c-eq',
          label: l3(language, 'Maintenance matériel', 'Kit maintenance', 'صيانة العتاد'),
          state: maintEquipment.length > 0 ? 'attention' : 'healthy',
          detail: `${maintEquipment.length} ${l3(language, 'en atelier', 'in repair', 'قيد الصيانة')}`,
          onClick: () => goPm('pm_compta_stock', 'stock'),
        },
        {
          id: 'c-ccp',
          label: l3(language, 'Bordereaux CCP', 'CCP slips', 'حوالات CCP'),
          state: 'healthy',
          detail: `${ccpSlips.length} ${l3(language, 'émis', 'issued', 'صادرة')}`,
          onClick: () => goPm('pm_compta_ccp', 'ccp'),
        },
      ];
      return {
        dashboardTarget: null,
        health: {
          summary: l3(
            language,
            `${payrollBatches.length} lot(s) de paie, ${ccpSlips.length} bordereau(x) CCP et ${maintEquipment.length} équipement(s) en maintenance.`,
            `${payrollBatches.length} payroll batch(es), ${ccpSlips.length} CCP slip(s), and ${maintEquipment.length} item(s) in maintenance.`,
            `${payrollBatches.length} حزم أجور، ${ccpSlips.length} حوالات CCP و${maintEquipment.length} معدات بالصيانة.`
          ),
          ctaLabel: l3(language, 'Traiter la paie', 'Run payroll', 'معالجة الأجور'),
          onCtaClick: () => goPm('pm_compta_payroll', 'payroll'),
          checks,
          stats: [
            {
              id: 'cmp-pay',
              value: pendingPayrolls.length,
              label: l3(language, 'Lots ouverts', 'Pending', 'معلقة'),
              onClick: () => goPm('pm_compta_payroll', 'payroll'),
            },
            {
              id: 'cmp-exp',
              value: pendingExpenses.length,
              label: l3(language, 'À auditer', 'To audit', 'للتدقيق'),
              dropdownTitle: l3(language, 'Frais à auditer', 'Expenses to audit', 'مصاريف للتدقيق'),
              dropdownItems: makeApprovalDropdown('pm_compta_expenses', 'expenses'),
              dropdownEmptyLabel: l3(language, 'Aucun frais en attente', 'No pending expenses', 'لا توجد مصاريف معلقة'),
              dropdownFooterLabel: l3(language, 'Ouvrir frais', 'Audit expenses', 'تدقيق المصاريف'),
              onDropdownFooterClick: () => goPm('pm_compta_expenses', 'expenses'),
            },
            {
              id: 'cmp-eq',
              value: maintEquipment.length,
              label: l3(language, 'Maintenance', 'Repair', 'صيانة'),
              onClick: () => goPm('pm_compta_stock', 'stock'),
            },
          ],
          isFreshEmpty,
        },
        priorityCard: {
          id: 'pm-compta-stock',
          title: l3(language, 'Stock Matériel', 'Equipment Inventory', 'مخزون العتاد'),
          icon: <Boxes size={20} strokeWidth={1.8} aria-hidden="true" />,
          statusHint: { value: String(inStockEquipment.length), label: l3(language, 'dispo', 'ready', 'متوفر') },
          items: equipment.slice(0, 3).map((eq) => ({
            id: eq.id,
            primary: eq.title,
            secondary: [eq.assetCode, eq.category].filter(Boolean).join(' · '),
            trailing:
              eq.currentStatus === 'in_stock'
                ? l3(language, 'En stock', 'In stock', 'متوفر')
                : eq.currentStatus === 'deployed_on_mission'
                ? l3(language, 'En mission', 'Deployed', 'في مهمة')
                : l3(language, 'Maintenance', 'Maintenance', 'صيانة'),
            statusTone: eq.currentStatus === 'in_stock' ? 'positive' : 'warning',
          })),
          targetScreen: 'pm_compta_stock',
          targetPmSubScreen: 'stock',
          emptyTitle: l3(language, 'Aucun équipement suivi.', 'No equipment tracked.', 'لا يوجد عتاد مسجل.'),
          emptyCtaLabel: l3(language, 'Voir stock', 'View equipment', 'عرض المخزون'),
        },
        primaryCards: [
          {
            id: 'pm-compta-payroll',
            title: l3(language, 'Paie Missions', 'Mission Payroll', 'رواتب المهمات'),
            icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(payrollBatches.length), label: l3(language, 'lots', 'batches', 'حزم') },
            items: payrollRows,
            targetScreen: 'pm_compta_payroll',
            targetPmSubScreen: 'payroll',
            emptyTitle: l3(language, 'Aucun lot de paie.', 'No payroll batches.', 'لا توجد حزم أجور.'),
            emptyCtaLabel: l3(language, 'Ouvrir paie', 'Open payroll', 'فتح الأجور'),
          },
          {
            id: 'pm-compta-ccp',
            title: l3(language, 'Bordereaux CCP / Algérie Poste', 'CCP Postal Slips', 'حوالات البريد CCP'),
            icon: <FileText size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(ccpSlips.length), label: l3(language, 'fiches', 'slips', 'حوالات') },
            items: ccpSlips.slice(0, 4).map((c) => ({
              id: c.id,
              primary: c.beneficiaryName,
              secondary: `CCP ${c.ccpNumber}-${c.ccpKey}`,
              trailing: formatMoney(c.amountDzd, currency),
              statusTone: 'positive',
            })),
            targetScreen: 'pm_compta_ccp',
            targetPmSubScreen: 'ccp',
            emptyTitle: l3(language, 'Aucun bordereau CCP.', 'No CCP slips generated.', 'لا توجد حوالات.'),
            emptyCtaLabel: l3(language, 'Générer CCP', 'Open CCP', 'فتح الحوالات'),
          },
          {
            id: 'pm-compta-expenses',
            title: l3(language, 'Audit Notes de Frais', 'Audited Expenses', 'تدقيق المصاريف'),
            icon: <Receipt size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(expenses.length), label: l3(language, 'notes', 'claims', 'مصاريف') },
            items: expenseRows,
            targetScreen: 'pm_compta_expenses',
            targetPmSubScreen: 'expenses',
            emptyTitle: l3(language, 'Aucune dépense.', 'No expenses.', 'لا توجد مصاريف.'),
            emptyCtaLabel: l3(language, 'Auditer frais', 'Audit expenses', 'تدقيق المصاريف'),
          },
        ],
        quickActions: [
          {
            id: 'compta-payroll',
            label: l3(language, 'Traiter la paie', 'Run payroll', 'معالجة الرواتب'),
            icon: <Wallet size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'pm_compta_payroll',
            onClick: () => goPm('pm_compta_payroll', 'payroll'),
          },
          {
            id: 'compta-ccp',
            label: l3(language, 'Bordereaux CCP', 'Generate CCP', 'إعداد الحوالات'),
            icon: <FileText size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'pm_compta_ccp',
            onClick: () => goPm('pm_compta_ccp', 'ccp'),
          },
        ],
      };
    }

    if (role === 'account_director') {
      const checks: HomeHealthCheckItem[] = [
        appSync.check,
        {
          id: 'ad-rev',
          label: l3(language, 'Révisions BAT', 'BAT revisions', 'تعديلات BAT'),
          state: revisionBats.length > 0 ? 'unhealthy' : 'healthy',
          detail: `${revisionBats.length} ${l3(language, 'à reprendre', 'requested', 'مطلوبة')}`,
        },
        {
          id: 'ad-pend',
          label: l3(language, 'Approbations', 'Approvals', 'الموافقات'),
          state: pendingApprovals > 0 ? 'attention' : 'healthy',
          detail: `${pendingApprovals} ${l3(language, 'en attente', 'pending', 'معلقة')}`,
        },
        {
          id: 'ad-proj',
          label: l3(language, 'Portefeuille', 'Portfolio', 'المحفظة'),
          state: 'healthy',
          detail: `${activeProjects.length} ${l3(language, 'actifs', 'active', 'نشطة')}`,
          onClick: () => goPm('pm_dir_projects', 'projects'),
        },
        {
          id: 'ad-live',
          label: l3(language, 'Terrain', 'Field ops', 'الميدان'),
          state: 'healthy',
          detail: `${liveMissions.length} ${l3(language, 'en direct', 'live', 'مباشرة')}`,
        },
      ];
      return {
        dashboardTarget: 'pm_dir_dashboard',
        health: {
          summary: l3(
            language,
            `${activeProjects.length} projet(s) suivi(s), ${pendingBats.length} livrable(s) en revue et ${liveMissions.length} mission(s) en direct.`,
            `${activeProjects.length} active project(s), ${pendingBats.length} deliverable(s) in review, and ${liveMissions.length} live mission(s).`,
            `${activeProjects.length} مشاريع نشطة، ${pendingBats.length} مخرجات للمراجعة و${liveMissions.length} مهمات مباشرة.`
          ),
          ctaLabel: l3(language, 'Ouvrir le portefeuille', 'Open portfolio', 'فتح المشاريع'),
          onCtaClick: () => goPm('pm_dir_projects', 'projects'),
          checks,
          stats: [
            {
              id: 'ad-s-proj',
              value: activeProjects.length,
              label: l3(language, 'Projets', 'Projects', 'المشاريع'),
              dropdownTitle: l3(language, 'Projets actifs', 'Active projects', 'المشاريع النشطة'),
              dropdownItems: makeProjectDropdown('pm_dir_projects', 'projects'),
              dropdownEmptyLabel: l3(language, 'Aucun projet actif', 'No active projects', 'لا توجد مشاريع'),
              dropdownFooterLabel: l3(language, 'Voir projets', 'View projects', 'عرض المشاريع'),
              onDropdownFooterClick: () => goPm('pm_dir_projects', 'projects'),
            },
            {
              id: 'ad-s-bat',
              value: revisionBats.length + pendingBats.length,
              label: l3(language, 'Livrables', 'Proofs', 'المخرجات'),
              onClick: () => goPm('pm_dir_projects', 'projects'),
            },
            {
              id: 'ad-s-miss',
              value: liveMissions.length,
              label: l3(language, 'En direct', 'Live ops', 'مباشرة'),
              dropdownTitle: l3(language, 'Missions terrain', 'Field missions', 'المهمات'),
              dropdownItems: makeMissionDropdown('pm_dir_dashboard', 'dashboard'),
              dropdownEmptyLabel: l3(language, 'Aucune mission', 'No missions', 'لا توجد مهمات'),
            },
          ],
          isFreshEmpty,
        },
        priorityCard: {
          id: 'pm-ad-projects',
          title: l3(language, 'Portefeuille Grands Comptes', 'Account Portfolio', 'محفظة العملاء'),
          icon: <Kanban size={20} strokeWidth={1.8} aria-hidden="true" />,
          statusHint: { value: String(projects.length), label: l3(language, 'projets', 'projects', 'مشاريع') },
          items: projectRows,
          targetScreen: 'pm_dir_projects',
          targetPmSubScreen: 'projects',
          emptyTitle: l3(language, 'Aucun projet créé.', 'No projects created.', 'لا توجد مشاريع بعد.'),
          ...(!isReadOnlyAuditor && canAccessNewProject
            ? {
                emptyCtaLabel: l3(language, 'Nouveau projet', 'New project', 'مشروع جديد'),
                onEmptyAction: () => goPm('pm_dir_new_project', 'new_project'),
              }
            : {}),
        },
        primaryCards: [
          {
            id: 'pm-ad-reports',
            title: l3(language, 'Rapports & Marges Clients', 'Reports & Client Margins', 'التقارير والهوامش'),
            icon: <FileText size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(payrollBatches.length), label: l3(language, 'rapports', 'reports', 'تقارير') },
            items: projectRows.slice(0, 3),
            targetScreen: 'pm_dir_projects',
            targetPmSubScreen: 'reports',
            emptyTitle: l3(language, 'Aucun rapport disponible.', 'No reports available.', 'لا توجد تقارير.'),
            emptyCtaLabel: l3(language, 'Ouvrir rapports', 'Open reports', 'فتح التقارير'),
          },
          {
            id: 'pm-ad-clients',
            title: l3(language, 'Comptes Clients', 'Client Accounts', 'حسابات العملاء'),
            icon: <Building2 size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(new Set(projects.map((p) => p.clientName).filter(Boolean)).size), label: l3(language, 'clients', 'clients', 'عملاء') },
            items: projectRows.slice(0, 3),
            targetScreen: 'clients',
            targetPmSubScreen: 'projects',
            emptyTitle: l3(language, 'Aucun client enregistré.', 'No clients yet.', 'لا يوجد عملاء.'),
            emptyCtaLabel: l3(language, 'Voir clients', 'Open clients', 'عرض العملاء'),
          },
          ...(!isReadOnlyAuditor && canAccessNewProject
            ? [
                {
                  id: 'pm-ad-new',
                  title: l3(language, 'Nouveau Brief Client', 'New Client Brief', 'مشروع جديد'),
                  icon: <Briefcase size={20} strokeWidth={1.8} aria-hidden="true" />,
                  statusHint: { value: String(bats.length), label: l3(language, 'livrables', 'proofs', 'ملفات') },
                  items: batRows.slice(0, 3),
                  targetScreen: 'pm_dir_new_project' as const,
                  targetPmSubScreen: 'new_project',
                  emptyTitle: l3(language, 'Prêt pour un nouveau brief.', 'Ready for a new brief.', 'جاهز لمشروع جديد.'),
                  emptyCtaLabel: l3(language, 'Lancer projet', 'Launch project', 'إطلاق مشروع'),
                },
              ]
            : []),
        ],
        quickActions: [
          ...(!isReadOnlyAuditor && canAccessNewProject
            ? [
                {
                  id: 'ad-new-project',
                  label: l3(language, 'Nouveau projet', 'New project', 'مشروع جديد'),
                  icon: <Kanban size={16} strokeWidth={1.75} aria-hidden="true" />,
                  targetScreen: 'pm_dir_new_project' as const,
                  onClick: () => goPm('pm_dir_new_project', 'new_project'),
                },
              ]
            : []),
          {
            id: 'ad-reports',
            label: l3(language, 'Rapports & Marges', 'Reports & Margins', 'التقارير والهوامش'),
            icon: <FileText size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'pm_dir_projects',
            onClick: () => goPm('pm_dir_projects', 'reports'),
          },
        ],
      };
    }

    if (role === 'cfo_auditor') {
      const checks: HomeHealthCheckItem[] = [
        appSync.check,
        {
          id: 'cfo-app',
          label: l3(language, 'Arbitrages', 'Approvals', 'الموافقات'),
          state: pendingApprovals > 0 ? 'attention' : 'healthy',
          detail: `${pendingApprovals} ${l3(language, 'en attente', 'pending', 'معلقة')}`,
          onClick: () => goPm('pm_dir_approvals', 'approvals'),
        },
        {
          id: 'cfo-pay',
          label: l3(language, 'Paies en attente', 'Pending payroll', 'الأجور المعلقة'),
          state: pendingPayrolls.length > 0 ? 'attention' : 'healthy',
          detail: `${pendingPayrolls.length} ${l3(language, 'lots', 'batches', 'حزم')}`,
          onClick: () => goPm('pm_compta_receivables', 'receivables'),
        },
        {
          id: 'cfo-exp',
          label: l3(language, 'Justificatifs frais', 'Expense claims', 'المصاريف'),
          state: pendingExpenses.length > 0 ? 'attention' : 'healthy',
          detail: `${pendingExpenses.length} ${l3(language, 'à contrôler', 'to audit', 'للمراجعة')}`,
          onClick: () => goPm('pm_compta_expenses', 'expenses'),
        },
        {
          id: 'cfo-proj',
          label: l3(language, 'Contrôle marges', 'Margin watch', 'مراقبة الهوامش'),
          state: 'healthy',
          detail: `${projects.length} ${l3(language, 'projets', 'projects', 'مشاريع')}`,
          onClick: () => goPm('pm_dir_reports', 'reports'),
        },
      ];
      return {
        dashboardTarget: 'pm_dir_dashboard',
        health: {
          summary: l3(
            language,
            `${pendingApprovals} dossier(s) en attente d’arbitrage, ${payrollBatches.length} lot(s) de paie et ${expenses.length} justificatif(s) suivis.`,
            `${pendingApprovals} item(s) awaiting review, ${payrollBatches.length} payroll batch(es), and ${expenses.length} expense claim(s).`,
            `${pendingApprovals} ملفات للمراجعة، ${payrollBatches.length} حزم أجور و${expenses.length} مصاريف.`
          ),
          ctaLabel: l3(language, 'Ouvrir les validations', 'Open approvals', 'عرض الموافقات'),
          onCtaClick: () => goPm('pm_dir_approvals', 'approvals'),
          checks,
          stats: [
            {
              id: 'cfo-s-app',
              value: pendingApprovals,
              label: l3(language, 'Arbitrages', 'Pending', 'معلقات'),
              dropdownTitle: l3(language, 'Dossiers à valider', 'Items to approve', 'ملفات للموافقة'),
              dropdownItems: makeApprovalDropdown('pm_dir_approvals', 'approvals'),
              dropdownEmptyLabel: l3(language, 'Tout est contrôlé', 'All clear', 'كل شيء معتمد'),
              dropdownFooterLabel: l3(language, 'File des validations', 'Open approvals', 'قائمة الموافقات'),
              onDropdownFooterClick: () => goPm('pm_dir_approvals', 'approvals'),
            },
            {
              id: 'cfo-s-pay',
              value: pendingPayrolls.length,
              label: l3(language, 'Paies', 'Payroll', 'الأجور'),
              onClick: () => goPm('pm_compta_receivables', 'receivables'),
            },
            {
              id: 'cfo-s-exp',
              value: pendingExpenses.length,
              label: l3(language, 'Frais', 'Expenses', 'المصاريف'),
              onClick: () => goPm('pm_compta_expenses', 'expenses'),
            },
          ],
          isFreshEmpty,
        },
        priorityCard: {
          id: 'pm-cfo-approvals',
          title: l3(language, 'Contrôle & Approbations', 'Audit Approvals', 'اعتمادات التدقيق'),
          icon: <ShieldCheck size={20} strokeWidth={1.8} aria-hidden="true" />,
          statusHint: { value: String(expenses.length + payrollBatches.length), label: l3(language, 'dossiers', 'items', 'ملفات') },
          items: expenseRows.slice(0, 3),
          targetScreen: 'pm_dir_approvals',
          targetPmSubScreen: 'approvals',
          emptyTitle: l3(language, 'Tout est contrôlé.', 'No pending items.', 'لا توجد معلقات.'),
          emptyCtaLabel: l3(language, 'Voir arbitrages', 'View approvals', 'عرض المعلقات'),
        },
        primaryCards: [
          {
            id: 'pm-cfo-reports',
            title: l3(language, 'Rapports P&L & Marges', 'Executive P&L Reports', 'التقارير المالية'),
            icon: <FileText size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(projects.length), label: l3(language, 'projets', 'projects', 'مشاريع') },
            items: projectRows.slice(0, 3),
            targetScreen: 'pm_dir_reports',
            targetPmSubScreen: 'reports',
            emptyTitle: l3(language, 'Aucun rapport disponible.', 'No reports available.', 'لا توجد تقارير.'),
            emptyCtaLabel: l3(language, 'Ouvrir rapports', 'Open reports', 'فتح التقارير'),
          },
          {
            id: 'pm-cfo-expenses',
            title: l3(language, 'Audit Notes de Frais', 'Audited Expenses', 'تدقيق المصاريف'),
            icon: <Receipt size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(expenses.length), label: l3(language, 'notes', 'claims', 'مصاريف') },
            items: expenseRows,
            targetScreen: 'pm_compta_expenses',
            targetPmSubScreen: 'expenses',
            emptyTitle: l3(language, 'Aucune dépense.', 'No expenses.', 'لا توجد مصاريف.'),
            emptyCtaLabel: l3(language, 'Voir frais', 'Inspect expenses', 'عرض المصاريف'),
          },
          {
            id: 'pm-cfo-receivables',
            title: l3(language, 'Créances & Encaissements', 'Receivables & Cash', 'المستحقات والتحصيل'),
            icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
            statusHint: { value: String(payrollBatches.length), label: l3(language, 'lots', 'batches', 'حزم') },
            items: payrollRows,
            targetScreen: 'pm_compta_receivables',
            targetPmSubScreen: 'receivables',
            emptyTitle: l3(language, 'Aucun encaissement suivi.', 'No receivables.', 'لا توجد مستحقات.'),
            emptyCtaLabel: l3(language, 'Voir créances', 'View receivables', 'عرض المستحقات'),
          },
        ],
        quickActions: [
          {
            id: 'cfo-approvals',
            label: l3(language, 'File des validations', 'Approvals queue', 'قائمة الموافقات'),
            icon: <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'pm_dir_approvals',
            onClick: () => goPm('pm_dir_approvals', 'approvals'),
          },
          {
            id: 'cfo-reports',
            label: l3(language, 'Rapports P&L', 'P&L reports', 'التقارير المالية'),
            icon: <FileText size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'pm_dir_reports',
            onClick: () => goPm('pm_dir_reports', 'reports'),
          },
        ],
      };
    }

    // Default: direction
    const dirChecks: HomeHealthCheckItem[] = [
      appSync.check,
      {
        id: 'dir-approvals',
        label: l3(language, 'Validations', 'Approvals', 'الموافقات'),
        state: pendingApprovals > 0 ? 'attention' : 'healthy',
        detail: `${pendingApprovals} ${l3(language, 'en attente', 'pending', 'معلقة')}`,
        onClick: () => goPm('pm_dir_projects', 'approvals'),
      },
      {
        id: 'dir-bat',
        label: l3(language, 'Révisions BAT', 'BAT revisions', 'تعديلات BAT'),
        state: revisionBats.length > 0 ? 'unhealthy' : 'healthy',
        detail: `${revisionBats.length} ${l3(language, 'demandée(s)', 'requested', 'مطلوبة')}`,
        onClick: () => goPm('pm_dir_projects', 'projects'),
      },
      {
        id: 'dir-missions',
        label: l3(language, 'Missions terrain', 'Field ops', 'الميدان'),
        state: 'healthy',
        detail: `${liveMissions.length} ${l3(language, 'en direct', 'live', 'مباشرة')}`,
      },
      {
        id: 'dir-eq',
        label: l3(language, 'Matériel', 'Equipment', 'العتاد'),
        state: maintEquipment.length > 0 ? 'attention' : 'healthy',
        detail: `${maintEquipment.length} ${l3(language, 'maintenance', 'in repair', 'صيانة')}`,
      },
    ];
    return {
      dashboardTarget: 'pm_dir_dashboard',
      health: {
        summary:
          pendingApprovals > 0
            ? l3(
                language,
                `${pendingApprovals} validation(s) financière(s) en attente sur ${activeProjects.length} projet(s) actif(s) et ${liveMissions.length} mission(s) en direct.`,
                `${pendingApprovals} financial sign-off(s) waiting across ${activeProjects.length} active project(s) and ${liveMissions.length} live mission(s).`,
                `${pendingApprovals} موافقات مالية منتظرة عبر ${activeProjects.length} مشاريع نشطة و${liveMissions.length} مهمات مباشرة.`
              )
            : l3(
                language,
                `Toutes les notes de frais et paies sont validées. ${activeProjects.length} projet(s) actif(s) et ${liveMissions.length} mission(s) en direct.`,
                `All expenses and payroll batches are approved. ${activeProjects.length} active project(s) and ${liveMissions.length} live mission(s).`,
                `جميع المصاريف والأجور معتمدة. ${activeProjects.length} مشاريع نشطة و${liveMissions.length} مهمات مباشرة.`
              ),
        ctaLabel:
          pendingApprovals > 0
            ? l3(language, 'Traiter les validations', 'Review approvals', 'مراجعة الموافقات')
            : l3(language, 'Ouvrir l’analytique', 'Open analytics', 'فتح التحليلات'),
        onCtaClick: () =>
          pendingApprovals > 0
            ? goPm('pm_dir_projects', 'approvals')
            : goPm('pm_dir_dashboard', 'dashboard'),
        checks: dirChecks,
        stats: [
          {
            id: 'dir-s-app',
            value: pendingApprovals,
            label: l3(language, 'Validations', 'Approvals', 'الموافقات'),
            dropdownTitle: l3(language, 'À approuver', 'Pending approvals', 'بانتظار الموافقة'),
            dropdownItems: makeApprovalDropdown('pm_dir_projects', 'approvals'),
            dropdownEmptyLabel: l3(language, 'Tout est validé', 'All clear', 'كل شيء معتمد'),
            dropdownFooterLabel: l3(language, 'Voir validations', 'View approvals', 'عرض الموافقات'),
            onDropdownFooterClick: () => goPm('pm_dir_projects', 'approvals'),
          },
          {
            id: 'dir-s-proj',
            value: activeProjects.length,
            label: l3(language, 'Projets', 'Projects', 'المشاريع'),
            dropdownTitle: l3(language, 'Projets actifs', 'Active projects', 'المشاريع النشطة'),
            dropdownItems: makeProjectDropdown('pm_dir_projects', 'projects'),
            dropdownEmptyLabel: l3(language, 'Aucun projet actif', 'No active projects', 'لا توجد مشاريع'),
            dropdownFooterLabel: l3(language, 'Portefeuille projets', 'Open projects', 'فتح المشاريع'),
            onDropdownFooterClick: () => goPm('pm_dir_projects', 'projects'),
          },
          {
            id: 'dir-s-miss',
            value: liveMissions.length,
            label: l3(language, 'En direct', 'Live ops', 'مباشرة'),
            dropdownTitle: l3(language, 'Missions terrain', 'Field missions', 'المهمات'),
            dropdownItems: makeMissionDropdown('pm_dir_dashboard', 'dashboard'),
            dropdownEmptyLabel: l3(language, 'Aucune mission active', 'No live missions', 'لا توجد مهمات'),
          },
        ],
        isFreshEmpty,
      },
      priorityCard: {
        id: 'pm-dir-approvals',
        title: l3(language, 'Circuit Approbations', 'Direction Approvals', 'اعتماد المدفوعات'),
        icon: <ShieldCheck size={20} strokeWidth={1.8} aria-hidden="true" />,
        statusHint: { value: String(expenses.length), label: l3(language, 'dossiers', 'items', 'ملفات') },
        items: expenseRows.slice(0, 3),
        targetScreen: 'pm_dir_projects',
        targetPmSubScreen: 'approvals',
        emptyTitle: l3(language, 'Tout est validé.', 'No pending approvals.', 'لا توجد موافقات معلقة.'),
        emptyCtaLabel: l3(language, 'Voir validations', 'View approvals', 'عرض الموافقات'),
      },
      primaryCards: [
        {
          id: 'pm-dir-projects',
          title: l3(language, 'Portefeuille Projets', 'Projects Portfolio', 'محفظة المشاريع'),
          icon: <Kanban size={20} strokeWidth={1.8} aria-hidden="true" />,
          statusHint: { value: String(projects.length), label: l3(language, 'total', 'total', 'إجمالي') },
          items: projectRows,
          targetScreen: 'pm_dir_projects',
          targetPmSubScreen: 'projects',
          emptyTitle: l3(language, 'Aucun projet créé.', 'No projects created.', 'لا توجد مشاريع بعد.'),
          ...(!isReadOnlyAuditor && canAccessNewProject
            ? {
                emptyCtaLabel: l3(language, 'Nouveau projet', 'New project', 'مشروع جديد'),
                onEmptyAction: () => goPm('pm_dir_new_project', 'new_project'),
              }
            : {}),
        },
        {
          id: 'pm-dir-reports',
          title: l3(language, 'Rapports P&L & Marges', 'Executive P&L Reports', 'التقارير المالية'),
          icon: <FileText size={20} strokeWidth={1.8} aria-hidden="true" />,
          statusHint: { value: String(payrollBatches.length), label: l3(language, 'lots', 'batches', 'حزم') },
          items: payrollRows,
          targetScreen: 'pm_dir_projects',
          targetPmSubScreen: 'reports',
          emptyTitle: l3(language, 'Aucun rapport disponible.', 'No reports available.', 'لا توجد تقارير.'),
          emptyCtaLabel: l3(language, 'Ouvrir rapports', 'Open reports', 'فتح التقارير'),
        },
        {
          id: 'pm-dir-clients',
          title: l3(language, 'Comptes Clients', 'Client Accounts', 'حسابات العملاء'),
          icon: <Building2 size={20} strokeWidth={1.8} aria-hidden="true" />,
          statusHint: { value: String(new Set(projects.map((p) => p.clientName).filter(Boolean)).size), label: l3(language, 'comptes', 'clients', 'عملاء') },
          items: projectRows.slice(0, 3),
          targetScreen: 'clients',
          targetPmSubScreen: 'projects',
          emptyTitle: l3(language, 'Aucun compte client.', 'No client accounts.', 'لا يوجد عملاء.'),
          emptyCtaLabel: l3(language, 'Voir clients', 'Open clients', 'عرض العملاء'),
        },
      ],
      quickActions: [
        ...(!isReadOnlyAuditor && canAccessNewProject
          ? [
              {
                id: 'dir-new-project',
                label: l3(language, 'Nouveau projet', 'New project', 'مشروع جديد'),
                icon: <Kanban size={16} strokeWidth={1.75} aria-hidden="true" />,
                targetScreen: 'pm_dir_new_project' as const,
                onClick: () => goPm('pm_dir_new_project', 'new_project'),
              },
            ]
          : []),
        {
          id: 'dir-approvals',
          label: l3(language, 'File des validations', 'Approvals queue', 'قائمة الموافقات'),
          icon: <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />,
          targetScreen: 'pm_dir_projects',
          onClick: () => goPm('pm_dir_projects', 'approvals'),
        },
        ...(canAccessStaff
          ? [
              {
                id: 'dir-agency-team',
                label: l3(language, 'Équipe Agence', 'Agency Team', 'فريق الوكالة'),
                icon: <Users size={16} strokeWidth={1.75} aria-hidden="true" />,
                targetScreen: 'staff' as const,
                onClick: () => setScreenAction('staff'),
              },
            ]
          : []),
      ],
    };
  }, [
    role,
    isReadOnlyAuditor,
    canAccessNewProject,
    canAccessStaff,
    language,
    currency,
    projects,
    printOrders,
    bats,
    talents,
    missions,
    attendances,
    expenses,
    payrollBatches,
    ccpSlips,
    equipment,
    pendingApprovals,
    projectRows,
    batRows,
    printRows,
    missionRows,
    talentRows,
    payrollRows,
    expenseRows,
    networkMode,
    isSyncing,
  ]);

  const historique = useMemo(
    () =>
      buildProjectMilestoneHistorique({
        language,
        currency,
        branchName,
        role,
        projects,
        printOrders,
        bats,
        missions,
        attendances,
        expenses,
        payrollBatches,
        ccpSlips,
        equipment,
        talents,
      }),
    [language, currency, branchName, role, projects, printOrders, bats, missions, attendances, expenses, payrollBatches, ccpSlips, equipment, talents]
  );

  const priorityCardNode = (
    <HomePreviewCard config={{ ...roleConfig.priorityCard, tone: 'brown' }} />
  );

  const pmAppSync = buildAppSyncCheck(networkMode, isSyncing, language);
  const pmVerdict = resolveHealthVerdict(
    roleConfig.health.checks,
    roleConfig.health.isFreshEmpty,
    pmAppSync.isOffline
  );

  return (
    <HomeShell
      roleKey={role}
      quickActions={roleConfig.quickActions}
      dashboardTarget={canAccessDashboard ? roleConfig.dashboardTarget : null}
      dashboardIcon={<BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />}
      onNavigateDashboard={
        canAccessDashboard && roleConfig.dashboardTarget
          ? () => {
              setScreenAction('pm_dir_dashboard');
              setActivePmSubScreenAction('dashboard');
            }
          : undefined
      }
      testId={`home-project-${role}`}
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.project_milestone}
        heroChildren={
          <HomeHealthCard
            state={pmVerdict}
            headline={getHealthVerdictHeadline(pmVerdict, language)}
            summary={roleConfig.health.summary}
            appStatusLabel={pmAppSync.appStatusLabel}
            ctaLabel={roleConfig.health.ctaLabel}
            onCtaClick={roleConfig.health.onCtaClick}
            checks={roleConfig.health.checks}
            stats={roleConfig.health.stats}
          />
        }
        priorityTitle={l3(language, 'Priorités Immédiates', 'Role Priority Queue', 'الأولويات العاجلة')}
        priorityChildren={priorityCardNode}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces Opérationnels', 'Agency Spaces', 'أقسام الوكالة')}
        displacedPriorityCard={priorityCardNode}
      >
        {roleConfig.primaryCards.map((card, idx) => (
          <HomePreviewCard
            key={card.id}
            config={{
              ...card,
              tone: card.tone || (idx === 0 ? 'terracotta' : idx % 2 === 1 ? 'lavender' : 'brown'),
            }}
          />
        ))}
      </HomeOperationalRow>
    </HomeShell>
  );
};

// ============================================================================
// 6. VENUE & RENTALS (rental_booking) — 4-Row Bento Home
// ============================================================================
export const VenueHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessDashboard = useCanAccessScreen('dashboard');
  const canAccessRegistrations = useCanAccessScreen('registrations');
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessShop = useCanAccessScreen('shop');
  const canAccessMembers = useCanAccessScreen('members');
  const canAccessFinance = useCanAccessScreen('finance');
  const { role, currency, branchName, units, bookings, renters, deposits, networkMode, isSyncing } = useAtriumSelector(
    (s) => ({
      role: s.activeRentalRole || 'owner',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'Espaces',
      units: selectCurrentRentableUnitsFromState(s),
      bookings: selectCurrentRentalBookingsFromState(s),
      renters: selectCurrentRentalRentersFromState(s),
      deposits: selectCurrentSecurityDepositsFromState(s),
      networkMode: s.networkMode,
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const heldDepositsTotal = useMemo(
    () => deposits.filter((d) => d.status === 'Held').reduce((sum, d) => sum + d.amount, 0),
    [deposits]
  );

  const bookingRows: HomePreviewRow[] = useMemo(
    () =>
      bookings.slice(0, 4).map((b) => ({
        id: b.id,
        primary: `${b.unitName} · ${b.renterName}`,
        secondary: [b.purpose, b.startDateTime?.slice(0, 10)].filter(Boolean).join(' · '),
        trailing: formatMoney(b.totalAmount, currency),
        statusTone: b.status === 'CheckedIn' || b.status === 'Confirmed' ? 'positive' : b.status === 'Cancelled' ? 'danger' : 'warning',
      })),
    [bookings, currency]
  );

  const unitRows: HomePreviewRow[] = useMemo(
    () =>
      units.slice(0, 4).map((u) => ({
        id: u.id,
        primary: `${u.code} · ${u.name}`,
        secondary: `${u.type} · ${u.capacity} pers.`,
        trailing: `${formatMoney(u.hourlyRate, currency)}/h`,
        statusTone: u.status === 'Available' ? 'positive' : u.status === 'Maintenance' ? 'danger' : 'warning',
      })),
    [units, currency]
  );

  const renterRows: HomePreviewRow[] = useMemo(
    () =>
      renters.slice(0, 3).map((r) => ({
        id: r.id,
        primary: r.fullName,
        secondary: [r.companyName, r.phone].filter(Boolean).join(' · '),
        trailing: `${r.totalBookings} rés.`,
        statusTone: 'neutral',
      })),
    [renters]
  );

  const depositRows: HomePreviewRow[] = useMemo(
    () =>
      deposits.slice(0, 3).map((d) => ({
        id: d.id,
        primary: d.renterName,
        secondary: [d.unitName, d.paymentMethod].join(' · '),
        trailing: formatMoney(d.amount, currency),
        statusTone: d.status === 'Held' ? 'warning' : d.status === 'Released' ? 'positive' : 'danger',
      })),
    [deposits, currency]
  );

  const historique = useMemo(
    () =>
      buildVenueHistorique({
        language,
        currency,
        branchName,
        bookings,
        deposits,
        units,
        renters,
      }),
    [language, currency, branchName, bookings, deposits, units, renters]
  );

  const venueHealth = useMemo(() => {
    const now = new Date();
    const tentativeBookings = bookings.filter((b) => b.status === 'Tentative');
    const confirmedBookings = bookings.filter((b) => b.status === 'Confirmed' || b.status === 'CheckedIn');
    const todayBookings = bookings.filter((b) => isSameLocalDay(b.startDateTime, now));
    const availableUnits = units.filter((u) => u.status === 'Available');
    const maintUnits = units.filter((u) => u.status === 'Maintenance');
    const heldDeposits = deposits.filter((d) => d.status === 'Held');
    const isFreshEmpty = bookings.length === 0 && units.length === 0 && renters.length === 0;
    const appSync = buildAppSyncCheck(networkMode, isSyncing, language);

    const checks: HomeHealthCheckItem[] = [
      appSync.check,
      {
        id: 'venue-maint',
        label: l3(language, 'Maintenance salles', 'Unit maintenance', 'صيانة القاعات'),
        state:
          maintUnits.length > 0 && availableUnits.length === 0
            ? 'unhealthy'
            : maintUnits.length > 0
            ? 'attention'
            : 'healthy',
        detail: `${maintUnits.length} ${l3(language, 'indisponible(s)', 'in repair', 'قيد الصيانة')}`,
        onClick: canAccessShop ? () => setScreenAction('shop') : undefined,
      },
      {
        id: 'venue-tentative',
        label: l3(language, 'À confirmer', 'Tentative', 'بانتظار التأكيد'),
        state: tentativeBookings.length > 0 ? 'attention' : 'healthy',
        detail: `${tentativeBookings.length} ${l3(language, 'option(s)', 'pending', 'معلقة')}`,
        onClick: canAccessRegistrations ? () => setScreenAction('registrations') : undefined,
      },
      {
        id: 'venue-deposits',
        label: l3(language, 'Cautions actives', 'Held deposits', 'الضمانات'),
        state: heldDeposits.length > 0 ? 'attention' : 'healthy',
        detail: `${heldDeposits.length} · ${formatMoney(heldDepositsTotal, currency)}`,
        onClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
      },
      {
        id: 'venue-today',
        label: l3(language, 'Planning du jour', 'Today schedule', 'جدول اليوم'),
        state: 'healthy',
        detail: `${todayBookings.length} ${l3(language, 'réservation(s)', 'bookings', 'حجوزات')}`,
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
    ];

    const verdict = resolveHealthVerdict(checks, isFreshEmpty, appSync.isOffline);
    const headline = getHealthVerdictHeadline(verdict, language);

    const summary =
      maintUnits.length > 0 && availableUnits.length === 0
        ? l3(
            language,
            `Toutes les salles (${maintUnits.length}) sont en maintenance et ${todayBookings.length} réservation(s) sont prévues aujourd’hui.`,
            `All ${maintUnits.length} space(s) are in maintenance with ${todayBookings.length} booking(s) scheduled today.`,
            `جميع القاعات (${maintUnits.length}) قيد الصيانة مع ${todayBookings.length} حجوزات اليوم.`
          )
        : tentativeBookings.length > 0
        ? l3(
            language,
            `${tentativeBookings.length} réservation(s) à confirmer. ${availableUnits.length}/${units.length} espace(s) libre(s) et ${formatMoney(heldDepositsTotal, currency)} de cautions.`,
            `${tentativeBookings.length} tentative booking(s) awaiting confirmation. ${availableUnits.length}/${units.length} space(s) free and ${formatMoney(heldDepositsTotal, currency)} held in deposits.`,
            `${tentativeBookings.length} حجوزات بانتظار التأكيد. ${availableUnits.length}/${units.length} قاعات متاحة و${formatMoney(heldDepositsTotal, currency)} ضمانات.`
          )
        : l3(
            language,
            `${availableUnits.length}/${units.length} espace(s) libre(s), ${todayBookings.length} réservation(s) aujourd’hui et ${formatMoney(heldDepositsTotal, currency)} de cautions.`,
            `${availableUnits.length}/${units.length} space(s) free, ${todayBookings.length} booking(s) today, and ${formatMoney(heldDepositsTotal, currency)} held in deposits.`,
            `${availableUnits.length}/${units.length} قاعات متاحة، ${todayBookings.length} حجوزات اليوم و${formatMoney(heldDepositsTotal, currency)} ضمانات.`
          );

    const nextSlotHint = formatNextSlotHint(
      bookings
        .filter((b) => b.status === 'Confirmed' || b.status === 'Tentative' || b.status === 'CheckedIn')
        .map((b) => ({ date: b.startDateTime })),
      now,
      language,
      l3(language, 'réserv.', 'booked', 'حجز')
    );

    const stats: HomeHealthStat[] = [
      {
        id: 'venue-s-today',
        value: todayBookings.length,
        label: l3(language, 'Aujourd’hui', 'Today', 'اليوم'),
        dropdownTitle: l3(language, 'Réservations du jour', 'Today’s bookings', 'حجوزات اليوم'),
        dropdownItems: todayBookings.slice(0, 5).map((b) => ({
          id: b.id,
          primary: `${b.unitName} · ${b.renterName}`,
          secondary: b.purpose,
          trailing: formatMoney(b.totalAmount, currency),
          state: b.status === 'Tentative' ? 'attention' : 'healthy',
          onClick: () => setScreenAction(canAccessScheduler ? 'scheduler' : 'registrations'),
        })),
        dropdownEmptyLabel: l3(language, 'Aucune réservation aujourd’hui', 'No bookings today', 'لا توجد حجوزات اليوم'),
        dropdownFooterLabel: l3(language, 'Ouvrir planning', 'Open timeline', 'عرض الجدول'),
        onDropdownFooterClick: () => setScreenAction('scheduler'),
      },
      {
        id: 'venue-s-tent',
        value: tentativeBookings.length,
        label: l3(language, 'À confirmer', 'Tentative', 'للتأكيد'),
        dropdownTitle: l3(language, 'Options en attente', 'Tentative options', 'حجوزات قيد التأكيد'),
        dropdownItems: tentativeBookings.slice(0, 5).map((b) => ({
          id: b.id,
          primary: `${b.unitName} · ${b.renterName}`,
          secondary: b.startDateTime?.slice(0, 10),
          trailing: formatMoney(b.totalAmount, currency),
          state: 'attention',
          onClick: () => setScreenAction('registrations'),
        })),
        dropdownEmptyLabel: l3(language, 'Toutes les options confirmées', 'No tentative bookings', 'جميع الحجوزات مؤكدة'),
        dropdownFooterLabel: l3(language, 'Voir réservations', 'View bookings', 'عرض الحجوزات'),
        onDropdownFooterClick: () => setScreenAction('registrations'),
      },
      {
        id: 'venue-s-dep',
        value: heldDeposits.length,
        label: l3(language, 'Cautions', 'Deposits', 'الضمانات'),
        onClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
      },
    ];

    return {
      verdict,
      headline,
      summary,
      appStatusLabel: appSync.appStatusLabel,
      checks,
      stats,
      nextSlotHint,
      confirmedCount: confirmedBookings.length,
      availableCount: availableUnits.length,
    };
  }, [
    bookings,
    units,
    renters,
    deposits,
    heldDepositsTotal,
    currency,
    language,
    networkMode,
    isSyncing,
    canAccessShop,
    canAccessRegistrations,
    canAccessFinance,
    canAccessScheduler,
  ]);

  const quickActions: HomeQuickAction[] = [
    ...(!isReadOnlyAuditor && canAccessRegistrations
      ? [
          {
            id: 'venue-booking',
            label: l3(language, 'Nouvelle réservation', 'New booking', 'حجز جديد'),
            icon: <ClipboardList size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'registrations' as const,
            onClick: () => setScreenAction('registrations'),
          },
        ]
      : []),
    ...(canAccessScheduler
      ? [
          {
            id: 'venue-timeline',
            label: l3(language, 'Planning des salles', 'Venue timeline', 'مخطط القاعات'),
            icon: <Calendar size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'scheduler' as const,
            onClick: () => setScreenAction('scheduler'),
          },
        ]
      : []),
  ];

  const priorityCardNode = (
    <HomePreviewCard
      config={{
        id: 'venue-timeline',
        tone: 'brown',
        title: l3(language, 'Planning Chronologique', 'Booking Timeline', 'الجدول الزمني'),
        icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
        statusHint: venueHealth.nextSlotHint,
        items: bookingRows.slice(0, 3),
        targetScreen: 'scheduler',
        emptyTitle: l3(language, 'Aucune occupation prévue.', 'No scheduled slots.', 'لا توجد حجوزات مبرمجة.'),
        emptyCtaLabel: l3(language, 'Voir planning', 'Open timeline', 'عرض الجدول'),
      }}
    />
  );

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget={canAccessDashboard ? 'dashboard' : 'scheduler'}
      dashboardIcon={
        canAccessDashboard
          ? <BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />
          : <Calendar size={18} strokeWidth={1.75} aria-hidden="true" />
      }
      testId="home-venue"
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.rental_booking}
        heroChildren={
          <HomeHealthCard
            state={venueHealth.verdict}
            headline={venueHealth.headline}
            summary={venueHealth.summary}
            appStatusLabel={venueHealth.appStatusLabel}
            ctaLabel={l3(language, 'Ouvrir le planning', 'Open timeline', 'عرض الجدول')}
            onCtaClick={() => setScreenAction(canAccessScheduler ? 'scheduler' : 'registrations')}
            checks={venueHealth.checks}
            stats={venueHealth.stats}
          />
        }
        priorityTitle={l3(language, 'Planning Chronologique', 'Booking Timeline', 'الجدول الزمني')}
        priorityChildren={priorityCardNode}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces & Locations', 'Venue Spaces', 'مساحات التأجير')}
        displacedPriorityCard={priorityCardNode}
      >
        {canAccessRegistrations && (
          <HomePreviewCard
            config={{
              id: 'venue-bookings',
              tone: 'terracotta',
              title: l3(language, 'Réservations', 'Bookings', 'الحجوزات'),
              icon: <ClipboardList size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: { value: String(venueHealth.confirmedCount), label: l3(language, 'confirm.', 'conf.', 'مؤكدة') },
              items: bookingRows,
              targetScreen: 'registrations',
              emptyTitle: l3(language, 'Aucune réservation.', 'No bookings yet.', 'لا توجد حجوزات بعد.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Créer réservation', 'New booking', 'إنشاء حجز') : undefined,
            }}
          />
        )}

        {canAccessShop && (
          <HomePreviewCard
            config={{
              id: 'venue-units',
              tone: 'lavender',
              title: l3(language, 'Salles & Équipements', 'Rentable Units', 'القاعات والوحدات'),
              icon: <DoorOpen size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: { value: String(venueHealth.availableCount), label: l3(language, 'libres', 'free', 'متاحة') },
              items: unitRows,
              targetScreen: 'shop',
              emptyTitle: l3(language, 'Aucun espace configuré.', 'No rentable units yet.', 'لا توجد قاعات مضافة.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Ajouter espace', 'Add unit', 'إضافة وحدة') : undefined,
            }}
          />
        )}

        {canAccessMembers && (
          <HomePreviewCard
            config={{
              id: 'venue-renters',
              tone: 'brown',
              title: l3(language, 'Locataires & Organisateurs', 'Renters Directory', 'دليل المستأجرين'),
              icon: <Users size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: { value: String(renters.length), label: l3(language, 'clients', 'renters', 'مستأجر') },
              items: renterRows,
              targetScreen: 'members',
              emptyTitle: l3(language, 'Aucun locataire.', 'No renters listed.', 'لا يوجد مستأجرون.'),
              emptyCtaLabel: l3(language, 'Voir répertoire', 'Open directory', 'فتح الدليل'),
            }}
          />
        )}

        {canAccessFinance && (
          <HomePreviewCard
            config={{
              id: 'venue-finance',
              tone: 'lavender',
              title: l3(language, 'Cautions & Finance', 'Deposits & Cash', 'الضمانات والمالية'),
              icon: <ShieldCheck size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: { value: String(deposits.length), label: l3(language, 'cautions', 'deposits', 'ضمانات') },
              items: depositRows,
              targetScreen: 'finance',
              emptyTitle: l3(language, 'Aucune caution active.', 'No deposits recorded.', 'لا توجد ضمانات.'),
              emptyCtaLabel: l3(language, 'Gérer cautions', 'Open finance', 'فتح المالية'),
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};

// ============================================================================
// 7. FREELANCE & SOLO STUDIO (freelance_solo) — 4-Row Bento Home
// ============================================================================
export const FreelanceHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessDashboard = useCanAccessScreen('dashboard');
  const canAccessAnalytics = useCanAccessScreen('analytics');
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessShop = useCanAccessScreen('shop');
  const canAccessRegistrations = useCanAccessScreen('registrations');
  const canAccessMembers = useCanAccessScreen('members');
  const {
    role,
    currency,
    branchName,
    clients,
    projects,
    timeLogs,
    invoices,
    proposals,
    networkMode,
    isSyncing,
  } = useAtriumSelector(
    (s) => ({
      role: s.activeFreelanceRole || 'owner',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'EUR',
      branchName: selectCurrentBranchFromState(s)?.name || 'Studio Solo',
      clients: selectCurrentFreelanceClientsFromState(s),
      projects: selectCurrentFreelanceProjectsFromState(s),
      timeLogs: selectCurrentTimeLogsFromState(s),
      invoices: selectCurrentFreelanceInvoicesFromState(s),
      proposals: selectCurrentFreelanceProposalsFromState(s),
      networkMode: s.networkMode,
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );
  const timerPreview = useTimerSelector(
    (timer) => ({
      isRunning: Boolean(timer?.isRunning),
      projectTitle: timer?.projectTitle || '',
      elapsedMinutes: Math.floor((timer?.elapsedSeconds || 0) / 60),
    }),
    shallowEqualObjects
  );

  const unpaidTotal = useMemo(
    () =>
      invoices
        .filter((i) => i.status === 'Sent' || i.status === 'Overdue')
        .reduce((sum, i) => sum + i.totalAmount, 0),
    [invoices]
  );

  const projectRows: HomePreviewRow[] = useMemo(
    () =>
      projects.slice(0, 4).map((p) => ({
        id: p.id,
        primary: p.title,
        secondary: [p.clientName, p.deadline].filter(Boolean).join(' · '),
        trailing: formatMoney(p.budget, p.currency || currency),
        statusTone: p.stage === 'Approved' || p.stage === 'Billed' ? 'positive' : 'warning',
      })),
    [projects, currency]
  );

  const invoiceRows: HomePreviewRow[] = useMemo(
    () =>
      invoices.slice(0, 4).map((inv) => ({
        id: inv.id,
        primary: `${inv.invoiceNumber} · ${inv.clientName}`,
        secondary: inv.dueDate,
        trailing: formatMoney(inv.totalAmount, inv.currency || currency),
        statusTone: inv.status === 'Paid' ? 'positive' : inv.status === 'Overdue' ? 'danger' : 'warning',
      })),
    [invoices, currency]
  );

  const clientRows: HomePreviewRow[] = useMemo(
    () =>
      clients.slice(0, 3).map((c) => ({
        id: c.id,
        primary: c.name,
        secondary: [c.company, c.status].filter(Boolean).join(' · '),
        trailing: formatMoney(c.lifetimeBilled, c.currency || currency),
        statusTone: c.status === 'ActiveRetainer' ? 'positive' : 'neutral',
      })),
    [clients, currency]
  );

  const proposalRows: HomePreviewRow[] = useMemo(
    () =>
      proposals.slice(0, 3).map((pr) => ({
        id: pr.id,
        primary: pr.title,
        secondary: [pr.clientName, pr.validUntil].filter(Boolean).join(' · '),
        trailing: formatMoney(pr.proposedBudget, pr.currency || currency),
        statusTone: pr.status === 'Accepted' ? 'positive' : pr.status === 'Declined' ? 'danger' : 'warning',
      })),
    [proposals, currency]
  );

  const historique = useMemo(
    () =>
      buildFreelanceHistorique({
        language,
        currency,
        branchName,
        timeLogs,
        invoices,
        proposals,
        projects,
        clients,
        activeTimer: timerPreview,
      }),
    [language, currency, branchName, timeLogs, invoices, proposals, projects, clients, timerPreview]
  );

  const elapsedMinutes = timerPreview.elapsedMinutes;

  const freelanceHealth = useMemo(() => {
    const overdueInvoices = invoices.filter((i) => i.status === 'Overdue');
    const openInvoices = invoices.filter((i) => i.status === 'Sent' || i.status === 'Overdue');
    const unbilledLogs = timeLogs.filter((t) => !t.isInvoiced);
    const pendingProposals = proposals.filter((p) => p.status === 'Pending');
    const activeProjects = projects.filter((p) => p.stage !== 'Billed');
    const paidInvoices = invoices.filter((i) => i.status === 'Paid');
    const acceptedProposals = proposals.filter((p) => p.status === 'Accepted');
    const activeRetainers = clients.filter((c) => c.status === 'ActiveRetainer');
    const unbilledHours = (
      unbilledLogs.reduce((sum, t) => sum + t.durationSeconds, 0) / 3600
    ).toFixed(1);
    const isFreshEmpty =
      projects.length === 0 && invoices.length === 0 && clients.length === 0 && timeLogs.length === 0;
    const appSync = buildAppSyncCheck(networkMode, isSyncing, language);

    const checks: HomeHealthCheckItem[] = [
      appSync.check,
      {
        id: 'solo-overdue',
        label: l3(language, 'Factures en retard', 'Overdue invoices', 'فواتير متأخرة'),
        state: overdueInvoices.length > 0 ? 'unhealthy' : 'healthy',
        detail: `${overdueInvoices.length} ${l3(language, 'en retard', 'overdue', 'متأخرة')}`,
        onClick: canAccessShop ? () => setScreenAction('shop') : undefined,
      },
      {
        id: 'solo-unbilled',
        label: l3(language, 'Heures non facturées', 'Unbilled time', 'ساعات غير مفوترة'),
        state: unbilledLogs.length > 0 ? 'attention' : 'healthy',
        detail: `${unbilledHours}h`,
        onClick: canAccessAnalytics ? () => setScreenAction('analytics') : undefined,
      },
      {
        id: 'solo-quotes',
        label: l3(language, 'Devis en attente', 'Pending quotes', 'عروض معلقة'),
        state: pendingProposals.length > 0 ? 'attention' : 'healthy',
        detail: `${pendingProposals.length} ${l3(language, 'envoyé(s)', 'sent', 'مرسلة')}`,
        onClick: canAccessRegistrations ? () => setScreenAction('registrations') : undefined,
      },
      {
        id: 'solo-timer',
        label: l3(language, 'Chronomètre', 'Live timer', 'المؤقت'),
        state: 'healthy',
        detail: timerPreview.isRunning
          ? `${elapsedMinutes} min`
          : l3(language, 'En veille', 'Idle', 'متوقف'),
        onClick: canAccessAnalytics ? () => setScreenAction('analytics') : undefined,
      },
    ];

    const verdict = resolveHealthVerdict(checks, isFreshEmpty, appSync.isOffline);
    const headline = getHealthVerdictHeadline(verdict, language);

    const summary = timerPreview.isRunning
      ? l3(
          language,
          `Chronomètre en cours sur « ${timerPreview.projectTitle} » (${elapsedMinutes} min). ${formatMoney(unpaidTotal, currency)} à encaisser et ${unbilledHours}h non facturées.`,
          `Timer running on "${timerPreview.projectTitle}" (${elapsedMinutes}m). ${formatMoney(unpaidTotal, currency)} awaiting payment and ${unbilledHours}h unbilled.`,
          `المؤقت يعمل على "${timerPreview.projectTitle}" (${elapsedMinutes} د). ${formatMoney(unpaidTotal, currency)} قيد التحصيل و${unbilledHours} ساعة غير مفوترة.`
        )
      : overdueInvoices.length > 0
      ? l3(
          language,
          `${overdueInvoices.length} facture(s) en retard (${formatMoney(unpaidTotal, currency)} à encaisser), ${unbilledHours}h non facturées et ${pendingProposals.length} devis en attente.`,
          `${overdueInvoices.length} overdue invoice(s) (${formatMoney(unpaidTotal, currency)} open), ${unbilledHours}h unbilled, and ${pendingProposals.length} pending quote(s).`,
          `${overdueInvoices.length} فواتير متأخرة (${formatMoney(unpaidTotal, currency)} قيد التحصيل)، ${unbilledHours} ساعة غير مفوترة و${pendingProposals.length} عروض معلقة.`
        )
      : l3(
          language,
          `${formatMoney(unpaidTotal, currency)} à encaisser, ${unbilledHours}h non facturées et ${pendingProposals.length} devis en attente.`,
          `${formatMoney(unpaidTotal, currency)} open, ${unbilledHours}h unbilled, and ${pendingProposals.length} pending quote(s).`,
          `${formatMoney(unpaidTotal, currency)} قيد التحصيل، ${unbilledHours} ساعة غير مفوترة و${pendingProposals.length} عروض معلقة.`
        );

    const stats: HomeHealthStat[] = [
      {
        id: 'solo-s-inv',
        value: openInvoices.length,
        label: l3(language, 'À encaisser', 'Unpaid', 'غير محصلة'),
        dropdownTitle: l3(language, 'Factures ouvertes', 'Open invoices', 'الفواتير المفتوحة'),
        dropdownItems: openInvoices.slice(0, 5).map((inv) => ({
          id: inv.id,
          primary: `${inv.invoiceNumber} · ${inv.clientName}`,
          secondary: inv.dueDate,
          trailing: formatMoney(inv.totalAmount, inv.currency || currency),
          state: inv.status === 'Overdue' ? 'unhealthy' : 'attention',
          onClick: () => setScreenAction('shop'),
        })),
        dropdownEmptyLabel: l3(language, 'Toutes les factures payées', 'All invoices paid', 'جميع الفواتير مدفوعة'),
        dropdownFooterLabel: l3(language, 'Ouvrir factures', 'Open invoices', 'فتح الفواتير'),
        onDropdownFooterClick: () => setScreenAction('shop'),
      },
      {
        id: 'solo-s-unb',
        value: unbilledLogs.length,
        label: l3(language, 'À facturer', 'Unbilled', 'غير مفوترة'),
        onClick: canAccessAnalytics ? () => setScreenAction('analytics') : undefined,
      },
      {
        id: 'solo-s-prop',
        value: pendingProposals.length,
        label: l3(language, 'Devis', 'Quotes', 'العروض'),
        dropdownTitle: l3(language, 'Devis en attente', 'Pending proposals', 'عروض قيد الانتظار'),
        dropdownItems: pendingProposals.slice(0, 5).map((pr) => ({
          id: pr.id,
          primary: pr.title,
          secondary: pr.clientName,
          trailing: formatMoney(pr.proposedBudget, pr.currency || currency),
          state: 'attention',
          onClick: () => setScreenAction('registrations'),
        })),
        dropdownEmptyLabel: l3(language, 'Aucun devis en attente', 'No pending proposals', 'لا توجد عروض معلقة'),
        dropdownFooterLabel: l3(language, 'Voir devis', 'Open proposals', 'عرض العروض'),
        onDropdownFooterClick: () => setScreenAction('registrations'),
      },
    ];

    return {
      verdict,
      headline,
      summary,
      appStatusLabel: appSync.appStatusLabel,
      checks,
      stats,
      unbilledHours,
      activeCount: activeProjects.length,
      paidCount: paidInvoices.length,
      acceptedCount: acceptedProposals.length,
      retainerCount: activeRetainers.length,
    };
  }, [
    invoices,
    timeLogs,
    proposals,
    projects,
    clients,
    unpaidTotal,
    currency,
    language,
    timerPreview.isRunning,
    timerPreview.projectTitle,
    elapsedMinutes,
    networkMode,
    isSyncing,
    canAccessShop,
    canAccessAnalytics,
    canAccessRegistrations,
  ]);

  const quickActions: HomeQuickAction[] = [
    ...(canAccessAnalytics
      ? [
          {
            id: 'solo-timer',
            label: l3(language, 'Chronomètre & Temps', 'Time Tracker', 'مؤقت العمل'),
            icon: <Timer size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'analytics' as const,
            onClick: () => setScreenAction('analytics'),
          },
        ]
      : []),
    ...(canAccessShop
      ? [
          {
            id: 'solo-invoice',
            label: l3(language, 'Factures clients', 'Invoices', 'الفواتير'),
            icon: <FileText size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'shop' as const,
            onClick: () => setScreenAction('shop'),
          },
        ]
      : []),
    ...(canAccessRegistrations
      ? [
          {
            id: 'solo-proposal',
            label: l3(language, 'Devis & Propositions', 'Proposals', 'عروض الأسعار'),
            icon: <ClipboardList size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'registrations' as const,
            onClick: () => setScreenAction('registrations'),
          },
        ]
      : []),
  ];

  const priorityCardNode = (
    <HomePreviewCard
      config={{
        id: 'solo-timelogs',
        tone: 'brown',
        title: l3(language, 'Chronomètre & Feuilles', 'Time Logs', 'سجل الساعات'),
        icon: <Clock size={20} strokeWidth={1.8} aria-hidden="true" />,
        statusHint: timerPreview.isRunning
          ? l3(language, 'En cours', 'Live now', 'نشط الآن')
          : { value: `${freelanceHealth.unbilledHours}h`, label: l3(language, 'saisies', 'logged', 'مسجلة') },
        items: timeLogs.slice(0, 3).map((tl) => ({
          id: tl.id,
          primary: tl.taskDescription,
          secondary: `${tl.projectTitle} · ${tl.date}`,
          trailing: `${(tl.durationSeconds / 3600).toFixed(1)}h`,
          statusTone: tl.isInvoiced ? 'positive' : 'warning',
        })),
        targetScreen: canAccessAnalytics ? 'analytics' : 'scheduler',
        emptyTitle: l3(language, 'Aucune session chronométrée.', 'No time logs yet.', 'لا توجد ساعات مسجلة.'),
        emptyCtaLabel: !isReadOnlyAuditor && canAccessAnalytics ? l3(language, 'Lancer chrono', 'Start timer', 'بدء المؤقت') : undefined,
      }}
    />
  );

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget={canAccessDashboard ? 'dashboard' : 'shop'}
      dashboardIcon={
        canAccessDashboard
          ? <BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />
          : <FileText size={18} strokeWidth={1.75} aria-hidden="true" />
      }
      testId="home-freelance"
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.freelance_solo}
        heroChildren={
          <HomeHealthCard
            state={freelanceHealth.verdict}
            headline={freelanceHealth.headline}
            summary={freelanceHealth.summary}
            appStatusLabel={freelanceHealth.appStatusLabel}
            ctaLabel={
              timerPreview.isRunning && canAccessAnalytics
                ? l3(language, 'Voir le chrono', 'Open timer', 'عرض المؤقت')
                : l3(language, 'Ouvrir les factures', 'Open invoices', 'فتح الفواتير')
            }
            onCtaClick={() =>
              setScreenAction(timerPreview.isRunning && canAccessAnalytics ? 'analytics' : canAccessShop ? 'shop' : 'dashboard')
            }
            checks={freelanceHealth.checks}
            stats={freelanceHealth.stats}
          />
        }
        priorityTitle={l3(language, 'Chronomètre & Feuilles de Temps', 'Recent Billable Hours', 'سجل الساعات')}
        priorityChildren={priorityCardNode}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces Studio Solo', 'Studio Spaces', 'أقسام المكتب')}
        displacedPriorityCard={priorityCardNode}
      >
        {canAccessScheduler && (
          <HomePreviewCard
            config={{
              id: 'solo-projects',
              tone: 'terracotta',
              title: l3(language, 'Projets & Livrables', 'Projects & Deliverables', 'المشاريع والتسليمات'),
              icon: <Briefcase size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: { value: String(freelanceHealth.activeCount), label: l3(language, 'actifs', 'active', 'نشطة') },
              items: projectRows,
              targetScreen: 'scheduler',
              emptyTitle: l3(language, 'Aucun projet actif.', 'No active projects.', 'لا توجد مشاريع.'),
              emptyCtaLabel: l3(language, 'Voir livrables', 'Open projects', 'فتح المشاريع'),
            }}
          />
        )}

        {canAccessShop && (
          <HomePreviewCard
            config={{
              id: 'solo-invoices',
              tone: 'lavender',
              title: l3(language, 'Factures Clients', 'Invoices & Payments', 'فواتير العملاء'),
              icon: <FileText size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: { value: String(freelanceHealth.paidCount), label: l3(language, 'payées', 'paid', 'مدفوعة') },
              items: invoiceRows,
              targetScreen: 'shop',
              emptyTitle: l3(language, 'Aucune facture émise.', 'No invoices issued.', 'لا توجد فواتير.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Créer facture', 'Open invoices', 'فتح الفواتير') : undefined,
            }}
          />
        )}

        {canAccessRegistrations && (
          <HomePreviewCard
            config={{
              id: 'solo-proposals',
              tone: 'brown',
              title: l3(language, 'Devis & Propositions', 'Proposals & Quotes', 'عروض الأسعار'),
              icon: <ClipboardList size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: { value: String(freelanceHealth.acceptedCount), label: l3(language, 'signés', 'won', 'مقبولة') },
              items: proposalRows,
              targetScreen: 'registrations',
              emptyTitle: l3(language, 'Aucun devis actif.', 'No proposals yet.', 'لا توجد عروض.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Nouveau devis', 'Create proposal', 'إنشاء عرض') : undefined,
            }}
          />
        )}

        {canAccessMembers && (
          <HomePreviewCard
            config={{
              id: 'solo-clients-fin',
              tone: 'lavender',
              title: l3(language, 'Clients & Dépenses', 'Clients & Finance', 'العملاء والمالية'),
              icon: <Users size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: {
                value: String(freelanceHealth.retainerCount || clients.length),
                label: l3(language, freelanceHealth.retainerCount > 0 ? 'abonnés' : 'clients', freelanceHealth.retainerCount > 0 ? 'retainer' : 'clients', 'عملاء'),
              },
              items: clientRows,
              targetScreen: 'members',
              emptyTitle: l3(language, 'Aucun client enregistré.', 'No clients added.', 'لا يوجد عملاء.'),
              emptyCtaLabel: l3(language, 'Voir clients', 'Open clients', 'عرض العملاء'),
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};

// ============================================================================
// 8. B2B TRADING & WHOLESALE (trading_commercial) — 4-Row Bento Home
// ============================================================================
export const TradingHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessDashboard = useCanAccessScreen('trading_dashboard');
  const canAccessSales = useCanAccessScreen('trading_sales');
  const canAccessPurchases = useCanAccessScreen('trading_purchases');
  const canAccessInventory = useCanAccessScreen('trading_inventory');
  const canAccessDirectory = useCanAccessScreen('trading_directory');
  const canAccessFinance = useCanAccessScreen('trading_finance');
  const {
    role,
    currency,
    branchName,
    salesDocs,
    purchaseDocs,
    warehouses,
    clients,
    products,
    networkMode,
    isSyncing,
  } = useAtriumSelector(
    (s) => ({
      role: s.activeTradingRole || 'gerant',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'Négoce',
      salesDocs: selectCurrentCommercialDocsFromState(s),
      purchaseDocs: selectCurrentPurchaseDocsFromState(s),
      warehouses: selectCurrentWarehousesFromState(s),
      clients: selectCurrentB2bClientsFromState(s),
      products: selectCurrentProductsFromState(s),
      networkMode: s.networkMode,
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const receivablesTotal = useMemo(
    () => clients.reduce((sum, c) => sum + (c.outstandingBalance || 0), 0),
    [clients]
  );

  const salesRows: HomePreviewRow[] = useMemo(
    () =>
      salesDocs.slice(0, 4).map((d) => ({
        id: d.id,
        primary: `${d.docNumber} · ${d.clientName}`,
        secondary: [d.type.toUpperCase(), d.date].join(' · '),
        trailing: formatMoney(d.netToPay, d.currency || currency),
        statusTone: d.status === 'Paid' ? 'positive' : d.status === 'Canceled' ? 'danger' : 'warning',
      })),
    [salesDocs, currency]
  );

  const purchaseRows: HomePreviewRow[] = useMemo(
    () =>
      purchaseDocs.slice(0, 4).map((p) => ({
        id: p.id,
        primary: `${p.docNumber} · ${p.supplierName}`,
        secondary: [p.type.toUpperCase(), p.orderDate].join(' · '),
        trailing: formatMoney(p.totalTtc, p.currency || currency),
        statusTone: p.status === 'Paid' || p.status === 'Received' ? 'positive' : 'warning',
      })),
    [purchaseDocs, currency]
  );

  const warehouseRows: HomePreviewRow[] = useMemo(
    () =>
      warehouses.slice(0, 3).map((w) => ({
        id: w.id,
        primary: `${w.code} · ${w.name}`,
        secondary: [w.city, `${w.totalSkusCount} SKUs`].join(' · '),
        trailing: formatMoney(w.totalValuationDzd, currency),
        statusTone: 'positive',
      })),
    [warehouses, currency]
  );

  const partnerRows: HomePreviewRow[] = useMemo(
    () =>
      clients.slice(0, 3).map((c) => ({
        id: c.id,
        primary: c.companyName,
        secondary: [c.city, c.nif ? `NIF ${c.nif}` : ''].filter(Boolean).join(' · '),
        trailing: formatMoney(c.outstandingBalance, currency),
        statusTone: c.outstandingBalance > c.creditLimit ? 'danger' : 'neutral',
      })),
    [clients, currency]
  );

  const historique = useMemo(
    () =>
      buildTradingHistorique({
        language,
        currency,
        branchName,
        salesDocs,
        purchaseDocs,
        warehouses,
        clients,
        products,
      }),
    [language, currency, branchName, salesDocs, purchaseDocs, warehouses, clients, products]
  );

  const tradingHealth = useMemo(() => {
    const overLimitClients = clients.filter((c) => c.outstandingBalance > c.creditLimit);
    const lowStockProducts = products.filter((p) => p.stockQuantity <= p.reorderLevel);
    const unpaidSales = salesDocs.filter((d) => d.status !== 'Paid' && d.status !== 'Canceled');
    const openPurchases = purchaseDocs.filter((p) => p.status !== 'Paid' && p.status !== 'Received');
    const todaySalesTotal = sumTodayAmounts(
      salesDocs,
      (d) => d.date,
      (d) => d.netToPay,
      (d) => d.status !== 'Canceled'
    );
    const isFreshEmpty =
      salesDocs.length === 0 && purchaseDocs.length === 0 && warehouses.length === 0 && clients.length === 0;
    const appSync = buildAppSyncCheck(networkMode, isSyncing, language);

    const checks: HomeHealthCheckItem[] = [
      appSync.check,
      {
        id: 'trd-credit',
        label: l3(language, 'Plafonds crédit', 'Credit limits', 'سقوف الائتمان'),
        state: overLimitClients.length > 0 ? 'unhealthy' : 'healthy',
        detail: `${overLimitClients.length} ${l3(language, 'dépassé(s)', 'over limit', 'تجاوز السقف')}`,
        onClick: canAccessDirectory ? () => setScreenAction('trading_directory') : undefined,
      },
      {
        id: 'trd-stock',
        label: l3(language, 'Stock bas', 'Low stock', 'مخزون منخفض'),
        state: lowStockProducts.length > 0 ? 'attention' : 'healthy',
        detail: `${lowStockProducts.length} ${l3(language, 'article(s)', 'SKUs', 'صنف')}`,
        onClick: canAccessInventory ? () => setScreenAction('trading_inventory') : undefined,
      },
      {
        id: 'trd-unpaid',
        label: l3(language, 'Ventes ouvertes', 'Unpaid sales', 'مبيعات معلقة'),
        state: unpaidSales.length > 0 ? 'attention' : 'healthy',
        detail: `${unpaidSales.length} · ${formatMoney(receivablesTotal, currency)}`,
        onClick: canAccessFinance ? () => setScreenAction('trading_finance') : undefined,
      },
      {
        id: 'trd-po',
        label: l3(language, 'Achats en cours', 'Open POs', 'مشتريات مفتوحة'),
        state: openPurchases.length > 0 ? 'attention' : 'healthy',
        detail: `${openPurchases.length} ${l3(language, 'commande(s)', 'orders', 'طلبات')}`,
        onClick: canAccessPurchases ? () => setScreenAction('trading_purchases') : undefined,
      },
    ];

    const verdict = resolveHealthVerdict(checks, isFreshEmpty, appSync.isOffline);
    const headline = getHealthVerdictHeadline(verdict, language);

    const summary =
      overLimitClients.length > 0
        ? l3(
            language,
            `${overLimitClients.length} client(s) hors plafond (${formatMoney(receivablesTotal, currency)} d’encours), ${openPurchases.length} achat(s) ouvert(s) et ${lowStockProducts.length} alerte(s) de stock.`,
            `${overLimitClients.length} account(s) over credit limit (${formatMoney(receivablesTotal, currency)} open), ${openPurchases.length} open PO(s), and ${lowStockProducts.length} low stock SKU(s).`,
            `${overLimitClients.length} عملاء تجاوزوا السقف (${formatMoney(receivablesTotal, currency)} مستحقات)، ${openPurchases.length} مشتريات مفتوحة و${lowStockProducts.length} تنبيهات مخزون.`
          )
        : l3(
            language,
            `${formatMoney(receivablesTotal, currency)} d’encours B2B, ${openPurchases.length} achat(s) ouvert(s) et ${lowStockProducts.length} alerte(s) de stock.`,
            `${formatMoney(receivablesTotal, currency)} open B2B receivables, ${openPurchases.length} open PO(s), and ${lowStockProducts.length} low stock SKU(s).`,
            `${formatMoney(receivablesTotal, currency)} مستحقات عملاء، ${openPurchases.length} مشتريات مفتوحة و${lowStockProducts.length} تنبيهات مخزون.`
          );

    const stats: HomeHealthStat[] = [
      {
        id: 'trd-s-sales',
        value: todaySalesTotal > 0 ? formatMoney(todaySalesTotal, currency) : salesDocs.length,
        label: todaySalesTotal > 0
          ? l3(language, 'Ventes du jour', 'Sales today', 'مبيعات اليوم')
          : l3(language, 'Ventes B2B', 'Sales docs', 'المبيعات'),
        onClick: canAccessSales ? () => setScreenAction('trading_sales') : undefined,
      },
      {
        id: 'trd-s-credit',
        value: overLimitClients.length,
        label: l3(language, 'Plafonds', 'Over limit', 'تجاوز سقف'),
        dropdownTitle: l3(language, 'Clients hors plafond', 'Over credit limit', 'عملاء تجاوزوا السقف'),
        dropdownItems: overLimitClients.slice(0, 5).map((c) => ({
          id: c.id,
          primary: c.companyName,
          secondary: c.city,
          trailing: formatMoney(c.outstandingBalance, currency),
          state: 'unhealthy',
          onClick: () => setScreenAction('trading_directory'),
        })),
        dropdownEmptyLabel: l3(language, 'Aucun plafond dépassé', 'All accounts within limit', 'جميع الحسابات ضمن السقف'),
        dropdownFooterLabel: l3(language, 'Répertoire B2B', 'Open directory', 'فتح الدليل'),
        onDropdownFooterClick: () => setScreenAction('trading_directory'),
      },
      {
        id: 'trd-s-low',
        value: lowStockProducts.length,
        label: l3(language, 'Stock bas', 'Low stock', 'مخزون منخفض'),
        dropdownTitle: l3(language, 'Articles sous seuil', 'Low stock SKUs', 'أصناف منخفضة'),
        dropdownItems: lowStockProducts.slice(0, 5).map((p) => ({
          id: p.id,
          primary: p.name,
          secondary: p.sku,
          trailing: `${p.stockQuantity} ${p.unit || ''}`.trim(),
          state: p.stockQuantity <= 0 ? 'unhealthy' : 'attention',
          onClick: () => setScreenAction('trading_inventory'),
        })),
        dropdownEmptyLabel: l3(language, 'Stocks à niveau', 'All SKUs stocked', 'المخزون متوفر'),
        dropdownFooterLabel: l3(language, 'Ouvrir dépôts', 'Open stock', 'فتح المخزون'),
        onDropdownFooterClick: () => setScreenAction('trading_inventory'),
      },
    ];

    return {
      verdict,
      headline,
      summary,
      appStatusLabel: appSync.appStatusLabel,
      checks,
      stats,
      openPurchasesCount: openPurchases.length,
      unpaidSalesCount: unpaidSales.length,
    };
  }, [
    clients,
    products,
    salesDocs,
    purchaseDocs,
    warehouses.length,
    receivablesTotal,
    currency,
    language,
    networkMode,
    isSyncing,
    canAccessDirectory,
    canAccessInventory,
    canAccessFinance,
    canAccessPurchases,
    canAccessSales,
  ]);

  const quickActions: HomeQuickAction[] = [
    ...(canAccessSales
      ? [
          {
            id: 'trd-sales',
            label: l3(language, 'Facturation & Devis B2B', 'Sales & Invoices', 'المبيعات والفواتير'),
            icon: <FileText size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'trading_sales' as const,
            onClick: () => setScreenAction('trading_sales'),
          },
        ]
      : []),
    ...(canAccessPurchases
      ? [
          {
            id: 'trd-purchases',
            label: l3(language, 'Achats & Réceptions', 'Purchases & PO', 'المشتريات والاستلام'),
            icon: <Truck size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'trading_purchases' as const,
            onClick: () => setScreenAction('trading_purchases'),
          },
        ]
      : []),
    ...(canAccessInventory
      ? [
          {
            id: 'trd-inventory',
            label: l3(language, 'Dépôts & Bons de Stock', 'Warehouse Stock', 'المخازن والسندات'),
            icon: <Boxes size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'trading_inventory' as const,
            onClick: () => setScreenAction('trading_inventory'),
          },
        ]
      : []),
  ];

  const tradingPriorityTarget = canAccessInventory
    ? ('trading_inventory' as const)
    : canAccessSales
    ? ('trading_sales' as const)
    : ('trading_finance' as const);

  const priorityCardNode = (
    <HomePreviewCard
      config={{
        id: 'trd-warehouses',
        tone: 'brown',
        title: l3(language, 'Dépôts & Stocks', 'Warehouses & Stock', 'المخازن والسلع'),
        icon: <Boxes size={20} strokeWidth={1.8} aria-hidden="true" />,
        statusHint: { value: String(warehouses.length), label: l3(language, 'dépôts', 'depots', 'مخازن') },
        items: warehouseRows,
        targetScreen: tradingPriorityTarget,
        emptyTitle: l3(language, 'Aucun dépôt configuré.', 'No warehouses configured.', 'لا توجد مخازن.'),
        emptyCtaLabel: l3(language, 'Gérer dépôts', 'Open stock', 'فتح المخزون'),
      }}
    />
  );

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget={canAccessDashboard ? 'trading_dashboard' : tradingPriorityTarget}
      dashboardIcon={
        canAccessDashboard
          ? <BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />
          : <Boxes size={18} strokeWidth={1.75} aria-hidden="true" />
      }
      onSetupStepAction={(stepId) => {
        if (stepId === 'trd_depots' && canAccessInventory) {
          setScreenAction('trading_inventory');
          return true;
        }
        return false;
      }}
      testId="home-trading"
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.trading_commercial}
        heroChildren={
          <HomeHealthCard
            state={tradingHealth.verdict}
            headline={tradingHealth.headline}
            summary={tradingHealth.summary}
            appStatusLabel={tradingHealth.appStatusLabel}
            ctaLabel={l3(language, 'Ouvrir les ventes', 'Open sales', 'فتح المبيعات')}
            onCtaClick={() => setScreenAction(canAccessSales ? 'trading_sales' : tradingPriorityTarget)}
            checks={tradingHealth.checks}
            stats={tradingHealth.stats}
          />
        }
        priorityTitle={l3(language, 'Dépôts & Valorisation Stock', 'Warehouses & Stock', 'المخازن والسلع')}
        priorityChildren={priorityCardNode}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Cycle Commercial B2B', 'Commercial Modules', 'أقسام التجارة والجملة')}
        displacedPriorityCard={priorityCardNode}
      >
        {canAccessSales && (
          <HomePreviewCard
            config={{
              id: 'trd-sales',
              tone: 'terracotta',
              title: l3(language, 'Ventes · Devis / BL / Factures', 'Commercial Sales Docs', 'المبيعات والفواتير'),
              icon: <FileText size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: { value: String(salesDocs.length), label: l3(language, 'pièces', 'docs', 'وثائق') },
              items: salesRows,
              targetScreen: 'trading_sales',
              emptyTitle: l3(language, 'Aucune pièce de vente.', 'No sales documents.', 'لا توجد فواتير بيع.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Créer facture', 'New document', 'وثيقة جديدة') : undefined,
            }}
          />
        )}

        {canAccessPurchases && (
          <HomePreviewCard
            config={{
              id: 'trd-purchases',
              tone: 'lavender',
              title: l3(language, 'Achats & Fournisseurs', 'Purchases & Receiving', 'المشتريات والموردون'),
              icon: <Truck size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: { value: String(tradingHealth.openPurchasesCount), label: l3(language, 'en cours', 'open', 'مفتوحة') },
              items: purchaseRows,
              targetScreen: 'trading_purchases',
              emptyTitle: l3(language, 'Aucun bon d’achat.', 'No purchase orders yet.', 'لا توجد مشتريات.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Nouvel achat', 'New PO', 'طلب شراء') : undefined,
            }}
          />
        )}

        {canAccessDirectory && (
          <HomePreviewCard
            config={{
              id: 'trd-directory',
              tone: 'brown',
              title: l3(language, 'Répertoire Clients & NIF', 'B2B Partners Directory', 'دليل الشركاء'),
              icon: <Building2 size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: { value: String(clients.length), label: l3(language, 'comptes', 'partners', 'شركاء') },
              items: partnerRows,
              targetScreen: 'trading_directory',
              emptyTitle: l3(language, 'Aucun partenaire B2B.', 'No B2B partners yet.', 'لا يوجد شركاء.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Ajouter partenaire', 'Open directory', 'فتح الدليل') : undefined,
            }}
          />
        )}

        {canAccessFinance && (
          <HomePreviewCard
            config={{
              id: 'trd-finance',
              tone: 'lavender',
              title: l3(language, 'Trésorerie & Échéances', 'Treasury & Catalog', 'الخزينة والكتالوج'),
              icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: { value: String(tradingHealth.unpaidSalesCount), label: l3(language, 'impayés', 'unpaid', 'معلقة') },
              items: salesRows.slice(0, 3),
              targetScreen: 'trading_finance',
              emptyTitle: l3(language, 'Aucune écriture active.', 'No treasury entries.', 'لا توجد قيود.'),
              emptyCtaLabel: l3(language, 'Ouvrir trésorerie', 'Open finance', 'فتح الخزينة'),
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};
