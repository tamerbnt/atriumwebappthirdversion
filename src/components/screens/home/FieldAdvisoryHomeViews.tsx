import React, { useMemo } from 'react';
import {
  Briefcase,
  Calendar,
  FileText,
  Scale,
  BookOpen,
  Landmark,
  Lock,
  Package,
  Truck,
  Boxes,
  CreditCard,
  HardHat,
  ClipboardList,
  Clock,
  Sprout,
  Layers,
  Wallet,
  CheckCircle2,
  BarChart3,
} from 'lucide-react';
import {
  useAtriumSelector,
  shallowEqualObjects,
  selectCurrentBranchFromState,
  selectCurrentBusinessConfigFromState,
  setScreenAction,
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
  HomeHealthCheckItem,
  HomeHealthDropdownItem,
  HomeHealthState,
  HomePreviewRow,
  HomeQuickAction,
  HomePreviewCardConfig,
  HomeRowStatusHint,
  CATEGORY_HOME_RATIO,
  buildAppSyncCheck,
  getHealthVerdictHeadline,
  resolveHealthVerdict,
  formatNextSlotHint,
  l3,
} from '../../common/home';
import { useLegalData } from '../legal/legalData';
import { useLogisticsData } from '../logistics/logisticsData';
import { useContractorData } from '../contractor/contractorData';
import { useAgricultureData } from '../agriculture/agricultureData';
import type { HomeViewProps } from './CoreServiceHomeViews';
import {
  buildAgricultureHistorique,
  buildContractorHistorique,
  buildLegalHistorique,
  buildLogisticsHistorique,
} from './homeActivityAdapters';

// ============================================================================
// 13. LEGAL & ACCOUNTING CABINETS (legal_accounting) — 4-Row Bento Home (42 / 58)
// ============================================================================
export const LegalHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessDashboard = useCanAccessScreen('dashboard');
  const canAccessMembers = useCanAccessScreen('members');
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessRegistrations = useCanAccessScreen('registrations');
  const canAccessFinance = useCanAccessScreen('finance');
  const { role, currency, branchName, networkMode, isSyncing } = useAtriumSelector(
    (s) => ({
      role: s.activeLegalRole || 'avocat_associe',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'Cabinet',
      networkMode: s.networkMode,
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const {
    matters,
    hearings,
    deadlines,
    notaryDeeds,
    escrowAccounts,
    scfEntries,
    cashReceipts,
  } = useLegalData();

  const urgentDeadlines = useMemo(
    () =>
      deadlines.filter((d) => d.status === 'critical' || d.status === 'approaching').length,
    [deadlines]
  );

  const isNotary = role === 'notaire_titulaire';
  const isAccountant = role === 'expert_comptable';
  const isSecretary = role === 'secretaire_caisse';

  const legalHealth = useMemo(() => {
    const { check: appCheck, appStatusLabel, isOffline } = buildAppSyncCheck(
      networkMode,
      isSyncing,
      language
    );

    const criticalDeadlines = deadlines.filter((d) => d.status === 'critical');
    const approachingDeadlines = deadlines.filter((d) => d.status === 'approaching');
    const lockedEscrow = escrowAccounts.filter((e) => e.isLocked);
    const draftScf = scfEntries.filter((e) => e.status !== 'validated');
    const postponedHearings = hearings.filter((h) => h.status === 'Postponed');

    const cpcaState: HomeHealthState =
      criticalDeadlines.length > 0
        ? 'unhealthy'
        : approachingDeadlines.length > 0
        ? 'attention'
        : 'healthy';
    const hearingState: HomeHealthState = postponedHearings.length > 0 ? 'attention' : 'healthy';
    const escrowState: HomeHealthState = lockedEscrow.length > 0 ? 'attention' : 'healthy';
    const scfState: HomeHealthState =
      draftScf.length >= 5 ? 'attention' : 'healthy';

    const checks: HomeHealthCheckItem[] = [
      appCheck,
      {
        id: 'cpca',
        label: l3(language, 'Délais CPCA', 'Statutory deadlines', 'آجال الطعن'),
        state: cpcaState,
        detail:
          criticalDeadlines.length > 0
            ? l3(language, `${criticalDeadlines.length} critique(s) · ${approachingDeadlines.length} proche(s)`, `${criticalDeadlines.length} critical · ${approachingDeadlines.length} approaching`, `${criticalDeadlines.length} حرج · ${approachingDeadlines.length} قريب`)
            : approachingDeadlines.length > 0
            ? l3(language, `${approachingDeadlines.length} échéance(s) à suivre`, `${approachingDeadlines.length} upcoming deadline(s)`, `${approachingDeadlines.length} مواعيد قادمة`)
            : l3(language, 'Tous les délais sous contrôle', 'All deadlines clear', 'كل الآجال منتظمة'),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'hearings',
        label: l3(language, 'Rôle des audiences', 'Court hearings', 'جدول الجلسات'),
        state: hearingState,
        detail:
          postponedHearings.length > 0
            ? l3(language, `${postponedHearings.length} audience(s) reportée(s)`, `${postponedHearings.length} postponed hearing(s)`, `${postponedHearings.length} جلسات مؤجلة`)
            : l3(language, `${hearings.length} audience(s) programmée(s)`, `${hearings.length} hearing(s) listed`, `${hearings.length} جلسات مبرمجة`),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'escrow',
        label: l3(language, 'Comptes séquestre', 'Escrow accounts', 'حسابات الضمان'),
        state: escrowState,
        detail:
          lockedEscrow.length > 0
            ? l3(language, `${lockedEscrow.length} compte(s) bloqué(s)`, `${lockedEscrow.length} locked account(s)`, `${lockedEscrow.length} حسابات مقفلة`)
            : l3(language, 'Comptes séquestre conformes', 'Escrow accounts clear', 'حسابات الضمان منتظمة'),
        onClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
      },
      {
        id: 'scf',
        label: l3(language, 'Écritures SCF', 'SCF ledger', 'القيود المحاسبية'),
        state: scfState,
        detail:
          draftScf.length > 0
            ? l3(language, `${draftScf.length} écriture(s) en brouillon`, `${draftScf.length} draft entry(ies)`, `${draftScf.length} قيود مسودة`)
            : l3(language, 'Grand livre validé', 'General ledger validated', 'اليومية مصادق عليها'),
        onClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
      },
    ];

    const isFreshEmpty =
      matters.length === 0 && notaryDeeds.length === 0 && scfEntries.length === 0 && hearings.length === 0;
    const overallState = resolveHealthVerdict(checks, isFreshEmpty, isOffline);
    const headline = getHealthVerdictHeadline(overallState, language);

    let summary = l3(
      language,
      'Application synchronisée et tous les dossiers sont en règle.',
      'App is synced and all cabinet checks are clear.',
      'التطبيق متزامن وجميع مؤشرات المكتب سليمة.'
    );
    let ctaLabel = l3(language, 'Voir le tableau', 'Open dashboard', 'عرض لوحة التحكم');
    let onCtaClick = () => setScreenAction(canAccessDashboard ? 'dashboard' : 'members');

    if (overallState === 'setup') {
      summary = l3(
        language,
        'Ouvrez vos premiers dossiers ou actes pour activer le suivi.',
        'Add your first matters or deeds to start live tracking.',
        'أضف أول الملفات أو العقود لبدء المتابعة.'
      );
      ctaLabel = l3(language, 'Ouvrir les dossiers', 'Open matters', 'فتح الملفات');
      onCtaClick = () => setScreenAction(canAccessMembers ? 'members' : 'scheduler');
    } else if (isOffline) {
      summary = l3(
        language,
        'Hors ligne — les modifications ne sont pas synchronisées.',
        "Offline — changes aren't syncing across devices.",
        'غير متصل — التغييرات لا تُزامن حالياً.'
      );
      ctaLabel = l3(language, 'Voir les délais', 'Review deadlines', 'مراجعة الآجال');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (criticalDeadlines.length > 0) {
      summary = l3(
        language,
        `${criticalDeadlines.length} délai(s) CPCA critique(s) requièrent une action immédiate.`,
        `${criticalDeadlines.length} critical statutory deadline(s) require immediate action.`,
        `${criticalDeadlines.length} آجال طعن حرجة تحتاج إجراءً فورياً.`
      );
      ctaLabel = l3(language, 'Traiter les délais', 'Review deadlines', 'مراجعة الآجال');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (overallState === 'attention') {
      if (approachingDeadlines.length > 0) {
        summary = l3(
          language,
          `${approachingDeadlines.length} échéance(s) de recours arrivent bientôt.`,
          `${approachingDeadlines.length} statutory deadline(s) approaching soon.`,
          `${approachingDeadlines.length} آجال طعن قريبة.`
        );
        ctaLabel = l3(language, 'Voir le calendrier', 'Open calendar', 'فتح التقويم');
        onCtaClick = () => setScreenAction('scheduler');
      } else if (lockedEscrow.length > 0) {
        summary = l3(
          language,
          `${lockedEscrow.length} compte(s) séquestre actuellement bloqué(s).`,
          `${lockedEscrow.length} escrow account(s) currently locked.`,
          `${lockedEscrow.length} حسابات ضمان مقفلة حالياً.`
        );
        ctaLabel = l3(language, 'Ouvrir séquestre', 'Open escrow', 'فتح الضمان');
        onCtaClick = () => setScreenAction('finance');
      } else if (postponedHearings.length > 0) {
        summary = l3(
          language,
          `${postponedHearings.length} audience(s) reportée(s) à reprogrammer.`,
          `${postponedHearings.length} hearing(s) postponed and need follow-up.`,
          `${postponedHearings.length} جلسات مؤجلة للمتابعة.`
        );
        ctaLabel = l3(language, 'Voir les audiences', 'Open hearings', 'فتح الجلسات');
        onCtaClick = () => setScreenAction('scheduler');
      } else {
        summary = l3(
          language,
          `${draftScf.length} écriture(s) SCF restent à valider.`,
          `${draftScf.length} draft SCF entry(ies) awaiting validation.`,
          `${draftScf.length} قيود محاسبية بانتظار المصادقة.`
        );
        ctaLabel = l3(language, 'Ouvrir SCF', 'Open ledger', 'فتح اليومية');
        onCtaClick = () => setScreenAction('finance');
      }
    }

    const cpcaItems: HomeHealthDropdownItem[] = [...criticalDeadlines, ...approachingDeadlines].map((dl) => ({
      id: dl.id,
      primary: `${dl.caseNumber} · ${dl.recourseType}`,
      secondary: dl.courtJurisdiction,
      trailing: dl.terminalExpiryDate,
      state: dl.status === 'critical' ? 'unhealthy' : 'attention',
      onClick: () => setScreenAction('scheduler'),
    }));

    const pendingScfItems: HomeHealthDropdownItem[] = draftScf.map((s) => ({
      id: s.id,
      primary: `${s.entryNumber} · ${s.libelle}`,
      secondary: s.date,
      trailing: formatMoney(s.totalDebitDzd, currency),
      state: 'attention',
      onClick: () => setScreenAction('finance'),
    }));

    return {
      state: overallState,
      headline,
      summary,
      appStatusLabel,
      ctaLabel,
      onCtaClick,
      checks,
      cpcaItems,
      pendingScfItems,
    };
  }, [
    networkMode,
    isSyncing,
    language,
    deadlines,
    escrowAccounts,
    scfEntries,
    hearings,
    matters.length,
    notaryDeeds.length,
    currency,
    canAccessDashboard,
    canAccessMembers,
    canAccessScheduler,
    canAccessFinance,
  ]);

  const legalHints = useMemo(() => {
    const now = new Date();
    const hearingHint: HomeRowStatusHint = formatNextSlotHint(
      hearings.map((h) => ({ date: h.hearingDate, startTime: h.hearingTime })),
      now,
      language,
      l3(language, 'audience', 'hearings', 'جلسة')
    );
    const sideHint: HomeRowStatusHint = isNotary
      ? { value: String(escrowAccounts.length), label: l3(language, 'comptes', 'accounts', 'حسابات') }
      : { value: String(urgentDeadlines), label: l3(language, 'urgents', 'urgent', 'حرجة') };
    const mattersHint: HomeRowStatusHint = isNotary
      ? { value: String(notaryDeeds.length), label: l3(language, 'actes', 'deeds', 'عقود') }
      : { value: String(matters.length), label: l3(language, 'dossiers', 'matters', 'ملفات') };
    const vaultHint: HomeRowStatusHint = isSecretary
      ? { value: String(cashReceipts.length), label: l3(language, 'reçus', 'receipts', 'وصولات') }
      : isAccountant
      ? { value: String(scfEntries.length), label: l3(language, 'écritures', 'entries', 'قيود') }
      : { value: String(notaryDeeds.length + matters.length), label: l3(language, 'pièces', 'files', 'وثائق') };
    const financeHint: HomeRowStatusHint = isAccountant
      ? { value: String(scfEntries.filter((e) => e.status === 'validated').length), label: l3(language, 'validées', 'posted', 'مصادق') }
      : { value: String(cashReceipts.length), label: l3(language, 'reçus', 'receipts', 'وصولات') };
    return { hearingHint, sideHint, mattersHint, vaultHint, financeHint };
  }, [hearings, isNotary, escrowAccounts.length, urgentDeadlines, notaryDeeds.length, matters.length, isSecretary, cashReceipts.length, isAccountant, scfEntries, language]);

  const matterRows: HomePreviewRow[] = useMemo(
    () =>
      matters.slice(0, 4).map((m) => ({
        id: m.id,
        primary: `${m.matterNumber} · ${language === 'ar' && m.titleAr ? m.titleAr : m.title}`,
        secondary: [
          language === 'ar' && m.clientNameAr ? m.clientNameAr : m.clientName,
          m.courtJurisdiction,
        ]
          .filter(Boolean)
          .join(' · '),
        trailing: formatMoney(m.retainerAmountDzd, currency),
        statusTone:
          m.status === 'Closed'
            ? 'neutral'
            : m.status === 'PendingHearing'
            ? 'warning'
            : 'positive',
      })),
    [matters, currency, language]
  );

  const hearingRows: HomePreviewRow[] = useMemo(
    () =>
      hearings.slice(0, 4).map((h) => ({
        id: h.id,
        primary:
          (language === 'ar' && h.matterTitleAr ? h.matterTitleAr : h.matterTitle) ||
          h.matterNumber ||
          'Audience',
        secondary: [h.courtName, h.hearingDate, h.hearingTime].filter(Boolean).join(' · '),
        trailing: h.chamber || h.status || '',
        statusTone:
          h.status === 'Postponed' ? 'warning' : h.status === 'Ruled' ? 'positive' : 'neutral',
      })),
    [hearings, language]
  );

  const deedRows: HomePreviewRow[] = useMemo(
    () =>
      notaryDeeds.slice(0, 4).map((d) => ({
        id: d.id,
        primary: `${d.repertoireNumber} · ${language === 'ar' && d.titleAr ? d.titleAr : d.title}`,
        secondary: [d.parties?.vendorName, d.parties?.purchaserName].filter(Boolean).join(' → '),
        trailing: formatMoney(d.transactionValueDzd, currency),
        statusTone: d.status === 'publie_conservation' ? 'positive' : 'warning',
      })),
    [notaryDeeds, currency, language]
  );

  const escrowRows: HomePreviewRow[] = useMemo(
    () =>
      escrowAccounts.slice(0, 4).map((e) => ({
        id: e.id,
        primary: `${e.matterReference} · ${e.clientName}`,
        secondary: e.beneficiaryName,
        trailing: formatMoney(e.currentBalanceDzd, currency),
        statusTone: e.isLocked ? 'warning' : 'positive',
      })),
    [escrowAccounts, currency]
  );

  const deadlineRows: HomePreviewRow[] = useMemo(
    () =>
      deadlines.slice(0, 4).map((dl) => ({
        id: dl.id,
        primary: `${dl.caseNumber} · ${dl.recourseType}`,
        secondary: [dl.courtJurisdiction, dl.terminalExpiryDate].filter(Boolean).join(' · '),
        trailing: dl.status,
        statusTone:
          dl.status === 'critical'
            ? 'danger'
            : dl.status === 'approaching'
            ? 'warning'
            : 'positive',
      })),
    [deadlines]
  );

  const scfRows: HomePreviewRow[] = useMemo(
    () =>
      scfEntries.slice(0, 4).map((s) => ({
        id: s.id,
        primary: `${s.entryNumber} · ${s.libelle}`,
        secondary: [s.journalCode, s.date].join(' · '),
        trailing: formatMoney(s.totalDebitDzd, currency),
        statusTone: s.status === 'validated' ? 'positive' : 'warning',
      })),
    [scfEntries, currency]
  );

  const receiptRows: HomePreviewRow[] = useMemo(
    () =>
      cashReceipts.slice(0, 4).map((r) => ({
        id: r.id,
        primary: `${r.receiptNumber} · ${r.clientName}`,
        secondary: [r.matterTitle, r.paymentMethod].filter(Boolean).join(' · '),
        trailing: formatMoney(r.netCollectedDzd, currency),
        statusTone: 'positive',
      })),
    [cashReceipts, currency]
  );

  const historique = useMemo(
    () =>
      buildLegalHistorique({
        language,
        currency,
        branchName,
        role,
        hearings,
        deadlines,
        matters,
        notaryDeeds,
        scfEntries,
        cashReceipts,
        escrowAccounts,
      }),
    [
      language,
      currency,
      branchName,
      role,
      hearings,
      deadlines,
      matters,
      notaryDeeds,
      scfEntries,
      cashReceipts,
      escrowAccounts,
    ]
  );

  const quickActions: HomeQuickAction[] = [
    ...(canAccessMembers
      ? [
          {
            id: 'legal-matters',
            label: isNotary
              ? l3(language, 'Répertoire des Actes', 'Deeds Registry', 'سجل العقود')
              : l3(language, 'Dossiers & Affaires', 'Active Matters', 'الملفات والقضايا'),
            icon: <Briefcase size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'members' as const,
            onClick: () => setScreenAction('members'),
          },
        ]
      : []),
    ...(canAccessScheduler
      ? [
          {
            id: 'legal-hearings',
            label: isNotary
              ? l3(language, 'Conservation Foncière', 'Land Registry', 'المحافظة العقارية')
              : isAccountant
              ? l3(language, 'Échéances Fiscales G50', 'Tax Calendar', 'المواعيد الجبائية')
              : l3(language, 'Rôle des Audiences', 'Court Hearings', 'جدول الجلسات'),
            icon: <Calendar size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'scheduler' as const,
            onClick: () => setScreenAction('scheduler'),
          },
        ]
      : []),
    ...(canAccessFinance
      ? [
          {
            id: 'legal-trust',
            label: isNotary
              ? l3(language, 'Comptes Séquestre', 'Escrow Accounts', 'حسابات الودائع')
              : l3(language, 'Honoraires & Caisse', 'Trust & Cashier', 'الأتعاب والصندوق'),
            icon: <Scale size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'finance' as const,
            onClick: () => setScreenAction('finance'),
          },
        ]
      : []),
  ];

  const legalPriorityTarget = isNotary && canAccessFinance
    ? ('finance' as const)
    : canAccessScheduler
    ? ('scheduler' as const)
    : canAccessMembers
    ? ('members' as const)
    : ('dashboard' as const);

  const priorityCardNode = (
    <HomePreviewCard
      config={{
        id: 'legal-deadlines',
        tone: 'brown',
        title: isNotary
          ? l3(language, 'Comptes Séquestre', 'Escrow Accounts', 'حسابات الضمان')
          : l3(language, 'Délais de Recours CPCA', 'Statutory Deadlines', 'آجال الطعن القانونية'),
        icon: isNotary ? <Lock size={20} strokeWidth={1.8} aria-hidden="true" /> : <Clock size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: isNotary ? escrowAccounts.length : deadlines.length,
        statusHint: legalHints.sideHint,
        items: isNotary ? escrowRows : deadlineRows,
        targetScreen: legalPriorityTarget,
        emptyTitle: l3(language, 'Aucune échéance urgente.', 'No urgent deadlines.', 'لا توجد مواعيد طارئة.'),
        emptyCtaLabel: l3(language, 'Ouvrir suivi', 'Open schedule', 'فتح المتابعة'),
      }}
    />
  );

  const legalHomeTarget = isSecretary && canAccessFinance
    ? ('finance' as const)
    : canAccessDashboard
    ? ('dashboard' as const)
    : legalPriorityTarget;

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget={legalHomeTarget}
      dashboardLabel={
        isSecretary
          ? l3(language, 'Caisse & Formalités', 'Cashier & Desk', 'الصندوق والاستقبال')
          : undefined
      }
      dashboardIcon={
        isSecretary && legalHomeTarget === 'finance' ? (
          <Scale size={18} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />
        )
      }
      setupOverrides={{ legalMatters: matters }}
      testId={`home-legal-${role}`}
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.legal_accounting}
        heroChildren={
          <HomeHealthCard
            state={legalHealth.state}
            headline={legalHealth.headline}
            summary={legalHealth.summary}
            appStatusLabel={legalHealth.appStatusLabel}
            ctaLabel={legalHealth.ctaLabel}
            onCtaClick={legalHealth.onCtaClick}
            checks={legalHealth.checks}
            stats={[
              {
                id: 'cpca-urgent',
                value: legalHealth.cpcaItems.length,
                label: l3(language, 'CPCA urgents', 'Urgent CPCA', 'آجال حرجة'),
                dropdownTitle: l3(language, 'Délais CPCA à suivre', 'Statutory deadlines', 'آجال الطعن'),
                dropdownItems: legalHealth.cpcaItems,
                dropdownEmptyLabel: l3(language, 'Aucun délai urgent.', 'All deadlines clear.', 'لا توجد آجال حرجة.'),
                dropdownFooterLabel: canAccessScheduler ? l3(language, 'Ouvrir le calendrier', 'Open calendar', 'فتح التقويم') : undefined,
                onDropdownFooterClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
              },
              {
                id: 'hearings',
                value: hearings.length,
                label: l3(language, 'Audiences', 'Hearings', 'الجلسات'),
                onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
              },
              {
                id: 'pending-scf',
                value: legalHealth.pendingScfItems.length,
                label: l3(language, 'Brouillons SCF', 'Draft SCF', 'قيود مسودة'),
                dropdownTitle: l3(language, 'Écritures à valider', 'Draft SCF entries', 'قيود للمصادقة'),
                dropdownItems: legalHealth.pendingScfItems,
                dropdownEmptyLabel: l3(language, 'Toutes les écritures validées.', 'All entries validated.', 'كل القيود مصادق عليها.'),
                dropdownFooterLabel: canAccessFinance ? l3(language, 'Ouvrir la comptabilité', 'Open ledger', 'فتح اليومية') : undefined,
                onDropdownFooterClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
              },
            ]}
          />
        }
        priorityTitle={
          isNotary
            ? l3(language, 'Comptes Séquestre Actifs', 'Active Escrow Accounts', 'حسابات الضمان النشطة')
            : l3(language, 'Délais de Recours CPCA', 'Statutory Deadlines CPCA', 'آجال الطعن القانونية')
        }
        priorityChildren={priorityCardNode}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces du Cabinet', 'Cabinet Spaces', 'أقسام المكتب')}
        displacedPriorityCard={priorityCardNode}
      >
        {canAccessMembers && (
          <HomePreviewCard
            config={{
              id: 'legal-matters',
              tone: 'terracotta',
              title: isNotary
                ? l3(language, 'Répertoire des Actes', 'Notary Deeds Registry', 'فهرس العقود')
                : isAccountant
                ? l3(language, 'Mandats & Sociétés', 'Client Mandates', 'الشركات الموكلة')
                : l3(language, 'Dossiers & Contentieux', 'Matters & Cases', 'القضايا والملفات'),
              icon: isNotary ? <BookOpen size={20} strokeWidth={1.8} aria-hidden="true" /> : <Briefcase size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: isNotary ? notaryDeeds.length : matters.length,
              statusHint: legalHints.mattersHint,
              items: isNotary ? deedRows : matterRows,
              targetScreen: 'members',
              emptyTitle: l3(language, 'Aucun dossier ouvert.', 'No active matters.', 'لا توجد ملفات.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Nouveau dossier', 'Open registry', 'فتح السجل') : undefined,
            }}
          />
        )}

        {canAccessScheduler && (
          <HomePreviewCard
            config={{
              id: 'legal-hearings',
              tone: 'lavender',
              title: isNotary
                ? l3(language, 'Conservation & Cadastre', 'Land & Registry', 'الشهر العقاري')
                : isAccountant
                ? l3(language, 'Échéances G50 & Bilans', 'Tax & Audit Dates', 'مواعيد الجباية')
                : l3(language, 'Audiences & Rôles', 'Court Calendar', 'جدول الجلسات'),
              icon: isNotary ? <Landmark size={20} strokeWidth={1.8} aria-hidden="true" /> : <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: hearings.length,
              statusHint: legalHints.hearingHint,
              items: hearingRows,
              targetScreen: 'scheduler',
              emptyTitle: l3(language, 'Aucune audience planifiée.', 'No scheduled hearings.', 'لا توجد جلسات.'),
              emptyCtaLabel: l3(language, 'Voir calendrier', 'Open calendar', 'فتح التقويم'),
            }}
          />
        )}

        {canAccessRegistrations && (
          <HomePreviewCard
            config={{
              id: 'legal-vault',
              tone: 'brown',
              title: isSecretary
                ? l3(language, 'Accueil & Dépôts', 'Client Intake & Filing', 'الاستقبال والإيداع')
                : l3(language, 'Coffre & Pièces', 'Document Vault', 'أرشيف المستندات'),
              icon: <FileText size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: isSecretary
                ? cashReceipts.length
                : isAccountant
                ? scfEntries.length
                : notaryDeeds.length + matters.length,
              statusHint: legalHints.vaultHint,
              items: isSecretary
                ? receiptRows
                : isAccountant
                ? scfRows
                : deedRows.slice(0, 3),
              targetScreen: 'registrations',
              emptyTitle: isSecretary
                ? l3(language, 'Aucun dépôt enregistré.', 'No filing deposits.', 'لا توجد إيداعات.')
                : l3(language, 'Aucun document archivé.', 'No archived files.', 'لا توجد وثائق.'),
              emptyCtaLabel: isSecretary
                ? l3(language, 'Ouvrir dépôts', 'Open filing', 'فتح الإيداع')
                : l3(language, 'Ouvrir coffre', 'Open vault', 'فتح الأرشيف'),
            }}
          />
        )}

        {canAccessFinance && (
          <HomePreviewCard
            config={{
              id: 'legal-finance',
              tone: 'sage',
              title: isAccountant
                ? l3(language, 'Grand Livre SCF', 'SCF General Ledger', 'اليومية العامة SCF')
                : l3(language, 'Honoraires, Séquestre & Caisse', 'Trust & Cashier', 'الأتعاب والصندوق'),
              icon: <Scale size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: isAccountant ? scfEntries.length : cashReceipts.length,
              statusHint: legalHints.financeHint,
              items: isAccountant ? scfRows : receiptRows,
              targetScreen: 'finance',
              emptyTitle: l3(language, 'Aucune écriture comptable.', 'No accounting entries.', 'لا توجد قيود مالية.'),
              emptyCtaLabel: l3(language, 'Ouvrir caisse', 'Open trust desk', 'فتح المالية'),
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};

// ============================================================================
// 14. LOGISTICS & COURIER DISPATCH (logistics_delivery) — 4-Row Bento Home (44 / 56)
// ============================================================================
export const LogisticsHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessDashboard = useCanAccessScreen('dashboard');
  const canAccessRegistrations = useCanAccessScreen('registrations');
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessMembers = useCanAccessScreen('members');
  const canAccessFinance = useCanAccessScreen('finance');
  const { role, currency, branchName, networkMode, isSyncing } = useAtriumSelector(
    (s) => ({
      role: s.activeLogisticsRole || 'gerant',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'Hub',
      networkMode: s.networkMode,
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const { shipments, bags, manifests, discharges, remittances } = useLogisticsData();

  const totalPendingCod = useMemo(
    () =>
      shipments
        .filter((s) => s.status !== 'Returned' && s.status !== 'Cancelled')
        .reduce((sum, s) => sum + (s.codAmountDzd || 0), 0),
    [shipments]
  );

  const outForDeliveryCount = useMemo(
    () => shipments.filter((s) => s.status === 'OutForDelivery').length,
    [shipments]
  );

  const isFieldScanRole = role === 'hub_sorter' || role === 'stop_desk_agent';
  const canOpenCod = canAccessFinance && !['livreur', 'hub_sorter', 'fleet_manager'].includes(role);

  const logisticsHealth = useMemo(() => {
    const { check: appCheck, appStatusLabel, isOffline } = buildAppSyncCheck(
      networkMode,
      isSyncing,
      language
    );

    const bagDiscrepancies = bags.filter((b) => b.status === 'Discrepancy');
    const issueShipments = shipments.filter(
      (s) => s.status === 'Returned' || s.status === 'Postponed'
    );
    const pendingRemittances = remittances.filter((r) => r.status !== 'Executed');
    const unreconciledManifests = manifests.filter((m) => m.status !== 'Reconciled');

    const bagState: HomeHealthState =
      bagDiscrepancies.length > 0 ? 'unhealthy' : 'healthy';
    const issueState: HomeHealthState =
      issueShipments.length >= 5
        ? 'unhealthy'
        : issueShipments.length > 0
        ? 'attention'
        : 'healthy';
    const codState: HomeHealthState =
      pendingRemittances.length >= 5
        ? 'unhealthy'
        : pendingRemittances.length > 0
        ? 'attention'
        : 'healthy';
    const manifestState: HomeHealthState =
      unreconciledManifests.length >= 5 ? 'attention' : 'healthy';

    const checks: HomeHealthCheckItem[] = [
      appCheck,
      {
        id: 'bags',
        label: l3(language, 'Sacs-navette & scellés', 'Shuttle bags', 'الأكياس والأختام'),
        state: bagState,
        detail:
          bagDiscrepancies.length > 0
            ? l3(language, `${bagDiscrepancies.length} écart(s) détecté(s)`, `${bagDiscrepancies.length} discrepancy(ies)`, `${bagDiscrepancies.length} فروقات مرصودة`)
            : l3(language, `${bags.length} sac(s) conformes`, `${bags.length} bag(s) intact`, `${bags.length} أكياس سليمة`),
        onClick: canAccessRegistrations ? () => setScreenAction('registrations') : undefined,
      },
      {
        id: 'returns',
        label: l3(language, 'Retours & reports', 'Returns & issues', 'المرتجعات والمؤجلة'),
        state: issueState,
        detail:
          issueShipments.length > 0
            ? l3(language, `${issueShipments.length} colis en anomalie`, `${issueShipments.length} issue parcel(s)`, `${issueShipments.length} طرود معلقة`)
            : l3(language, 'Taux de livraison nominal', 'No delivery anomalies', 'لا توجد طرود مرتجعة'),
        onClick: canAccessMembers ? () => setScreenAction('members') : undefined,
      },
      {
        id: 'manifests',
        label: l3(language, 'Tournées chauffeurs', 'Driver manifests', 'مسارات السائقين'),
        state: manifestState,
        detail:
          unreconciledManifests.length > 0
            ? l3(language, `${unreconciledManifests.length} tournée(s) à rapprocher`, `${unreconciledManifests.length} manifest(s) open`, `${unreconciledManifests.length} مسارات قيد التسوية`)
            : l3(language, 'Toutes les tournées rapprochées', 'All manifests reconciled', 'كل المسارات مسواة'),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'cod',
        label: l3(language, 'Règlements COD', 'COD settlements', 'تسويات التحصيل'),
        state: codState,
        detail:
          pendingRemittances.length > 0
            ? l3(language, `${pendingRemittances.length} lot(s) CCP en attente`, `${pendingRemittances.length} pending batch(es)`, `${pendingRemittances.length} دفعات منتظرة`)
            : l3(language, 'Reversements marchands à jour', 'Merchant payouts settled', 'التسويات منتظمة'),
        onClick: canOpenCod ? () => setScreenAction('finance') : undefined,
      },
    ];

    const isFreshEmpty = shipments.length === 0 && bags.length === 0 && manifests.length === 0;
    const overallState = resolveHealthVerdict(checks, isFreshEmpty, isOffline);
    const headline = getHealthVerdictHeadline(overallState, language);

    let summary = l3(
      language,
      `Application synchronisée · ${formatMoney(totalPendingCod, currency)} de COD en suivi.`,
      `App is synced · ${formatMoney(totalPendingCod, currency)} COD tracked.`,
      `التطبيق متزامن · ${formatMoney(totalPendingCod, currency)} قيد المتابعة.`
    );
    let ctaLabel = l3(language, 'Voir le tableau', 'Open dashboard', 'عرض لوحة التحكم');
    let onCtaClick = () =>
      setScreenAction(isFieldScanRole && canAccessRegistrations ? 'registrations' : canAccessDashboard ? 'dashboard' : 'members');

    if (overallState === 'setup') {
      summary = l3(
        language,
        'Enregistrez vos premiers colis et tournées pour démarrer.',
        'Log your first parcels and manifests to activate hub tracking.',
        'سجل أول الطرود والمسارات لبدء المتابعة.'
      );
      ctaLabel = l3(language, 'Ouvrir les colis', 'Open parcels', 'فتح الطرود');
      onCtaClick = () => setScreenAction(canAccessMembers ? 'members' : 'registrations');
    } else if (isOffline) {
      summary = l3(
        language,
        'Hors ligne — les modifications ne sont pas synchronisées.',
        "Offline — changes aren't syncing across devices.",
        'غير متصل — التغييرات لا تُزامن حالياً.'
      );
      ctaLabel = l3(language, 'Ouvrir scanner', 'Open scanner', 'فتح الماسح');
      onCtaClick = () => setScreenAction('registrations');
    } else if (bagDiscrepancies.length > 0) {
      summary = l3(
        language,
        `${bagDiscrepancies.length} sac(s) navette présentent un écart de scellé.`,
        `${bagDiscrepancies.length} shuttle bag(s) flagged with a discrepancy.`,
        `${bagDiscrepancies.length} أكياس فرز بها فرق في الجرد.`
      );
      ctaLabel = l3(language, 'Vérifier les sacs', 'Review bags', 'مراجعة الأكياس');
      onCtaClick = () => setScreenAction('registrations');
    } else if (issueShipments.length >= 5) {
      summary = l3(
        language,
        `${issueShipments.length} colis retournés ou reportés à traiter.`,
        `${issueShipments.length} returned or postponed parcels need review.`,
        `${issueShipments.length} طرود مرتجعة أو مؤجلة للمعالجة.`
      );
      ctaLabel = l3(language, 'Ouvrir les colis', 'Review parcels', 'مراجعة الطرود');
      onCtaClick = () => setScreenAction('members');
    } else if (pendingRemittances.length >= 5) {
      summary = l3(
        language,
        `${pendingRemittances.length} lots de règlement COD restent en attente.`,
        `${pendingRemittances.length} COD payout batch(es) pending execution.`,
        `${pendingRemittances.length} دفعات تسوية بانتظار التحويل.`
      );
      ctaLabel = l3(language, 'Ouvrir COD', 'Review COD', 'مراجعة التحصيل');
      onCtaClick = () => setScreenAction('finance');
    } else if (overallState === 'attention') {
      if (issueShipments.length > 0) {
        summary = l3(
          language,
          `${issueShipments.length} colis retourné(s) ou reporté(s) à suivre.`,
          `${issueShipments.length} returned or postponed parcel(s) to follow up.`,
          `${issueShipments.length} طرود مرتجعة أو مؤجلة للمتابعة.`
        );
        ctaLabel = l3(language, 'Voir les colis', 'Open parcels', 'عرض الطرود');
        onCtaClick = () => setScreenAction('members');
      } else if (pendingRemittances.length > 0) {
        summary = l3(
          language,
          `${pendingRemittances.length} lot(s) COD en attente de virement.`,
          `${pendingRemittances.length} COD batch(es) pending payout.`,
          `${pendingRemittances.length} دفعات COD منتظرة.`
        );
        ctaLabel = l3(language, 'Ouvrir caisse COD', 'Open COD', 'فتح التحصيل');
        onCtaClick = () => setScreenAction('finance');
      } else {
        summary = l3(
          language,
          `${unreconciledManifests.length} tournée(s) en attente de rapprochement.`,
          `${unreconciledManifests.length} manifest(s) awaiting reconciliation.`,
          `${unreconciledManifests.length} مسارات بانتظار التسوية.`
        );
        ctaLabel = l3(language, 'Voir les tournées', 'Open manifests', 'عرض المسارات');
        onCtaClick = () => setScreenAction('scheduler');
      }
    }

    const issueItems: HomeHealthDropdownItem[] = issueShipments.map((s) => ({
      id: s.id,
      primary: `${s.trackingCode} · ${s.recipientName}`,
      secondary: s.destinationWilaya,
      trailing: s.status,
      state: s.status === 'Returned' ? 'unhealthy' : 'attention',
      onClick: () => setScreenAction('members'),
    }));

    const codItems: HomeHealthDropdownItem[] = pendingRemittances.map((r) => ({
      id: r.id,
      primary: `${r.batchNumber} · ${r.merchantName}`,
      secondary: r.paymentChannel,
      trailing: formatMoney(r.netPayoutDzd, currency),
      state: 'attention',
      onClick: () => setScreenAction('finance'),
    }));

    return {
      state: overallState,
      headline,
      summary,
      appStatusLabel,
      ctaLabel,
      onCtaClick,
      checks,
      issueItems,
      codItems,
    };
  }, [
    networkMode,
    isSyncing,
    language,
    bags,
    shipments,
    remittances,
    manifests,
    totalPendingCod,
    currency,
    canAccessRegistrations,
    canAccessMembers,
    canAccessScheduler,
    canOpenCod,
    canAccessDashboard,
    isFieldScanRole,
  ]);

  const logisticsHints = useMemo(() => {
    const bagsHint: HomeRowStatusHint = {
      value: String(bags.length),
      label: l3(language, 'sacs', 'bags', 'أكياس'),
    };
    const parcelsHint: HomeRowStatusHint = {
      value: String(shipments.length),
      label: l3(language, 'colis', 'parcels', 'طرود'),
    };
    const manifestsHint: HomeRowStatusHint = {
      value: String(manifests.length),
      label: l3(language, 'tournées', 'runs', 'مسارات'),
    };
    const codHint: HomeRowStatusHint = {
      value: String(remittances.length),
      label: l3(language, 'lots CCP', 'batches', 'دفعات'),
    };
    return { bagsHint, parcelsHint, manifestsHint, codHint };
  }, [bags.length, shipments.length, manifests.length, remittances.length, language]);

  const shipmentRows: HomePreviewRow[] = useMemo(
    () =>
      shipments.slice(0, 4).map((s) => ({
        id: s.id,
        primary: `${s.trackingCode} · ${s.recipientName}`,
        secondary: [s.destinationWilaya, s.merchantName, s.deliveryMode]
          .filter(Boolean)
          .join(' · '),
        trailing: formatMoney(s.codAmountDzd, currency),
        statusTone:
          s.status === 'Delivered'
            ? 'positive'
            : s.status === 'Returned' || s.status === 'Postponed'
            ? 'danger'
            : 'warning',
      })),
    [shipments, currency]
  );

  const manifestRows: HomePreviewRow[] = useMemo(
    () =>
      manifests.slice(0, 4).map((m) => ({
        id: m.id,
        primary: `${m.manifestNumber} · ${m.driverName}`,
        secondary: [m.zoneWilaya, m.vehiclePlate, `${m.totalShipmentsCount} colis`]
          .filter(Boolean)
          .join(' · '),
        trailing: formatMoney(m.totalCodExpectedDzd, currency),
        statusTone: m.status === 'Reconciled' ? 'positive' : 'warning',
      })),
    [manifests, currency]
  );

  const bagRows: HomePreviewRow[] = useMemo(
    () =>
      bags.slice(0, 4).map((b) => ({
        id: b.id,
        primary: `${b.bagCode} · #${b.securitySealNumber}`,
        secondary: `W${b.originHubWilaya} → W${b.destinationHubWilaya} · ${b.totalItemCount} colis`,
        trailing: `${b.totalWeightKg} kg`,
        statusTone:
          b.status === 'Discrepancy' ? 'danger' : b.status === 'Received' ? 'positive' : 'warning',
      })),
    [bags]
  );

  const remittanceRows: HomePreviewRow[] = useMemo(
    () =>
      remittances.slice(0, 4).map((r) => ({
        id: r.id,
        primary: `${r.batchNumber} · ${r.merchantName}`,
        secondary: r.paymentChannel,
        trailing: formatMoney(r.netPayoutDzd, currency),
        statusTone: r.status === 'Executed' ? 'positive' : 'warning',
      })),
    [remittances, currency]
  );

  const historique = useMemo(
    () =>
      buildLogisticsHistorique({
        language,
        currency,
        branchName,
        shipments,
        manifests,
        bags,
        remittances,
        discharges,
      }),
    [language, currency, branchName, shipments, manifests, bags, remittances, discharges]
  );

  const quickActions: HomeQuickAction[] = [
    ...(canAccessRegistrations
      ? [
          {
            id: 'log-scanner',
            label: l3(language, 'Scanner Hub & Sacs', 'Hub Scanner', 'ماسح الفرز'),
            icon: <Boxes size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'registrations' as const,
            onClick: () => setScreenAction('registrations'),
          },
        ]
      : []),
    ...(canAccessScheduler
      ? [
          {
            id: 'log-manifests',
            label: l3(language, 'Tournées & Feuilles de Route', 'Driver Manifests', 'مسارات التوزيع'),
            icon: <Truck size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'scheduler' as const,
            onClick: () => setScreenAction('scheduler'),
          },
        ]
      : []),
    ...(canAccessMembers
      ? [
          {
            id: 'log-shipments',
            label: l3(language, 'Colis & Expéditions', 'All Parcels', 'الطرود والشحنات'),
            icon: <Package size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'members' as const,
            onClick: () => setScreenAction('members'),
          },
        ]
      : []),
  ];

  const logPriorityTarget = canAccessRegistrations
    ? ('registrations' as const)
    : canAccessMembers
    ? ('members' as const)
    : ('dashboard' as const);

  const priorityCardNode = (
    <HomePreviewCard
      config={{
        id: 'log-bags',
        tone: 'brown',
        title: l3(language, 'Sacs-Navette & Scanner', 'Shuttle Bags & Scanner', 'الأكياس والماسح'),
        icon: <Boxes size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: bags.length,
        statusHint: logisticsHints.bagsHint,
        items: bagRows,
        targetScreen: logPriorityTarget,
        emptyTitle: l3(language, 'Aucun sac en transit.', 'No shuttle bags open.', 'لا توجد أكياس فرز.'),
        emptyCtaLabel: l3(language, 'Ouvrir scanner', 'Open scanner', 'فتح الماسح'),
      }}
    />
  );

  const logHomeTarget = isFieldScanRole && canAccessRegistrations
    ? ('registrations' as const)
    : canAccessDashboard
    ? ('dashboard' as const)
    : logPriorityTarget;

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget={logHomeTarget}
      dashboardLabel={
        isFieldScanRole
          ? l3(language, 'Poste Scanner', 'Scanner Desk', 'محطة المسح')
          : undefined
      }
      dashboardIcon={
        isFieldScanRole && logHomeTarget === 'registrations' ? (
          <Boxes size={18} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />
        )
      }
      testId={`home-logistics-${role}`}
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.logistics_delivery}
        heroChildren={
          <HomeHealthCard
            state={logisticsHealth.state}
            headline={logisticsHealth.headline}
            summary={logisticsHealth.summary}
            appStatusLabel={logisticsHealth.appStatusLabel}
            ctaLabel={logisticsHealth.ctaLabel}
            onCtaClick={logisticsHealth.onCtaClick}
            checks={logisticsHealth.checks}
            stats={[
              {
                id: 'out-delivery',
                value: outForDeliveryCount,
                label: l3(language, 'En tournée', 'Out now', 'قيد التوصيل'),
                onClick: canAccessMembers ? () => setScreenAction('members') : undefined,
              },
              {
                id: 'issues',
                value: logisticsHealth.issueItems.length,
                label: l3(language, 'Anomalies', 'Issues', 'مرتجعات'),
                dropdownTitle: l3(language, 'Colis retournés / reportés', 'Issue parcels', 'طرود معلقة'),
                dropdownItems: logisticsHealth.issueItems,
                dropdownEmptyLabel: l3(language, 'Aucune anomalie livraison.', 'No delivery issues.', 'لا توجد طرود مرتجعة.'),
                dropdownFooterLabel: canAccessMembers ? l3(language, 'Ouvrir les colis', 'Open parcels', 'فتح الطرود') : undefined,
                onDropdownFooterClick: canAccessMembers ? () => setScreenAction('members') : undefined,
              },
              {
                id: 'cod-pending',
                value: logisticsHealth.codItems.length,
                label: l3(language, 'COD attente', 'COD open', 'تسويات'),
                dropdownTitle: l3(language, 'Lots COD à exécuter', 'Pending COD batches', 'دفعات COD'),
                dropdownItems: logisticsHealth.codItems,
                dropdownEmptyLabel: l3(language, 'Tous les règlements sont soldés.', 'All payouts executed.', 'كل التسويات منفذة.'),
                dropdownFooterLabel: canOpenCod ? l3(language, 'Ouvrir COD', 'Open COD', 'فتح التحصيل') : undefined,
                onDropdownFooterClick: canOpenCod ? () => setScreenAction('finance') : undefined,
              },
            ]}
          />
        }
        priorityTitle={l3(language, 'Sacs-Navette & Scanner', 'Shuttle Bags Priority', 'أولويات الأكياس والفرز')}
        priorityChildren={priorityCardNode}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces Dispatch & Guichet', 'Dispatch Spaces', 'أقسام التوزيع')}
        displacedPriorityCard={priorityCardNode}
      >
        {canAccessMembers && (
          <HomePreviewCard
            config={{
              id: 'log-shipments',
              tone: 'terracotta',
              title: l3(language, 'Colis & Stop-Desk', 'Parcels & Stop-Desk', 'الطرود ونقاط الاستلام'),
              icon: <Package size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: shipments.length,
              countLabel: `${outForDeliveryCount} ${l3(language, 'en tournée', 'out', 'قيد التوصيل')}`,
              statusHint: logisticsHints.parcelsHint,
              items: shipmentRows,
              targetScreen: 'members',
              emptyTitle: l3(language, 'Aucun colis enregistré.', 'No parcels logged.', 'لا توجد طرود.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Nouvel envoi', 'View parcels', 'عرض الطرود') : undefined,
            }}
          />
        )}

        {canAccessScheduler && (
          <HomePreviewCard
            config={{
              id: 'log-manifests',
              tone: 'lavender',
              title: l3(language, 'Feuilles de Route Chauffeurs', 'Driver Manifests', 'جداول السائقين'),
              icon: <Truck size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: manifests.length,
              statusHint: logisticsHints.manifestsHint,
              items: manifestRows,
              targetScreen: 'scheduler',
              emptyTitle: l3(language, 'Aucune tournée émise.', 'No manifests created.', 'لا توجد جداول توصيل.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Créer tournée', 'Open manifests', 'فتح المسارات') : undefined,
            }}
          />
        )}

        {canOpenCod && (
          <HomePreviewCard
            config={{
              id: 'log-cod',
              tone: 'sage',
              title: l3(language, 'Décharges & Virements COD', 'COD Settlement & CCP', 'تحصيل وتسوية التجار'),
              icon: <CreditCard size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: remittances.length,
              statusHint: logisticsHints.codHint,
              items: remittanceRows,
              targetScreen: 'finance',
              emptyTitle: l3(language, 'Aucun règlement marchand.', 'No COD settlements yet.', 'لا توجد تسويات.'),
              emptyCtaLabel: l3(language, 'Ouvrir caisse COD', 'Open COD finance', 'فتح التحصيل'),
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};

// ============================================================================
// 15. CONSTRUCTION & BTP (construction_contractor) — 4-Row Bento Home (44 / 56)
// ============================================================================
export const ContractorHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessDashboard = useCanAccessScreen('dashboard');
  const canAccessMembers = useCanAccessScreen('members');
  const canAccessShop = useCanAccessScreen('shop');
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessFinance = useCanAccessScreen('finance');
  const { role, currency, branchName, networkMode, isSyncing } = useAtriumSelector(
    (s) => ({
      role: s.activeContractorRole || 'gerant',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'BTP',
      networkMode: s.networkMode,
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const { projects, boqItems, dailyLogs, dgps, serviceOrders, concretePours } =
    useContractorData();

  const totalContractValue = useMemo(
    () => projects.reduce((sum, p) => sum + (p.contractAmountDzd || 0), 0),
    [projects]
  );

  const isForeman = role === 'chef_chantier';

  const contractorHealth = useMemo(() => {
    const { check: appCheck, appStatusLabel, isOffline } = buildAppSyncCheck(
      networkMode,
      isSyncing,
      language
    );

    const stoppages = dailyLogs.filter((dl) => dl.hasWorkStoppage);
    const openDgps = dgps.filter((d) => d.status !== 'Paid');
    const activeSites = projects.filter((p) => p.status === 'InProgress');
    const pendingOrders = serviceOrders.filter((os) => os.status !== 'Executed');

    const stoppageState: HomeHealthState =
      stoppages.length > 0 ? 'unhealthy' : 'healthy';
    const dgpState: HomeHealthState =
      openDgps.length >= 4
        ? 'unhealthy'
        : openDgps.length > 0
        ? 'attention'
        : 'healthy';
    const osState: HomeHealthState =
      pendingOrders.length > 0 ? 'attention' : 'healthy';
    const siteState: HomeHealthState =
      projects.length > 0 && boqItems.length === 0 ? 'attention' : 'healthy';

    const checks: HomeHealthCheckItem[] = [
      appCheck,
      {
        id: 'stoppages',
        label: l3(language, 'Arrêts de chantier', 'Work stoppages', 'توقفات الورشة'),
        state: stoppageState,
        detail:
          stoppages.length > 0
            ? l3(language, `${stoppages.length} arrêt(s) signalé(s)`, `${stoppages.length} stoppage(s) logged`, `${stoppages.length} توقفات مسجلة`)
            : l3(language, 'Aucune interruption', 'No work interruptions', 'لا توجد توقفات'),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'dgp',
        label: l3(language, 'Situations DGP', 'DGP billings', 'كشوف الأشغال'),
        state: dgpState,
        detail:
          openDgps.length > 0
            ? l3(language, `${openDgps.length} décompte(s) non payé(s)`, `${openDgps.length} unpaid statement(s)`, `${openDgps.length} كشوف غير مدفوعة`)
            : l3(language, 'Tous les décomptes réglés', 'All billings settled', 'كل الكشوف مدفوعة'),
        onClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
      },
      {
        id: 'os',
        label: l3(language, 'Ordres de service', 'Service orders', 'أوامر الخدمة'),
        state: osState,
        detail:
          pendingOrders.length > 0
            ? l3(language, `${pendingOrders.length} OS en attente`, `${pendingOrders.length} pending order(s)`, `${pendingOrders.length} أوامر معلقة`)
            : l3(language, 'Tous les OS exécutés', 'All orders executed', 'كل الأوامر منفذة'),
        onClick: canAccessMembers ? () => setScreenAction('members') : undefined,
      },
      {
        id: 'boq',
        label: l3(language, 'Métrés & DQE', 'BOQ progress', 'جدول الكميات'),
        state: siteState,
        detail:
          boqItems.length > 0
            ? l3(language, `${boqItems.length} poste(s) suivis`, `${boqItems.length} BOQ line(s) tracked`, `${boqItems.length} بنود متابعة`)
            : l3(language, 'Aucun poste DQE saisi', 'No BOQ lines added', 'لا توجد بنود'),
        onClick: canAccessShop ? () => setScreenAction('shop') : undefined,
      },
    ];

    const isFreshEmpty = projects.length === 0 && dgps.length === 0 && dailyLogs.length === 0;
    const overallState = resolveHealthVerdict(checks, isFreshEmpty, isOffline);
    const headline = getHealthVerdictHeadline(overallState, language);

    let summary = l3(
      language,
      `Application synchronisée · ${formatMoney(totalContractValue, currency)} de marchés actifs.`,
      `App is synced · ${formatMoney(totalContractValue, currency)} in active contracts.`,
      `التطبيق متزامن · ${formatMoney(totalContractValue, currency)} حجم الصفقات.`
    );
    let ctaLabel = l3(language, 'Voir le tableau', 'Open dashboard', 'عرض لوحة التحكم');
    let onCtaClick = () =>
      setScreenAction(isForeman && canAccessScheduler ? 'scheduler' : canAccessDashboard ? 'dashboard' : 'members');

    if (overallState === 'setup') {
      summary = l3(
        language,
        'Créez vos premiers marchés et chantiers pour activer le suivi.',
        'Add your first construction sites to start live tracking.',
        'أضف أول الورشات والمشاريع لبدء المتابعة.'
      );
      ctaLabel = l3(language, 'Ouvrir les chantiers', 'Open sites', 'فتح الورشات');
      onCtaClick = () => setScreenAction(canAccessMembers ? 'members' : 'scheduler');
    } else if (isOffline) {
      summary = l3(
        language,
        'Hors ligne — les modifications ne sont pas synchronisées.',
        "Offline — changes aren't syncing across devices.",
        'غير متصل — التغييرات لا تُزامن حالياً.'
      );
      ctaLabel = l3(language, 'Ouvrir le journal', 'Open site log', 'فتح اليومية');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (stoppages.length > 0) {
      summary = l3(
        language,
        `${stoppages.length} arrêt(s) de chantier signalé(s) dans le journal.`,
        `${stoppages.length} work stoppage(s) reported in daily site logs.`,
        `${stoppages.length} توقفات مسجلة في يومية الورشة.`
      );
      ctaLabel = l3(language, 'Voir le journal', 'Review logs', 'مراجعة اليومية');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (openDgps.length >= 4) {
      summary = l3(
        language,
        `${openDgps.length} situations DGP restent en attente de règlement.`,
        `${openDgps.length} DGP progress billings remain unpaid.`,
        `${openDgps.length} كشوف أشغال غير مسددة.`
      );
      ctaLabel = l3(language, 'Ouvrir les DGP', 'Review billings', 'مراجعة الكشوف');
      onCtaClick = () => setScreenAction('finance');
    } else if (overallState === 'attention') {
      if (openDgps.length > 0) {
        summary = l3(
          language,
          `${openDgps.length} situation(s) DGP en attente de paiement.`,
          `${openDgps.length} DGP statement(s) awaiting payment.`,
          `${openDgps.length} كشوف بانتظار الدفع.`
        );
        ctaLabel = l3(language, 'Ouvrir décomptes', 'Open billing', 'فتح الكشوف');
        onCtaClick = () => setScreenAction('finance');
      } else if (pendingOrders.length > 0) {
        summary = l3(
          language,
          `${pendingOrders.length} ordre(s) de service en attente d’exécution.`,
          `${pendingOrders.length} service order(s) pending execution.`,
          `${pendingOrders.length} أوامر خدمة قيد التنفيذ.`
        );
        ctaLabel = l3(language, 'Voir les chantiers', 'Open sites', 'عرض الورشات');
        onCtaClick = () => setScreenAction('members');
      } else {
        summary = l3(
          language,
          'Renseignez le DQE pour suivre l’avancement des quantités.',
          'Add BOQ lines to track executed quantities.',
          'أضف جدول الكميات لمتابعة الإنجاز.'
        );
        ctaLabel = l3(language, 'Ouvrir DQE', 'Open BOQ', 'فتح الكميات');
        onCtaClick = () => setScreenAction('shop');
      }
    }

    const openDgpItems: HomeHealthDropdownItem[] = openDgps.map((d) => ({
      id: d.id,
      primary: `${d.dgpNumber} · ${d.periodLabel}`,
      secondary: d.issuedDate,
      trailing: formatMoney(d.netPayableDzd, currency),
      state: 'attention',
      onClick: () => setScreenAction('finance'),
    }));

    const stoppageItems: HomeHealthDropdownItem[] = stoppages.map((dl) => ({
      id: dl.id,
      primary: `${dl.date} · ${dl.weather}`,
      secondary: dl.tasksAccomplished,
      trailing: `${dl.headcountWorkers} ouv.`,
      state: 'unhealthy',
      onClick: () => setScreenAction('scheduler'),
    }));

    return {
      state: overallState,
      headline,
      summary,
      appStatusLabel,
      ctaLabel,
      onCtaClick,
      checks,
      activeSitesCount: activeSites.length,
      openDgpItems,
      stoppageItems,
    };
  }, [
    networkMode,
    isSyncing,
    language,
    dailyLogs,
    dgps,
    projects,
    serviceOrders,
    boqItems.length,
    totalContractValue,
    currency,
    canAccessScheduler,
    canAccessFinance,
    canAccessMembers,
    canAccessShop,
    canAccessDashboard,
    isForeman,
  ]);

  const contractorHints = useMemo(() => {
    const osHint: HomeRowStatusHint = {
      value: String(serviceOrders.length + concretePours.length),
      label: l3(language, 'OS / béton', 'orders', 'أوامر'),
    };
    const siteHint: HomeRowStatusHint = {
      value: String(projects.length),
      label: l3(language, 'marchés', 'sites', 'مشاريع'),
    };
    const boqHint: HomeRowStatusHint = {
      value: String(boqItems.length),
      label: l3(language, 'postes', 'lines', 'بنود'),
    };
    const logHint: HomeRowStatusHint = {
      value: String(dailyLogs.length),
      label: l3(language, 'rapports', 'logs', 'تقارير'),
    };
    const dgpHint: HomeRowStatusHint = {
      value: String(dgps.length),
      label: l3(language, 'DGP', 'DGP', 'كشوف'),
    };
    return { osHint, siteHint, boqHint, logHint, dgpHint };
  }, [serviceOrders.length, concretePours.length, projects.length, boqItems.length, dailyLogs.length, dgps.length, language]);

  const projectRows: HomePreviewRow[] = useMemo(
    () =>
      projects.slice(0, 4).map((p) => ({
        id: p.id,
        primary: `${p.projectCode} · ${p.projectName}`,
        secondary: [p.clientName, p.siteLocation].filter(Boolean).join(' · '),
        trailing: `${p.progressPercent}%`,
        statusTone: p.status === 'InProgress' ? 'positive' : 'warning',
      })),
    [projects]
  );

  const boqRows: HomePreviewRow[] = useMemo(
    () =>
      boqItems.slice(0, 4).map((b) => ({
        id: b.id,
        primary: `${b.itemCode} · ${b.designation}`,
        secondary: `${b.executedQty}/${b.plannedQty} ${b.unit}`,
        trailing: formatMoney(b.totalExecutedDzd, currency),
        statusTone: b.executedQty >= b.plannedQty ? 'positive' : 'neutral',
      })),
    [boqItems, currency]
  );

  const logRows: HomePreviewRow[] = useMemo(
    () =>
      dailyLogs.slice(0, 4).map((dl) => ({
        id: dl.id,
        primary: `${dl.date} · ${dl.weather}`,
        secondary: dl.tasksAccomplished,
        trailing: `${dl.headcountWorkers} ouv.`,
        statusTone: dl.hasWorkStoppage ? 'danger' : 'positive',
      })),
    [dailyLogs]
  );

  const dgpRows: HomePreviewRow[] = useMemo(
    () =>
      dgps.slice(0, 4).map((d) => ({
        id: d.id,
        primary: `${d.dgpNumber} · ${d.periodLabel}`,
        secondary: d.issuedDate,
        trailing: formatMoney(d.netPayableDzd, currency),
        statusTone: d.status === 'Paid' ? 'positive' : 'warning',
      })),
    [dgps, currency]
  );

  const historique = useMemo(
    () =>
      buildContractorHistorique({
        language,
        currency,
        branchName,
        dailyLogs,
        dgps,
        serviceOrders,
        concretePours,
        projects,
        boqItems,
      }),
    [language, currency, branchName, dailyLogs, dgps, serviceOrders, concretePours, projects, boqItems]
  );

  const contractorPriorityTarget = canAccessMembers
    ? ('members' as const)
    : canAccessScheduler
    ? ('scheduler' as const)
    : canAccessShop
    ? ('shop' as const)
    : ('dashboard' as const);

  const quickActions: HomeQuickAction[] = [
    ...(canAccessMembers
      ? [
          {
            id: 'btp-sites',
            label: l3(language, 'Marchés & Ordres de Service', 'Sites & Orders', 'المشاريع والأوامر'),
            icon: <HardHat size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'members' as const,
            onClick: () => setScreenAction('members'),
          },
        ]
      : []),
    ...(canAccessShop
      ? [
          {
            id: 'btp-boq',
            label: l3(language, 'Métrés & DQE', 'BOQ & Quantities', 'جدول الكميات'),
            icon: <ClipboardList size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'shop' as const,
            onClick: () => setScreenAction('shop'),
          },
        ]
      : []),
    ...(canAccessScheduler
      ? [
          {
            id: 'btp-logs',
            label: l3(language, 'Journal de Chantier & Béton', 'Daily Site Logs', 'اليومية والخرسانة'),
            icon: <CheckCircle2 size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'scheduler' as const,
            onClick: () => setScreenAction('scheduler'),
          },
        ]
      : []),
  ];

  const priorityCardNode = (
    <HomePreviewCard
      config={{
        id: 'btp-os-concrete',
        tone: 'brown',
        title: l3(language, 'Ordres de Service & Béton', 'Service Orders & Concrete', 'أوامر الخدمة والخرسانة'),
        icon: <FileText size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: serviceOrders.length + concretePours.length,
        statusHint: contractorHints.osHint,
        items: serviceOrders.slice(0, 4).map((os) => ({
          id: os.id,
          primary: `${os.osNumber} · ${os.osType}`,
          secondary: os.effectiveDate,
          trailing: os.status,
          statusTone: os.status === 'Executed' ? 'positive' : 'warning',
        })),
        targetScreen: contractorPriorityTarget,
        emptyTitle: l3(language, 'Aucun ordre de service.', 'No service orders logged.', 'لا توجد أوامر خدمة.'),
        emptyCtaLabel: l3(language, 'Voir chantiers', 'Open sites', 'فتح الورشات'),
      }}
    />
  );

  const contractorHomeTarget = isForeman && canAccessScheduler
    ? ('scheduler' as const)
    : canAccessDashboard
    ? ('dashboard' as const)
    : contractorPriorityTarget;

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget={contractorHomeTarget}
      dashboardLabel={
        isForeman
          ? l3(language, 'Journal Chantier', 'Open Site Log', 'فتح اليومية')
          : undefined
      }
      dashboardIcon={
        isForeman && contractorHomeTarget === 'scheduler' ? (
          <CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />
        )
      }
      setupOverrides={{ btpProjects: projects }}
      testId={`home-contractor-${role}`}
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.construction_contractor}
        heroChildren={
          <HomeHealthCard
            state={contractorHealth.state}
            headline={contractorHealth.headline}
            summary={contractorHealth.summary}
            appStatusLabel={contractorHealth.appStatusLabel}
            ctaLabel={contractorHealth.ctaLabel}
            onCtaClick={contractorHealth.onCtaClick}
            checks={contractorHealth.checks}
            stats={[
              {
                id: 'active-sites',
                value: contractorHealth.activeSitesCount,
                label: l3(language, 'Chantiers', 'Active sites', 'ورشات نشطة'),
                onClick: canAccessMembers ? () => setScreenAction('members') : undefined,
              },
              {
                id: 'open-dgp',
                value: contractorHealth.openDgpItems.length,
                label: l3(language, 'DGP ouverts', 'Open DGP', 'كشوف جارية'),
                dropdownTitle: l3(language, 'Situations à encaisser', 'Unpaid DGP billings', 'كشوف غير مدفوعة'),
                dropdownItems: contractorHealth.openDgpItems,
                dropdownEmptyLabel: l3(language, 'Toutes les situations payées.', 'All DGP paid.', 'كل الكشوف مدفوعة.'),
                dropdownFooterLabel: canAccessFinance ? l3(language, 'Ouvrir décomptes', 'Open billing', 'فتح الكشوف') : undefined,
                onDropdownFooterClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
              },
              {
                id: 'stoppages',
                value: contractorHealth.stoppageItems.length,
                label: l3(language, 'Arrêts', 'Stoppages', 'توقفات'),
                dropdownTitle: l3(language, 'Arrêts de chantier', 'Work stoppages', 'توقفات الورشة'),
                dropdownItems: contractorHealth.stoppageItems,
                dropdownEmptyLabel: l3(language, 'Aucun arrêt signalé.', 'No stoppages logged.', 'لا توجد توقفات.'),
                dropdownFooterLabel: canAccessScheduler ? l3(language, 'Ouvrir le journal', 'Open logs', 'فتح اليومية') : undefined,
                onDropdownFooterClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
              },
            ]}
          />
        }
        priorityTitle={l3(language, 'Ordres de Service & Béton', 'Service Orders & Concrete', 'أوامر الخدمة والخرسانة')}
        priorityChildren={priorityCardNode}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces Chantiers & Études', 'Site Workspaces', 'أقسام الأشغال')}
        displacedPriorityCard={priorityCardNode}
      >
        {canAccessMembers && (
          <HomePreviewCard
            config={{
              id: 'btp-projects',
              tone: 'terracotta',
              title: l3(language, 'Chantiers & Marchés', 'Active Sites', 'الورشات الجارية'),
              icon: <HardHat size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: projects.length,
              statusHint: contractorHints.siteHint,
              items: projectRows,
              targetScreen: 'members',
              emptyTitle: l3(language, 'Aucun chantier actif.', 'No active projects.', 'لا توجد ورشات.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Nouveau marché', 'Open sites', 'فتح المشاريع') : undefined,
            }}
          />
        )}

        {canAccessShop && (
          <HomePreviewCard
            config={{
              id: 'btp-boq',
              tone: 'lavender',
              title: l3(language, 'DQE & Attachements', 'BOQ & Quantities', 'جدول الكميات والأسعار'),
              icon: <ClipboardList size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: boqItems.length,
              statusHint: contractorHints.boqHint,
              items: boqRows,
              targetScreen: 'shop',
              emptyTitle: l3(language, 'Aucun poste DQE saisi.', 'No BOQ lines added.', 'لا توجد بنود كمية.'),
              emptyCtaLabel: l3(language, 'Ouvrir DQE', 'Open BOQ', 'فتح الكميات'),
            }}
          />
        )}

        {canAccessScheduler && (
          <HomePreviewCard
            config={{
              id: 'btp-logs',
              tone: 'brown',
              title: l3(language, 'Journal de Chantier & Météo', 'Daily Logs & CACOBATPH', 'يومية الورشة والأحوال'),
              icon: <CheckCircle2 size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: dailyLogs.length,
              statusHint: contractorHints.logHint,
              items: logRows,
              targetScreen: 'scheduler',
              emptyTitle: l3(language, 'Aucun rapport journalier.', 'No daily site logs.', 'لا توجد تقارير يومية.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Saisir journal', 'Log daily report', 'إضافة يومية') : undefined,
            }}
          />
        )}

        {canAccessFinance && (
          <HomePreviewCard
            config={{
              id: 'btp-billing',
              tone: 'sage',
              title: l3(language, 'Situations Mensuelles (DGP)', 'Progress Billings (DGP)', 'كشوف الأشغال الشهرية'),
              icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: dgps.length,
              statusHint: contractorHints.dgpHint,
              items: dgpRows,
              targetScreen: 'finance',
              emptyTitle: l3(language, 'Aucune situation émise.', 'No DGP statements.', 'لا توجد كشوف شهرية.'),
              emptyCtaLabel: l3(language, 'Ouvrir décomptes', 'Open billing', 'فتح الكشوف'),
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};

// ============================================================================
// 16. AGRICULTURE & LIVESTOCK (agriculture_farming) — Standardized 4-Row Bento Home (42 / 58)
// ============================================================================
export const AgricultureHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessDashboard = useCanAccessScreen('dashboard');
  const canAccessMembers = useCanAccessScreen('members');
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessShop = useCanAccessScreen('shop');
  const canAccessRegistrations = useCanAccessScreen('registrations');
  const canAccessClients = useCanAccessScreen('clients');
  const canAccessFinance = useCanAccessScreen('finance');
  const { role, currency, branchName, networkMode, isSyncing } = useAtriumSelector(
    (s) => ({
      role: s.activeAgriRole || 'gerant',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'Exploitation',
      networkMode: s.networkMode,
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const {
    parcels,
    cropCycles,
    workers,
    pointages,
    dairyCows,
    milkingRecords,
    weighbridgeTickets,
  } = useAgricultureData();

  const totalHectares = useMemo(
    () => parcels.reduce((sum, p) => sum + (p.surfaceHectares || 0), 0),
    [parcels]
  );

  const darLockoutsCount = useMemo(
    () => cropCycles.filter((c) => c.currentPhase === 'treatment_locked').length,
    [cropCycles]
  );

  const parcelRows: HomePreviewRow[] = useMemo(
    () =>
      parcels.slice(0, 4).map((p) => ({
        id: p.id,
        primary: p.name,
        secondary: [p.currentCrop || p.soilType, p.irrigationType].filter(Boolean).join(' · '),
        trailing: `${p.surfaceHectares} ha`,
        statusTone:
          p.status === 'Harvesting' || p.status === 'Growing'
            ? 'positive'
            : p.status === 'Damaged'
            ? 'danger'
            : 'warning',
      })),
    [parcels]
  );

  const cycleRows: HomePreviewRow[] = useMemo(
    () =>
      cropCycles.slice(0, 4).map((c) => ({
        id: c.id,
        primary: `${c.cropName} · ${c.variety}`,
        secondary: [
          c.projectedHarvestDate,
          c.activeDarLockoutUntil ? `DAR ${c.activeDarLockoutUntil}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
        trailing: `${c.projectedYieldQtx} Qx`,
        statusTone:
          c.currentPhase === 'treatment_locked'
            ? 'danger'
            : c.currentPhase === 'ready_harvest'
            ? 'positive'
            : 'warning',
      })),
    [cropCycles]
  );

  const cowRows: HomePreviewRow[] = useMemo(
    () =>
      dairyCows.slice(0, 4).map((cw) => ({
        id: cw.id,
        primary: `${cw.earTagNumber} · ${cw.nameOrNumber}`,
        secondary: [cw.breed, cw.reproStatus].filter(Boolean).join(' · '),
        trailing: `${cw.dailyAvgLiters} L/j`,
        statusTone: cw.isInWithholdingLockout ? 'danger' : 'positive',
      })),
    [dairyCows]
  );

  const weighRows: HomePreviewRow[] = useMemo(
    () =>
      weighbridgeTickets.slice(0, 4).map((w) => ({
        id: w.id,
        primary: `${w.ticketNumber} · ${w.cropDesignation}`,
        secondary: [w.buyerName, `${w.netWeightKg} kg`].filter(Boolean).join(' · '),
        trailing: formatMoney(w.totalAmountDzd, currency),
        statusTone: w.remainingDueDzd > 0 ? 'warning' : 'positive',
      })),
    [weighbridgeTickets, currency]
  );

  const pointageRows: HomePreviewRow[] = useMemo(
    () =>
      pointages.slice(0, 4).map((pt) => ({
        id: pt.id,
        primary: pt.workerName,
        secondary: [pt.parcelName, `${pt.cratesCollected} caisses`, pt.date]
          .filter(Boolean)
          .join(' · '),
        trailing: formatMoney(pt.netDueDzd, currency),
        statusTone: pt.isPaid ? 'positive' : 'warning',
      })),
    [pointages, currency]
  );

  const historique = useMemo(
    () =>
      buildAgricultureHistorique({
        language,
        currency,
        branchName,
        role,
        pointages,
        milkingRecords,
        weighbridgeTickets,
        cropCycles,
        parcels,
        dairyCows,
        workers,
      }),
    [language, currency, branchName, role, pointages, milkingRecords, weighbridgeTickets, cropCycles, parcels, dairyCows, workers]
  );

  const roleStr = String(role);
  const isGerant = roleStr === 'gerant' || roleStr === 'regisseur_domaine';
  const isChefExploitation = roleStr === 'chef_exploitation';
  const isChefCulture = roleStr === 'chef_culture';
  const isZootech = roleStr === 'zootechnicien';
  const isMagasinier = roleStr === 'magasinier';
  const isCommercialGros = roleStr === 'commercial_gros';
  const isComptableAgri = roleStr === 'comptable_agricole' || roleStr === 'comptable';
  const isHqAgroFinance = roleStr === 'hq_agro_finance';

  const agriHealth = useMemo(() => {
    const { check: appCheck, appStatusLabel, isOffline } = buildAppSyncCheck(
      networkMode,
      isSyncing,
      language
    );

    const darCycles = cropCycles.filter((c) => c.currentPhase === 'treatment_locked');
    const withholdingCows = dairyCows.filter((cw) => cw.isInWithholdingLockout);
    const damagedParcels = parcels.filter((p) => p.status === 'Damaged');
    const dueTickets = weighbridgeTickets.filter((w) => (w.remainingDueDzd || 0) > 0);

    const darState: HomeHealthState =
      darCycles.length > 0 ? 'unhealthy' : 'healthy';
    const herdState: HomeHealthState =
      withholdingCows.length > 0 ? 'unhealthy' : 'healthy';
    const parcelState: HomeHealthState =
      damagedParcels.length > 0 ? 'attention' : 'healthy';
    const ticketState: HomeHealthState =
      dueTickets.length >= 4
        ? 'unhealthy'
        : dueTickets.length > 0
        ? 'attention'
        : 'healthy';

    const checks: HomeHealthCheckItem[] = [
      appCheck,
      {
        id: 'dar',
        label: l3(language, 'Délais DAR cultures', 'DAR crop lockouts', 'فترات الأمان DAR'),
        state: darState,
        detail:
          darCycles.length > 0
            ? l3(language, `${darCycles.length} parcelle(s) sous blocage DAR`, `${darCycles.length} cycle(s) locked`, `${darCycles.length} مواسم محظورة`)
            : l3(language, 'Aucun blocage sanitaire', 'No crop lockouts', 'لا توجد فترات حظر'),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'herd',
        label: l3(language, 'Cheptel & délai lait', 'Dairy withholding', 'القطيع والحليب'),
        state: herdState,
        detail:
          withholdingCows.length > 0
            ? l3(language, `${withholdingCows.length} tête(s) écartée(s) traite`, `${withholdingCows.length} cow(s) locked`, `${withholdingCows.length} أبقار معزولة`)
            : l3(language, 'Collecte lait conforme', 'Milk collection clear', 'جمع الحليب مطابق'),
        onClick: canAccessRegistrations ? () => setScreenAction('registrations') : undefined,
      },
      {
        id: 'parcels',
        label: l3(language, 'État des parcelles', 'Parcel status', 'حالة القطع'),
        state: parcelState,
        detail:
          damagedParcels.length > 0
            ? l3(language, `${damagedParcels.length} parcelle(s) sinistrée(s)`, `${damagedParcels.length} damaged parcel(s)`, `${damagedParcels.length} قطع متضررة`)
            : l3(language, `${totalHectares.toFixed(1)} ha en bon état`, `${totalHectares.toFixed(1)} ha healthy`, `${totalHectares.toFixed(1)} هكتار سليمة`),
        onClick: canAccessMembers ? () => setScreenAction('members') : undefined,
      },
      {
        id: 'tickets',
        label: l3(language, 'Pont-bascule & créances', 'Weighbridge dues', 'الميزان والمستحقات'),
        state: ticketState,
        detail:
          dueTickets.length > 0
            ? l3(language, `${dueTickets.length} pesée(s) non soldée(s)`, `${dueTickets.length} unpaid ticket(s)`, `${dueTickets.length} تذاكر غير مسددة`)
            : l3(language, 'Ventes gros encaissées', 'All wholesale settled', 'كل المبيعات محصلة'),
        onClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
      },
    ];

    const isFreshEmpty =
      parcels.length === 0 && cropCycles.length === 0 && dairyCows.length === 0;
    const overallState = resolveHealthVerdict(checks, isFreshEmpty, isOffline);
    const headline = getHealthVerdictHeadline(overallState, language);

    let summary = l3(
      language,
      `Application synchronisée · ${totalHectares.toFixed(1)} ha suivis au domaine.`,
      `App is synced · ${totalHectares.toFixed(1)} ha tracked across the estate.`,
      `التطبيق متزامن · ${totalHectares.toFixed(1)} هكتار تحت المتابعة.`
    );
    let ctaLabel = l3(language, 'Voir le tableau', 'Open dashboard', 'عرض لوحة التحكم');
    let onCtaClick = () =>
      setScreenAction(
        canAccessDashboard ? 'dashboard' : isZootech && canAccessRegistrations ? 'registrations' : canAccessMembers ? 'members' : 'shop'
      );

    if (overallState === 'setup') {
      summary = l3(
        language,
        'Ajoutez vos premières parcelles pour activer le suivi agricole.',
        'Add your first parcels to activate farm health checks.',
        'أضف أول القطع الأرضية لبدء المتابعة.'
      );
      ctaLabel = l3(language, 'Ouvrir les parcelles', 'Open parcels', 'فتح القطع');
      onCtaClick = () => setScreenAction(canAccessMembers ? 'members' : 'scheduler');
    } else if (isOffline) {
      summary = l3(
        language,
        'Hors ligne — les modifications ne sont pas synchronisées.',
        "Offline — changes aren't syncing across devices.",
        'غير متصل — التغييرات لا تُزامن حالياً.'
      );
      ctaLabel = l3(language, 'Voir les parcelles', 'Open parcels', 'عرض القطع');
      onCtaClick = () => setScreenAction('members');
    } else if (darCycles.length > 0) {
      summary = l3(
        language,
        `${darCycles.length} cycle(s) cultural(aux) bloqués sous délai DAR.`,
        `${darCycles.length} crop cycle(s) currently locked under DAR.`,
        `${darCycles.length} مواسم مقفلة تحت فترة الأمان DAR.`
      );
      ctaLabel = l3(language, 'Voir les cultures', 'Review crops', 'مراجعة المحاصيل');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (withholdingCows.length > 0) {
      summary = l3(
        language,
        `${withholdingCows.length} tête(s) du cheptel sous délai d’attente laitier.`,
        `${withholdingCows.length} dairy cow(s) in milk withholding lockout.`,
        `${withholdingCows.length} أبقار تحت فترة الحجر الصحي للحليب.`
      );
      ctaLabel = l3(language, 'Voir le cheptel', 'Review herd', 'مراجعة القطيع');
      onCtaClick = () => setScreenAction('registrations');
    } else if (dueTickets.length >= 4) {
      summary = l3(
        language,
        `${dueTickets.length} tickets de pesée restent à encaisser.`,
        `${dueTickets.length} weighbridge ticket(s) awaiting payment.`,
        `${dueTickets.length} تذاكر وزن بانتظار التحصيل.`
      );
      ctaLabel = l3(language, 'Ouvrir bascule', 'Review tickets', 'مراجعة الميزان');
      onCtaClick = () => setScreenAction('finance');
    } else if (overallState === 'attention') {
      if (damagedParcels.length > 0) {
        summary = l3(
          language,
          `${damagedParcels.length} parcelle(s) signalée(s) comme endommagée(s).`,
          `${damagedParcels.length} parcel(s) reported as damaged.`,
          `${damagedParcels.length} قطع متضررة تحتاج معاينة.`
        );
        ctaLabel = l3(language, 'Voir parcelles', 'Open parcels', 'فتح القطع');
        onCtaClick = () => setScreenAction('members');
      } else {
        summary = l3(
          language,
          `${dueTickets.length} ticket(s) de vente en gros à solder.`,
          `${dueTickets.length} wholesale ticket(s) pending payment.`,
          `${dueTickets.length} تذاكر جملة بانتظار السداد.`
        );
        ctaLabel = l3(language, 'Ouvrir bascule', 'Open weighbridge', 'فتح الميزان');
        onCtaClick = () => setScreenAction('finance');
      }
    }

    const darItems: HomeHealthDropdownItem[] = darCycles.map((c) => ({
      id: c.id,
      primary: `${c.cropName} · ${c.variety}`,
      secondary: c.activeDarLockoutUntil ? `DAR ${c.activeDarLockoutUntil}` : '',
      trailing: l3(language, 'Bloqué', 'Locked', 'محظور'),
      state: 'unhealthy',
      onClick: () => setScreenAction('scheduler'),
    }));

    const dueTicketItems: HomeHealthDropdownItem[] = dueTickets.map((w) => ({
      id: w.id,
      primary: `${w.ticketNumber} · ${w.cropDesignation}`,
      secondary: w.buyerName,
      trailing: formatMoney(w.remainingDueDzd, currency),
      state: 'attention',
      onClick: () => setScreenAction('finance'),
    }));

    return {
      state: overallState,
      headline,
      summary,
      appStatusLabel,
      ctaLabel,
      onCtaClick,
      checks,
      darItems,
      dueTicketItems,
    };
  }, [
    networkMode,
    isSyncing,
    language,
    cropCycles,
    dairyCows,
    parcels,
    weighbridgeTickets,
    totalHectares,
    currency,
    canAccessScheduler,
    canAccessRegistrations,
    canAccessMembers,
    canAccessFinance,
    canAccessDashboard,
    isZootech,
  ]);

  const quickActions: HomeQuickAction[] = [
    ...(canAccessMembers
      ? [
          {
            id: 'agri-parcels',
            label: l3(language, 'Parcelles & Forage', 'Parcels & Land', 'القطع والسقي'),
            icon: <Sprout size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'members' as const,
            onClick: () => setScreenAction('members'),
          },
        ]
      : []),
    ...(canAccessScheduler
      ? [
          {
            id: 'agri-cycles',
            label: l3(language, 'Cultures & Phytosanitaire', 'Crop Cycles', 'المواسم والمعالجة'),
            icon: <Calendar size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'scheduler' as const,
            onClick: () => setScreenAction('scheduler'),
          },
        ]
      : []),
    ...(canAccessRegistrations
      ? [
          {
            id: 'agri-livestock',
            label: l3(language, 'Cheptel & Traite ONIL', 'Livestock & Dairy', 'القطيع والحلب'),
            icon: <Layers size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'registrations' as const,
            onClick: () => setScreenAction('registrations'),
          },
        ]
      : []),
    ...(canAccessShop && !canAccessMembers
      ? [
          {
            id: 'agri-harvest-qa',
            label: l3(language, 'Récoltes & Chambres Froides', 'Harvest & Cold Store', 'المحاصيل والتبريد'),
            icon: <Layers size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'shop' as const,
            onClick: () => setScreenAction('shop'),
          },
        ]
      : []),
    ...(canAccessClients && !canAccessFinance
      ? [
          {
            id: 'agri-clients-qa',
            label: l3(language, 'Clients & Mandataires', 'Wholesale & ONIL', 'العملاء والتسويق'),
            icon: <Wallet size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'clients' as const,
            onClick: () => setScreenAction('clients'),
          },
        ]
      : []),
    ...(canAccessFinance
      ? [
          {
            id: 'agri-weighbridge',
            label: l3(language, 'Pont-Bascule & Gros', 'Weighbridge & Sales', 'الميزان والتسويق'),
            icon: <Wallet size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'finance' as const,
            onClick: () => setScreenAction('finance'),
          },
        ]
      : []),
  ];

  const primaryCards: HomePreviewCardConfig[] = useMemo(() => {
    const cards: HomePreviewCardConfig[] = [];
    if (canAccessMembers) {
      cards.push({
        id: 'agri-parcels',
        tone: 'terracotta',
        title: l3(language, 'Parcelles & Eau ANRH', 'Parcels & Irrigation', 'القطع الفلاحية والسقي'),
        icon: <Sprout size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: parcels.length,
        countLabel: `${totalHectares.toFixed(1)} ha`,
        statusHint: { value: totalHectares.toFixed(1), label: l3(language, 'ha', 'ha', 'هكتار') },
        items: parcelRows,
        targetScreen: 'members',
        emptyTitle: l3(language, 'Aucune parcelle enregistrée.', 'No parcels added.', 'لا توجد قطع أرضية.'),
        emptyCtaLabel: l3(language, 'Voir parcelles', 'Open parcels', 'فتح القطع'),
      });
    }
    if (canAccessScheduler) {
      cards.push({
        id: 'agri-cycles',
        tone: 'lavender',
        title: l3(language, 'Cultures & Traitements DAR', 'Crops & Treatments', 'المواسم والمعالجة'),
        icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: cropCycles.length,
        statusHint: { value: String(cropCycles.length), label: l3(language, 'cycles', 'cycles', 'مواسم') },
        items: cycleRows,
        targetScreen: 'scheduler',
        emptyTitle: l3(language, 'Aucun cycle cultural.', 'No crop cycles yet.', 'لا توجد مواسم مزروعة.'),
        emptyCtaLabel: l3(language, 'Voir cultures', 'Open cycles', 'فتح المحاصيل'),
      });
    }
    if (canAccessShop) {
      cards.push({
        id: 'agri-harvest',
        tone: 'brown',
        title: isMagasinier
          ? l3(language, 'Intrants, Stocks & Récoltes', 'Inputs, Storage & Harvest', 'المدخلات والتبريد')
          : l3(language, 'Récoltes & Pointage Saisonnier', 'Harvest & Piecework', 'الجني وعمال الموسم'),
        icon: <Layers size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: pointages.length,
        statusHint: { value: String(pointages.length), label: l3(language, 'pointages', 'logs', 'سجلات') },
        items: pointageRows,
        targetScreen: 'shop',
        emptyTitle: l3(language, 'Aucun pointage de récolte.', 'No harvest logs yet.', 'لا توجد سجلات جني.'),
        emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Ouvrir pointage', 'Open harvest', 'فتح الجني') : undefined,
      });
    }
    if (canAccessRegistrations) {
      cards.push({
        id: 'agri-livestock',
        tone: 'sage',
        title: l3(language, 'Cheptel Bovin & Collecte Lait', 'Dairy Herd & ONIL', 'تربية الأبقار والحليب'),
        icon: <Layers size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: dairyCows.length,
        statusHint: { value: String(dairyCows.length), label: l3(language, 'têtes', 'head', 'رؤوس') },
        items: cowRows,
        targetScreen: 'registrations',
        emptyTitle: l3(language, 'Aucune tête enregistrée.', 'No livestock records.', 'لا يوجد قطيع مسجل.'),
        emptyCtaLabel: l3(language, 'Voir cheptel', 'Open livestock', 'فتح القطيع'),
      });
    }
    if (canAccessClients && !isChefCulture) {
      cards.push({
        id: 'agri-clients',
        tone: 'terracotta',
        title: l3(language, 'Clients Gros & Mandataires', 'Wholesale & ONIL Clients', 'عملاء الجملة والتسويق'),
        icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: weighbridgeTickets.length,
        statusHint: { value: String(weighbridgeTickets.length), label: l3(language, 'pesées', 'tickets', 'تذاكر') },
        items: weighRows,
        targetScreen: 'clients',
        emptyTitle: l3(language, 'Aucune expédition enregistrée.', 'No wholesale dispatches.', 'لا توجد شحنات.'),
        emptyCtaLabel: l3(language, 'Voir clients', 'Open wholesale', 'فتح العملاء'),
      });
    }
    if (canAccessFinance) {
      cards.push({
        id: 'agri-weighbridge',
        tone: 'terracotta',
        title: l3(language, 'Pont-Bascule & Mandataires', 'Weighbridge & Market', 'جسر الوزن والأسواق'),
        icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: weighbridgeTickets.length,
        statusHint: { value: String(weighbridgeTickets.filter((w) => w.remainingDueDzd <= 0).length), label: l3(language, 'soldées', 'paid', 'مدفوعة') },
        items: weighRows,
        targetScreen: 'finance',
        emptyTitle: l3(language, 'Aucun ticket de pesée.', 'No weighbridge tickets.', 'لا توجد تذاكر وزن.'),
        emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Ouvrir bascule', 'Open weighbridge', 'فتح الميزان') : undefined,
      });
    }
    return cards;
  }, [
    canAccessMembers,
    canAccessScheduler,
    canAccessShop,
    canAccessRegistrations,
    canAccessClients,
    canAccessFinance,
    isChefCulture,
    isMagasinier,
    isReadOnlyAuditor,
    language,
    parcels.length,
    totalHectares,
    parcelRows,
    cropCycles.length,
    cycleRows,
    pointages.length,
    pointageRows,
    dairyCows.length,
    cowRows,
    weighbridgeTickets,
    weighRows,
  ]);

  const roleTargetScreen = isZootech && canAccessRegistrations
    ? ('registrations' as const)
    : (isChefCulture || isChefExploitation) && canAccessMembers
    ? ('members' as const)
    : isCommercialGros && canAccessClients
    ? ('clients' as const)
    : isMagasinier && canAccessShop
    ? ('shop' as const)
    : canAccessDashboard
    ? ('dashboard' as const)
    : canAccessFinance
    ? ('finance' as const)
    : canAccessShop
    ? ('shop' as const)
    : ('clients' as const);

  const agriPriorityTarget = isZootech && canAccessRegistrations
    ? ('registrations' as const)
    : canAccessFinance
    ? ('finance' as const)
    : canAccessClients
    ? ('clients' as const)
    : canAccessShop
    ? ('shop' as const)
    : ('members' as const);

  const priorityCardNode = (
    <HomePreviewCard
      config={{
        id: 'agri-side-highlight',
        tone: 'brown',
        title: isZootech
          ? l3(language, 'Collecte Lait ONIL', 'ONIL Milk Deliveries', 'تسليم الحليب')
          : l3(language, 'Expéditions Gros & Bascule', 'Wholesale Weighbridge', 'مبيعات الجملة والميزان'),
        icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: isZootech ? milkingRecords.length : weighbridgeTickets.length,
        statusHint: isZootech
          ? { value: String(milkingRecords.length), label: l3(language, 'traites', 'logs', 'حلبات') }
          : { value: String(weighbridgeTickets.length), label: l3(language, 'tickets', 'tickets', 'تذاكر') },
        items: isZootech
          ? milkingRecords.slice(0, 4).map((m) => ({
              id: m.id,
              primary: `${m.sessionDate} · ${m.destinationDairy}`,
              secondary: `${m.conformingLiters} L`,
              trailing: formatMoney(m.onilTotalSubsidyDzd, currency),
              statusTone: m.rejectedWithholdingLiters > 0 ? 'warning' : 'positive',
            }))
          : weighRows,
        targetScreen: agriPriorityTarget,
        emptyTitle: l3(language, 'Aucune opération récente.', 'No recent activity.', 'لا توجد عمليات حديثة.'),
        emptyCtaLabel: l3(language, 'Ouvrir module', 'Open workspace', 'فتح القسم'),
      }}
    />
  );

  const agriDashTarget = canAccessDashboard ? 'dashboard' : roleTargetScreen;

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget={agriDashTarget}
      dashboardLabel={
        !isGerant && !isHqAgroFinance && !isComptableAgri
          ? l3(language, 'Ouvrir Poste Métier', 'Open Role Space', 'فتح مساحة الدور')
          : undefined
      }
      dashboardIcon={
        agriDashTarget === 'dashboard' ? (
          <BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Sprout size={18} strokeWidth={1.75} aria-hidden="true" />
        )
      }
      setupOverrides={{ agriParcels: parcels }}
      onSetupStepAction={(stepId) => {
        if (stepId === 'agr_parcels' && canAccessMembers) {
          setScreenAction('members');
          return true;
        }
        return false;
      }}
      testId={`home-agriculture-${role}`}
    >
      {/* Standardized 42/58 Hero Left / Priority Right */}
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.agriculture_farming}
        heroChildren={
          <HomeHealthCard
            state={agriHealth.state}
            headline={agriHealth.headline}
            summary={agriHealth.summary}
            appStatusLabel={agriHealth.appStatusLabel}
            ctaLabel={agriHealth.ctaLabel}
            onCtaClick={agriHealth.onCtaClick}
            checks={agriHealth.checks}
            stats={[
              {
                id: 'dar-locks',
                value: darLockoutsCount,
                label: l3(language, 'DAR actifs', 'DAR locks', 'حظر DAR'),
                dropdownTitle: l3(language, 'Cultures sous délai DAR', 'Locked crop cycles', 'مواسم محظورة'),
                dropdownItems: agriHealth.darItems,
                dropdownEmptyLabel: l3(language, 'Aucun blocage DAR actif.', 'No crop lockouts.', 'لا توجد فترات حظر.'),
                dropdownFooterLabel: canAccessScheduler ? l3(language, 'Ouvrir les cultures', 'Open cycles', 'فتح المحاصيل') : undefined,
                onDropdownFooterClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
              },
              {
                id: 'herd-cycles',
                value: isZootech ? dairyCows.length : cropCycles.length,
                label: isZootech ? l3(language, 'Cheptel', 'Herd', 'القطيع') : l3(language, 'Cultures', 'Cycles', 'المواسم'),
                onClick: isZootech && canAccessRegistrations
                  ? () => setScreenAction('registrations')
                  : canAccessScheduler
                  ? () => setScreenAction('scheduler')
                  : undefined,
              },
              {
                id: 'due-tickets',
                value: agriHealth.dueTicketItems.length,
                label: l3(language, 'À encaisser', 'Due tickets', 'مستحقات'),
                dropdownTitle: l3(language, 'Tickets non soldés', 'Unpaid weighbridge tickets', 'تذاكر غير مسددة'),
                dropdownItems: agriHealth.dueTicketItems,
                dropdownEmptyLabel: l3(language, 'Toutes les ventes soldées.', 'All tickets settled.', 'كل المبيعات محصلة.'),
                dropdownFooterLabel: canAccessFinance ? l3(language, 'Ouvrir bascule', 'Open weighbridge', 'فتح الميزان') : undefined,
                onDropdownFooterClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
              },
            ]}
          />
        }
        priorityTitle={
          isZootech
            ? l3(language, 'Collecte Lait ONIL', 'ONIL Milk Deliveries', 'تسليم الحليب')
            : l3(language, 'Expéditions Gros & Bascule', 'Wholesale Weighbridge', 'مبيعات الجملة والميزان')
        }
        priorityChildren={priorityCardNode}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces du Domaine', 'Estate Workspaces', 'أقسام المزرعة')}
        displacedPriorityCard={priorityCardNode}
      >
        {primaryCards.map((card) => (
          <HomePreviewCard key={card.id} config={card} />
        ))}
      </HomeOperationalRow>
    </HomeShell>
  );
};
