import React, { useMemo } from 'react';
import {
  Clock,
  Calendar,
  Users,
  Stethoscope,
  FileText,
  CreditCard,
  Wrench,
  Car,
  Boxes,
  Wallet,
  Building2,
  Key,
  FileCheck,
  Factory,
  Layers,
  ShieldCheck,
  AlertTriangle,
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
  HomeKioskCard,
  HomeAnchorCard,
  HomeHealthCard,
  HomeHealthCheckItem,
  HomeHealthDropdownItem,
  HomeHealthState,
  HomePreviewRow,
  HomeQuickAction,
  HomeRowStatusHint,
  CATEGORY_HOME_RATIO,
  buildAppSyncCheck,
  getHealthVerdictHeadline,
  resolveHealthVerdict,
  formatNextSlotHint,
  formatRelativeTime,
  isSameLocalDay,
  l3,
} from '../../common/home';
import { useMedicalData } from '../medical/medicalData';
import { useGarageData } from '../garage/garageData';
import { useRealEstateData } from '../realestate/realEstateData';
import { useManufacturingData } from '../manufacturing/manufacturingData';
import type { HomeViewProps } from './CoreServiceHomeViews';
import {
  buildGarageHistorique,
  buildManufacturingHistorique,
  buildMedicalHistorique,
  buildRealEstateHistorique,
} from './homeActivityAdapters';

// ============================================================================
// 9. MEDICAL & CLINIC (medical_clinic) — 4-Row Bento Home (38 / 62)
// ============================================================================
export const MedicalHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessDashboard = useCanAccessScreen('dashboard');
  const canAccessAgenda = useCanAccessScreen('agenda');
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessMembers = useCanAccessScreen('members');
  const canAccessShop = useCanAccessScreen('shop');
  const canAccessFinance = useCanAccessScreen('finance');
  const { role, currency, branchName, networkMode, isSyncing } = useAtriumSelector(
    (s) => ({
      role: s.activeMedicalRole || 'medecin_chef',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'Clinique',
      networkMode: s.networkMode,
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const {
    patients,
    consultations,
    appointments,
    prescriptions,
    chifaClaims,
    consumables,
    isEmergencyAlarmActive,
  } = useMedicalData();

  const waitingCount = useMemo(
    () =>
      consultations.filter(
        (c) =>
          c.status === 'InWaitingQueue' ||
          c.status === 'TriageNurse' ||
          c.status === 'InConsultation'
      ).length,
    [consultations]
  );

  const lowConsumablesCount = useMemo(
    () => consumables.filter((c) => c.currentStock <= c.minStockAlert).length,
    [consumables]
  );

  const medicalHealth = useMemo(() => {
    const now = new Date();
    const { check: appCheck, appStatusLabel, isOffline } = buildAppSyncCheck(
      networkMode,
      isSyncing,
      language
    );

    const urgentConsults = consultations.filter(
      (c) =>
        c.urgencyLevel === 'Urgence' &&
        c.status !== 'Completed' &&
        c.status !== 'Cancelled'
    );
    const outOfStockSupplies = consumables.filter((c) => c.currentStock <= 0);
    const lowSupplies = consumables.filter((c) => c.currentStock <= c.minStockAlert);
    const rejectedChifa = chifaClaims.filter((cl) => cl.status === 'Rejected');
    const pendingChifa = chifaClaims.filter(
      (cl) => cl.status === 'Draft' || cl.status === 'Transmitted'
    );
    const todayAppts = appointments.filter(
      (a) => isSameLocalDay(a.date, now) && a.status !== 'Cancelled'
    );

    const emergencyState: HomeHealthState = isEmergencyAlarmActive ? 'unhealthy' : 'healthy';
    const queueState: HomeHealthState =
      urgentConsults.length > 0 ? 'unhealthy' : waitingCount >= 6 ? 'attention' : 'healthy';
    const supplyState: HomeHealthState =
      outOfStockSupplies.length > 0 ? 'unhealthy' : lowSupplies.length > 0 ? 'attention' : 'healthy';
    const chifaState: HomeHealthState =
      rejectedChifa.length > 0 ? 'unhealthy' : pendingChifa.length >= 5 ? 'attention' : 'healthy';

    const checks: HomeHealthCheckItem[] = [
      appCheck,
      {
        id: 'emergency',
        label: l3(language, 'Urgences & triage', 'Emergency triage', 'الطوارئ والفرز'),
        state: emergencyState,
        detail: isEmergencyAlarmActive
          ? l3(language, 'Alarme urgence active', 'Emergency alarm active', 'تنبيه طوارئ نشط')
          : l3(language, 'Aucune urgence critique', 'No active emergency', 'لا توجد طوارئ'),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'queue',
        label: l3(language, 'Salle d’attente', 'Waiting queue', 'قاعة الانتظار'),
        state: queueState,
        detail:
          urgentConsults.length > 0
            ? l3(
                language,
                `${urgentConsults.length} cas urgent(s) · ${waitingCount} en file`,
                `${urgentConsults.length} urgent · ${waitingCount} waiting`,
                `${urgentConsults.length} مستعجل · ${waitingCount} في الانتظار`
              )
            : waitingCount > 0
            ? l3(language, `${waitingCount} patient(s) en cours`, `${waitingCount} active patient(s)`, `${waitingCount} مريض قيد المتابعة`)
            : l3(language, 'File d’attente fluide', 'Queue is clear', 'الانتظار منظم'),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'supplies',
        label: l3(language, 'Consommables médicaux', 'Medical supplies', 'المستلزمات الطبية'),
        state: supplyState,
        detail:
          lowSupplies.length > 0
            ? l3(
                language,
                `${outOfStockSupplies.length} rupture(s) · ${lowSupplies.length} alerte(s)`,
                `${outOfStockSupplies.length} out · ${lowSupplies.length} low`,
                `${outOfStockSupplies.length} نفاد · ${lowSupplies.length} منخفض`
              )
            : l3(language, 'Stocks médicaux suffisants', 'Supplies well stocked', 'المخزون كافٍ'),
        onClick: canAccessShop ? () => setScreenAction('shop') : undefined,
      },
      {
        id: 'chifa',
        label: l3(language, 'Bordereaux Chifa', 'Chifa claims', 'تعويضات الشفاء'),
        state: chifaState,
        detail:
          rejectedChifa.length > 0
            ? l3(language, `${rejectedChifa.length} bordereau(x) rejeté(s)`, `${rejectedChifa.length} rejected claim(s)`, `${rejectedChifa.length} ملف مرفوض`)
            : pendingChifa.length > 0
            ? l3(language, `${pendingChifa.length} en attente de retour`, `${pendingChifa.length} pending settlement`, `${pendingChifa.length} قيد المعالجة`)
            : l3(language, 'Télétransmission à jour', 'Claims up to date', 'الفواتير منتظمة'),
        onClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
      },
    ];

    const isFreshEmpty =
      patients.length === 0 && consultations.length === 0 && appointments.length === 0;
    const overallState = resolveHealthVerdict(checks, isFreshEmpty, isOffline);
    const headline = getHealthVerdictHeadline(overallState, language);

    let summary = l3(
      language,
      'Application synchronisée et activité clinique au vert.',
      'App is synced and all clinic checks are clear.',
      'التطبيق متزامن وجميع مؤشرات العيادة سليمة.'
    );
    let ctaLabel = l3(language, 'Voir le tableau', 'Open dashboard', 'عرض لوحة التحكم');
    let onCtaClick = () => setScreenAction(canAccessDashboard ? 'dashboard' : 'scheduler');

    if (overallState === 'setup') {
      summary = l3(
        language,
        'Ajoutez vos premiers patients pour activer le suivi clinique.',
        'Add your first patients to activate live clinic checks.',
        'أضف أول المرضى لتفعيل متابعة العيادة.'
      );
      ctaLabel = l3(language, 'Ouvrir les patients', 'Open patients', 'عرض المرضى');
      onCtaClick = () => setScreenAction(canAccessMembers ? 'members' : 'scheduler');
    } else if (isOffline) {
      summary = l3(
        language,
        'Hors ligne — les modifications ne sont pas synchronisées.',
        "Offline — changes aren't syncing across devices.",
        'غير متصل — التغييرات لا تُزامن حالياً.'
      );
      ctaLabel = l3(language, 'Ouvrir l’accueil', 'Review queue', 'مراجعة الانتظار');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (isEmergencyAlarmActive) {
      summary = l3(
        language,
        `Alarme urgence active — ${waitingCount} patient(s) en file.`,
        `Emergency alarm active — ${waitingCount} patient(s) waiting.`,
        `تنبيه طوارئ نشط — ${waitingCount} مرضى في الانتظار.`
      );
      ctaLabel = l3(language, 'Ouvrir le triage', 'Open triage', 'فتح الفرز');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (urgentConsults.length > 0) {
      summary = l3(
        language,
        `${urgentConsults.length} consultation(s) urgente(s) à prendre en charge.`,
        `${urgentConsults.length} urgent consultation(s) need attention.`,
        `${urgentConsults.length} حالات مستعجلة تحتاج تدخلاً.`
      );
      ctaLabel = l3(language, 'Gérer la file', 'Review queue', 'مراجعة الانتظار');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (rejectedChifa.length > 0) {
      summary = l3(
        language,
        `${rejectedChifa.length} bordereau(x) Chifa rejeté(s) à corriger.`,
        `${rejectedChifa.length} rejected Chifa claim(s) need review.`,
        `${rejectedChifa.length} فواتير شفاء مرفوضة للمراجعة.`
      );
      ctaLabel = l3(language, 'Ouvrir caisse', 'Review claims', 'مراجعة الفواتير');
      onCtaClick = () => setScreenAction('finance');
    } else if (outOfStockSupplies.length > 0) {
      summary = l3(
        language,
        `${outOfStockSupplies.length} consommable(s) médical(aux) en rupture.`,
        `${outOfStockSupplies.length} medical supply item(s) out of stock.`,
        `${outOfStockSupplies.length} مستلزمات طبية نافذة.`
      );
      ctaLabel = l3(language, 'Réapprovisionner', 'Restock items', 'تحديث المخزون');
      onCtaClick = () => setScreenAction('shop');
    } else if (overallState === 'attention') {
      if (lowSupplies.length > 0) {
        summary = l3(
          language,
          `${lowSupplies.length} consommable(s) bientôt sous le seuil.`,
          `${lowSupplies.length} medical supply item(s) running low.`,
          `${lowSupplies.length} مستلزمات مخزونها منخفض.`
        );
        ctaLabel = l3(language, 'Voir le stock', 'Open supplies', 'فتح المخزون');
        onCtaClick = () => setScreenAction('shop');
      } else if (waitingCount >= 6) {
        summary = l3(
          language,
          `${waitingCount} patients actuellement en salle d’attente.`,
          `${waitingCount} patients currently waiting in queue.`,
          `${waitingCount} مرضى في قاعة الانتظار.`
        );
        ctaLabel = l3(language, 'Ouvrir la file', 'Open queue', 'فتح الانتظار');
        onCtaClick = () => setScreenAction('scheduler');
      } else {
        summary = l3(
          language,
          `${pendingChifa.length} bordereau(x) Chifa en attente de règlement.`,
          `${pendingChifa.length} Chifa claim(s) pending reimbursement.`,
          `${pendingChifa.length} ملفات شفاء قيد الانتظار.`
        );
        ctaLabel = l3(language, 'Ouvrir caisse', 'Open billing', 'فتح الفوترة');
        onCtaClick = () => setScreenAction('finance');
      }
    }

    const lowSupplyItems: HomeHealthDropdownItem[] = lowSupplies.map((item) => ({
      id: item.id,
      primary: item.name,
      secondary: `${item.currentStock} / ${item.minStockAlert} min`,
      trailing:
        item.currentStock <= 0
          ? l3(language, 'Rupture', 'Out', 'نفاد')
          : l3(language, 'Bas', 'Low', 'منخفض'),
      state: item.currentStock <= 0 ? 'unhealthy' : 'attention',
      onClick: () => setScreenAction('shop'),
    }));

    const queueDropdownItems: HomeHealthDropdownItem[] = consultations
      .filter(
        (c) =>
          c.status === 'InWaitingQueue' ||
          c.status === 'TriageNurse' ||
          c.status === 'InConsultation'
      )
      .slice(0, 6)
      .map((c) => ({
        id: c.id,
        primary: `${c.ticketNumber || '#'} · ${c.patientName}`,
        secondary: c.doctorName || c.chiefComplaint,
        trailing: c.urgencyLevel === 'Urgence' ? l3(language, 'Urgence', 'Urgent', 'مستعجل') : c.ngapCode || '',
        state: c.urgencyLevel === 'Urgence' ? 'unhealthy' : 'attention',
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
      todayApptCount: todayAppts.length,
      queueDropdownItems,
      lowSupplyItems,
    };
  }, [
    networkMode,
    isSyncing,
    language,
    consultations,
    consumables,
    chifaClaims,
    appointments,
    patients.length,
    isEmergencyAlarmActive,
    waitingCount,
    canAccessDashboard,
    canAccessMembers,
    canAccessScheduler,
    canAccessShop,
    canAccessFinance,
  ]);

  const medicalHints = useMemo(() => {
    const now = new Date();
    const agendaHint: HomeRowStatusHint = formatNextSlotHint(
      appointments
        .filter((a) => a.status !== 'Cancelled' && a.status !== 'Completed')
        .map((a) => ({ date: a.date, startTime: a.startTime })),
      now,
      language,
      l3(language, 'rdv', 'visits', 'موعد')
    );

    const latestConsult = [...consultations].sort(
      (a, b) => new Date(b.createdAt || b.consultationDate).getTime() - new Date(a.createdAt || a.consultationDate).getTime()
    )[0];
    const queueHint: HomeRowStatusHint = latestConsult
      ? formatRelativeTime(latestConsult.createdAt || latestConsult.consultationDate, now, language)
      : { value: '0', label: l3(language, 'passage', 'visits', 'زيارة') };

    const patientsToday = patients.filter((p) => isSameLocalDay(p.createdAt, now)).length;
    const patientsHint: HomeRowStatusHint =
      patientsToday > 0
        ? { value: `+${patientsToday}`, label: l3(language, 'auj.', 'today', 'اليوم') }
        : { value: String(patients.length), label: l3(language, 'dossiers', 'records', 'ملفات') };

    const rxToday = prescriptions.filter((rx) => isSameLocalDay(rx.prescriptionDate, now)).length;
    const rxHint: HomeRowStatusHint =
      rxToday > 0
        ? { value: String(rxToday), label: l3(language, 'auj.', 'today', 'اليوم') }
        : { value: String(prescriptions.length), label: l3(language, 'ordonn.', 'rx logs', 'وصفات') };

    const chifaPending = chifaClaims.filter(
      (cl) => cl.status === 'Draft' || cl.status === 'Transmitted'
    ).length;
    const chifaHint: HomeRowStatusHint =
      chifaPending > 0
        ? { value: String(chifaPending), label: l3(language, 'en cours', 'pending', 'قيد الانتظار') }
        : { value: String(chifaClaims.length), label: l3(language, 'bord.', 'claims', 'فواتير') };

    return { agendaHint, queueHint, patientsHint, rxHint, chifaHint };
  }, [appointments, consultations, patients, prescriptions, chifaClaims, language]);

  const queueRows: HomePreviewRow[] = useMemo(
    () =>
      consultations.slice(0, 4).map((c) => ({
        id: c.id,
        primary: `${c.ticketNumber || '#'} · ${c.patientName}`,
        secondary: [c.chiefComplaint, c.doctorName].filter(Boolean).join(' · '),
        trailing: c.ngapCode || formatMoney(c.consultationFeeDzd, currency),
        statusTone:
          c.urgencyLevel === 'Urgence'
            ? 'danger'
            : c.status === 'InConsultation'
            ? 'positive'
            : 'warning',
      })),
    [consultations, currency]
  );

  const agendaRows: HomePreviewRow[] = useMemo(
    () =>
      appointments.slice(0, 4).map((a) => ({
        id: a.id,
        primary: `${a.startTime} · ${a.patientName}`,
        secondary: [a.doctorName, a.reason].filter(Boolean).join(' · '),
        trailing: a.status,
        statusTone: a.status === 'InRoom' || a.status === 'Arrived' ? 'positive' : 'neutral',
      })),
    [appointments]
  );

  const patientRows: HomePreviewRow[] = useMemo(
    () =>
      patients.slice(0, 4).map((p) => ({
        id: p.id,
        primary: p.fullName,
        secondary: [p.phone, p.bloodGroup, p.chifaCardNumber ? 'Chifa' : '']
          .filter(Boolean)
          .join(' · '),
        trailing: p.hasChifa100PercentAld ? '100% ALD' : p.dateOfBirth?.slice(0, 4) || '',
        statusTone: p.hasChifa100PercentAld ? 'warning' : 'neutral',
      })),
    [patients]
  );

  const rxRows: HomePreviewRow[] = useMemo(
    () =>
      prescriptions.slice(0, 3).map((rx) => ({
        id: rx.id,
        primary: rx.patientName,
        secondary: [rx.doctorName || rx.prescribingDoctorName, rx.prescriptionDate]
          .filter(Boolean)
          .join(' · '),
        trailing: `${rx.items?.length || 0} méd.`,
        statusTone: rx.isSigned ? 'positive' : 'warning',
      })),
    [prescriptions]
  );

  const chifaRows: HomePreviewRow[] = useMemo(
    () =>
      chifaClaims.slice(0, 3).map((cl) => ({
        id: cl.id,
        primary: `${cl.patientName} · ${cl.ngapCode}`,
        secondary: cl.bordereauNumber || cl.chifaNumber,
        trailing: formatMoney(cl.totalAmountDzd, currency),
        statusTone:
          cl.status === 'Reimbursed'
            ? 'positive'
            : cl.status === 'Rejected'
            ? 'danger'
            : 'warning',
      })),
    [chifaClaims, currency]
  );

  const historique = useMemo(
    () =>
      buildMedicalHistorique({
        language,
        currency,
        branchName,
        consultations,
        appointments,
        prescriptions,
        chifaClaims,
        isEmergencyAlarmActive,
        consumables,
        patients,
      }),
    [language, currency, branchName, consultations, appointments, prescriptions, chifaClaims, isEmergencyAlarmActive, consumables, patients]
  );

  const quickActions: HomeQuickAction[] = [
    {
      id: 'med-queue',
      label: l3(language, 'Salle d’Attente & Triage', 'Waiting Queue', 'قاعة الانتظار'),
      icon: <Clock size={16} strokeWidth={1.75} aria-hidden="true" />,
      targetScreen: 'scheduler',
      onClick: () => setScreenAction('scheduler'),
    },
    {
      id: 'med-agenda',
      label: l3(language, 'Agenda Médecins', 'Clinic Agenda', 'مواعيد الأطباء'),
      icon: <Calendar size={16} strokeWidth={1.75} aria-hidden="true" />,
      targetScreen: 'agenda',
      onClick: () => setScreenAction('agenda'),
    },
    {
      id: 'med-rx',
      label: l3(language, 'Ordonnance & Labo', 'Prescriptions & Lab', 'الوصفات والتحاليل'),
      icon: <Stethoscope size={16} strokeWidth={1.75} aria-hidden="true" />,
      targetScreen: 'shop',
      onClick: () => setScreenAction('shop'),
    },
  ];

  const priorityCardNode = (
    <HomePreviewCard
      config={{
        id: 'med-agenda',
        tone: 'brown',
        title: l3(language, 'Agenda & Rendez-vous', 'Doctor Agenda', 'مواعيد العيادة'),
        icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: appointments.length,
        statusHint: medicalHints.agendaHint,
        items: agendaRows,
        targetScreen: 'agenda',
        emptyTitle: l3(language, 'Aucun rendez-vous prévu.', 'No appointments scheduled.', 'لا توجد مواعيد.'),
        emptyCtaLabel: l3(language, 'Ouvrir agenda', 'Open agenda', 'فتح المواعيد'),
      }}
    />
  );

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget="dashboard"
      dashboardIcon={<BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />}
      setupOverrides={{ medicalConsultations: consultations }}
      testId="home-medical"
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.medical_clinic}
        heroChildren={
          <HomeHealthCard
            state={medicalHealth.state}
            headline={medicalHealth.headline}
            summary={medicalHealth.summary}
            appStatusLabel={medicalHealth.appStatusLabel}
            ctaLabel={medicalHealth.ctaLabel}
            onCtaClick={medicalHealth.onCtaClick}
            checks={medicalHealth.checks}
            stats={[
              {
                id: 'waiting',
                value: waitingCount,
                label: l3(language, 'En attente', 'Waiting', 'في الانتظار'),
                dropdownTitle: l3(language, 'Patients en file', 'Active queue', 'قائمة الانتظار'),
                dropdownItems: medicalHealth.queueDropdownItems,
                dropdownEmptyLabel: l3(language, 'File d’attente vide.', 'Queue is clear.', 'لا يوجد مرضى في الانتظار.'),
                dropdownFooterLabel: canAccessScheduler ? l3(language, 'Ouvrir la file', 'Open queue', 'فتح الانتظار') : undefined,
                onDropdownFooterClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
              },
              {
                id: 'today-rdv',
                value: medicalHealth.todayApptCount,
                label: l3(language, 'RDV jour', 'Today', 'اليوم'),
                onClick: canAccessAgenda ? () => setScreenAction('agenda') : undefined,
              },
              {
                id: 'low-supply',
                value: lowConsumablesCount,
                label: l3(language, 'Stocks bas', 'Low supply', 'نقص مخزون'),
                dropdownTitle: l3(language, 'Alertes consommables', 'Low supplies', 'تنبيهات المستلزمات'),
                dropdownItems: medicalHealth.lowSupplyItems,
                dropdownEmptyLabel: l3(language, 'Tous les stocks sont bons.', 'All supplies stocked.', 'كل المستلزمات متوفرة.'),
                dropdownFooterLabel: canAccessShop ? l3(language, 'Ouvrir le stock', 'Open supplies', 'فتح المخزون') : undefined,
                onDropdownFooterClick: canAccessShop ? () => setScreenAction('shop') : undefined,
              },
            ]}
          />
        }
        priorityTitle={l3(language, 'Agenda & Rendez-vous du Jour', 'Doctor Priority Agenda', 'أولويات مواعيد الأطباء')}
        priorityChildren={priorityCardNode}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces Cliniques', 'Clinical Spaces', 'أقسام العيادة')}
        displacedPriorityCard={priorityCardNode}
      >
        {canAccessScheduler && (
          <HomePreviewCard
            config={{
              id: 'med-queue',
              tone: 'terracotta',
              title: l3(language, 'Salle d’Attente & Consultations', 'Queue & Consultations', 'الانتظار والفحوصات'),
              icon: <Clock size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: consultations.length,
              countLabel: `${waitingCount} ${l3(language, 'en attente', 'waiting', 'في الانتظار')}`,
              statusHint: medicalHints.queueHint,
              items: queueRows,
              targetScreen: 'scheduler',
              emptyTitle: l3(language, 'File d’attente vide.', 'Waiting room is empty.', 'قاعة الانتظار فارغة.'),
              emptyCtaLabel: l3(language, 'Ouvrir accueil', 'Open queue', 'فتح الانتظار'),
            }}
          />
        )}

        {canAccessMembers && (
          <HomePreviewCard
            config={{
              id: 'med-patients',
              tone: 'lavender',
              title: l3(language, 'Dossiers Patients (DMP)', 'Patient Records', 'ملفات المرضى'),
              icon: <Users size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: patients.length,
              statusHint: medicalHints.patientsHint,
              items: patientRows,
              targetScreen: 'members',
              emptyTitle: l3(language, 'Aucun patient enregistré.', 'No patients registered.', 'لا يوجد مرضى.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Créer dossier', 'Add patient', 'إضافة مريض') : undefined,
            }}
          />
        )}

        {canAccessShop && (
          <HomePreviewCard
            config={{
              id: 'med-prescriptions',
              tone: 'brown',
              title: l3(language, 'Ordonnances & Labo', 'Prescriptions & Lab', 'الوصفات والتحاليل'),
              icon: <Stethoscope size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: prescriptions.length,
              statusHint: medicalHints.rxHint,
              items: rxRows,
              targetScreen: 'shop',
              emptyTitle: l3(language, 'Aucune ordonnance émise.', 'No prescriptions issued.', 'لا توجد وصفات.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Nouvelle ordonnance', 'Open prescriptions', 'فتح الوصفات') : undefined,
            }}
          />
        )}

        {canAccessFinance && (
          <HomePreviewCard
            config={{
              id: 'med-billing',
              tone: 'sage',
              title: l3(language, 'Caisse & Bordereaux Chifa', 'Chifa & Clinic Cashier', 'الصندوق وتعويضات الشفاء'),
              icon: <CreditCard size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: chifaClaims.length,
              statusHint: medicalHints.chifaHint,
              items: chifaRows,
              targetScreen: 'finance',
              emptyTitle: l3(language, 'Aucun bordereau Chifa.', 'No Chifa claims logged.', 'لا توجد فواتير شفاء.'),
              emptyCtaLabel: canAccessAgenda || !isReadOnlyAuditor ? l3(language, 'Ouvrir caisse', 'Open billing', 'فتح الفوترة') : undefined,
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};

// ============================================================================
// 10. AUTO GARAGE & FLEET (auto_garage) — 4-Row Bento Home (40 / 60)
// ============================================================================
export const AutoGarageHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessMembers = useCanAccessScreen('members');
  const canAccessShop = useCanAccessScreen('shop');
  const canAccessFinance = useCanAccessScreen('finance');
  const { role, currency, branchName, networkMode, isSyncing } = useAtriumSelector(
    (s) => ({
      role: s.activeGarageRole || 'gerant',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'Atelier',
      networkMode: s.networkMode,
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const { orders, vehicles, parts, bays, fleets, invoices } = useGarageData();

  const occupiedBays = useMemo(() => bays.filter((b) => b.isOccupied).length, [bays]);
  const lowPartsCount = useMemo(
    () => parts.filter((p) => p.stockQuantity <= p.minThreshold).length,
    [parts]
  );

  const isTech = role === 'mecanicien';
  const isParts = role === 'magasinier';
  const isCashier = role === 'caisse';
  const isReception = role === 'reception';

  const garageHealth = useMemo(() => {
    const { check: appCheck, appStatusLabel, isOffline } = buildAppSyncCheck(
      networkMode,
      isSyncing,
      language
    );

    const activeOrs = orders.filter(
      (o) => o.status === 'InRepair' || o.status === 'Diagnostic'
    );
    const waitingPartsOrs = orders.filter((o) => o.status === 'WaitingParts');
    const outOfStockParts = parts.filter((p) => p.stockQuantity <= 0);
    const lowParts = parts.filter((p) => p.stockQuantity <= p.minThreshold);
    const unpaidInvoices = invoices.filter((inv) => !inv.isPaid);
    const bayUtilization = bays.length > 0 ? occupiedBays / bays.length : 0;

    const orState: HomeHealthState =
      waitingPartsOrs.length >= 3
        ? 'unhealthy'
        : waitingPartsOrs.length > 0
        ? 'attention'
        : 'healthy';
    const partsState: HomeHealthState =
      outOfStockParts.length > 0 ? 'unhealthy' : lowParts.length > 0 ? 'attention' : 'healthy';
    const bayState: HomeHealthState =
      bays.length > 0 && bayUtilization >= 1 ? 'attention' : 'healthy';
    const billingState: HomeHealthState =
      unpaidInvoices.length >= 5
        ? 'unhealthy'
        : unpaidInvoices.length > 0
        ? 'attention'
        : 'healthy';

    const checks: HomeHealthCheckItem[] = [
      appCheck,
      {
        id: 'orders',
        label: l3(language, 'Ordres de réparation', 'Repair orders', 'أوامر التصليح'),
        state: orState,
        detail:
          waitingPartsOrs.length > 0
            ? l3(
                language,
                `${waitingPartsOrs.length} bloqué(s) pièces · ${activeOrs.length} actif(s)`,
                `${waitingPartsOrs.length} waiting parts · ${activeOrs.length} active`,
                `${waitingPartsOrs.length} بانتظار قطع · ${activeOrs.length} نشط`
              )
            : activeOrs.length > 0
            ? l3(language, `${activeOrs.length} OR en atelier`, `${activeOrs.length} active order(s)`, `${activeOrs.length} أوامر قيد العمل`)
            : l3(language, 'Aucun OR bloqué', 'No blocked orders', 'لا توجد أوامر معلقة'),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'parts',
        label: l3(language, 'Stock pièces détachées', 'Spare parts stock', 'مخزون قطع الغيار'),
        state: partsState,
        detail:
          lowParts.length > 0
            ? l3(
                language,
                `${outOfStockParts.length} rupture(s) · ${lowParts.length} sous seuil`,
                `${outOfStockParts.length} out · ${lowParts.length} low`,
                `${outOfStockParts.length} نفاد · ${lowParts.length} منخفض`
              )
            : l3(language, 'Magasin bien approvisionné', 'Parts stock healthy', 'المخزون متوفر'),
        onClick: canAccessShop ? () => setScreenAction('shop') : undefined,
      },
      {
        id: 'bays',
        label: l3(language, 'Occupation des ponts', 'Workshop bays', 'أرصفة العمل'),
        state: bayState,
        detail:
          bays.length === 0
            ? l3(language, 'Aucun pont configuré', 'No bays configured', 'لا توجد أرصفة')
            : bayUtilization >= 1
            ? l3(language, `Atelier complet (${occupiedBays}/${bays.length})`, `All bays busy (${occupiedBays}/${bays.length})`, `كل الأرصفة مشغولة (${occupiedBays}/${bays.length})`)
            : l3(language, `${occupiedBays}/${bays.length} pont(s) occupé(s)`, `${occupiedBays}/${bays.length} bay(s) busy`, `${occupiedBays}/${bays.length} رصيف مشغول`),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'billing',
        label: l3(language, 'Factures & impayés', 'Invoices & billing', 'الفواتير والتحصيل'),
        state: billingState,
        detail:
          unpaidInvoices.length > 0
            ? l3(language, `${unpaidInvoices.length} facture(s) à encaisser`, `${unpaidInvoices.length} unpaid invoice(s)`, `${unpaidInvoices.length} فواتير غير مدفوعة`)
            : l3(language, 'Facturation à jour', 'All invoices settled', 'الفواتير مسددة'),
        onClick: canAccessFinance && !isTech && !isParts ? () => setScreenAction('finance') : undefined,
      },
    ];

    const isFreshEmpty = orders.length === 0 && vehicles.length === 0 && parts.length === 0;
    const overallState = resolveHealthVerdict(checks, isFreshEmpty, isOffline);
    const headline = getHealthVerdictHeadline(overallState, language);

    let summary = l3(
      language,
      'Application synchronisée et atelier opérationnel.',
      'App is synced and all workshop checks are clear.',
      'التطبيق متزامن وجميع مؤشرات الورشة سليمة.'
    );
    let ctaLabel = l3(language, 'Voir le tableau', 'Open dashboard', 'عرض لوحة التحكم');
    let onCtaClick = () =>
      setScreenAction(
        isTech || isReception ? 'scheduler' : isParts ? 'shop' : isCashier ? 'finance' : 'dashboard'
      );

    if (overallState === 'setup') {
      summary = l3(
        language,
        'Enregistrez vos premiers ordres OR et véhicules pour démarrer.',
        'Log your first repair orders and vehicles to activate tracking.',
        'سجل أول أوامر التصليح والمركبات للبدء.'
      );
      ctaLabel = l3(language, 'Ouvrir les OR', 'Open orders', 'فتح الأوامر');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (isOffline) {
      summary = l3(
        language,
        'Hors ligne — les modifications ne sont pas synchronisées.',
        "Offline — changes aren't syncing across devices.",
        'غير متصل — التغييرات لا تُزامن حالياً.'
      );
      ctaLabel = l3(language, 'Ouvrir les OR', 'Review orders', 'مراجعة الأوامر');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (outOfStockParts.length > 0) {
      summary = l3(
        language,
        `${outOfStockParts.length} pièce(s) détachée(s) en rupture de stock.`,
        `${outOfStockParts.length} spare part(s) out of stock.`,
        `${outOfStockParts.length} قطع غيار نافذة من المخزون.`
      );
      ctaLabel = l3(language, 'Ouvrir le magasin', 'Restock parts', 'فتح المخزن');
      onCtaClick = () => setScreenAction('shop');
    } else if (waitingPartsOrs.length > 0) {
      summary = l3(
        language,
        `${waitingPartsOrs.length} ordre(s) de réparation bloqué(s) en attente de pièces.`,
        `${waitingPartsOrs.length} repair order(s) waiting for parts.`,
        `${waitingPartsOrs.length} أوامر تصليح بانتظار قطع الغيار.`
      );
      ctaLabel = l3(language, 'Traiter les OR', 'Review orders', 'مراجعة الأوامر');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (unpaidInvoices.length >= 5) {
      summary = l3(
        language,
        `${unpaidInvoices.length} factures atelier restent à encaisser.`,
        `${unpaidInvoices.length} workshop invoices remain unpaid.`,
        `${unpaidInvoices.length} فواتير غير مسددة بعد.`
      );
      ctaLabel = l3(language, 'Ouvrir caisse', 'Review invoices', 'مراجعة الفواتير');
      onCtaClick = () => setScreenAction('finance');
    } else if (overallState === 'attention') {
      if (lowParts.length > 0) {
        summary = l3(
          language,
          `${lowParts.length} pièce(s) bientôt sous le seuil de réapprovisionnement.`,
          `${lowParts.length} spare part(s) running low.`,
          `${lowParts.length} قطع غيار مخزونها منخفض.`
        );
        ctaLabel = l3(language, 'Voir les pièces', 'Open parts', 'عرض القطع');
        onCtaClick = () => setScreenAction('shop');
      } else if (unpaidInvoices.length > 0) {
        summary = l3(
          language,
          `${unpaidInvoices.length} facture(s) en attente d’encaissement.`,
          `${unpaidInvoices.length} invoice(s) awaiting payment.`,
          `${unpaidInvoices.length} فواتير بانتظار التحصيل.`
        );
        ctaLabel = l3(language, 'Ouvrir caisse', 'Open billing', 'فتح الفوترة');
        onCtaClick = () => setScreenAction('finance');
      } else {
        summary = l3(
          language,
          `Tous les ponts (${occupiedBays}/${bays.length}) sont actuellement occupés.`,
          `All workshop bays (${occupiedBays}/${bays.length}) are currently busy.`,
          `كل الأرصفة (${occupiedBays}/${bays.length}) مشغولة حالياً.`
        );
        ctaLabel = l3(language, 'Voir les ponts', 'Open bays', 'عرض الأرصفة');
        onCtaClick = () => setScreenAction('scheduler');
      }
    }

    const lowPartItems: HomeHealthDropdownItem[] = lowParts.map((p) => ({
      id: p.id,
      primary: p.name,
      secondary: `${p.stockQuantity} / ${p.minThreshold} min`,
      trailing:
        p.stockQuantity <= 0
          ? l3(language, 'Rupture', 'Out', 'نفاد')
          : l3(language, 'Bas', 'Low', 'منخفض'),
      state: p.stockQuantity <= 0 ? 'unhealthy' : 'attention',
      onClick: () => setScreenAction('shop'),
    }));

    const unpaidInvItems: HomeHealthDropdownItem[] = unpaidInvoices.map((inv) => ({
      id: inv.id,
      primary: `${inv.invoiceNumber} · ${inv.clientName}`,
      secondary: inv.vehiclePlate,
      trailing: formatMoney(inv.netToPayDzd || inv.totalTtc, currency),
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
      activeOrCount: activeOrs.length,
      lowPartItems,
      unpaidInvItems,
    };
  }, [
    networkMode,
    isSyncing,
    language,
    orders,
    parts,
    invoices,
    bays.length,
    occupiedBays,
    vehicles.length,
    currency,
    canAccessScheduler,
    canAccessShop,
    canAccessFinance,
    isTech,
    isParts,
    isReception,
    isCashier,
  ]);

  const garageHints = useMemo(() => {
    const baysHint: HomeRowStatusHint = {
      value: `${occupiedBays}/${bays.length}`,
      label: l3(language, 'occupés', 'busy', 'مشغول'),
    };
    const ordersHint: HomeRowStatusHint = {
      value: String(orders.length),
      label: l3(language, 'ordres', 'orders', 'أوامر'),
    };
    const fleetCount = fleets.length;
    const vehiclesHint: HomeRowStatusHint =
      fleetCount > 0
        ? { value: String(fleetCount), label: l3(language, 'flottes', 'fleets', 'أساطيل') }
        : { value: String(vehicles.length), label: l3(language, 'véhic.', 'vehicles', 'مركبات') };
    const partsHint: HomeRowStatusHint = {
      value: String(parts.length),
      label: l3(language, 'réf.', 'SKUs', 'أصناف'),
    };
    const paidInv = invoices.filter((i) => i.isPaid).length;
    const billingHint: HomeRowStatusHint = {
      value: String(paidInv),
      label: l3(language, 'réglées', 'paid', 'مدفوعة'),
    };
    return { baysHint, ordersHint, vehiclesHint, partsHint, billingHint };
  }, [occupiedBays, bays.length, orders.length, fleets.length, vehicles.length, parts.length, invoices, language]);

  const orderRows: HomePreviewRow[] = useMemo(
    () =>
      orders.slice(0, 4).map((o) => ({
        id: o.id,
        primary: `${o.orderNumber} · ${o.vehiclePlate}`,
        secondary: [o.vehicleModel, o.clientName, o.technicianName].filter(Boolean).join(' · '),
        trailing: formatMoney(o.finalCostDzd || o.estimatedCostDzd, currency),
        statusTone:
          o.status === 'ReadyForPickup' || o.status === 'Delivered'
            ? 'positive'
            : o.status === 'WaitingParts'
            ? 'danger'
            : 'warning',
      })),
    [orders, currency]
  );

  const vehicleRows: HomePreviewRow[] = useMemo(
    () =>
      vehicles.slice(0, 4).map((v) => ({
        id: v.id,
        primary: `${v.plateNumber} · ${v.brand} ${v.model}`,
        secondary: [v.ownerName, `${v.mileageKm.toLocaleString()} km`].filter(Boolean).join(' · '),
        trailing: v.isFleet ? v.fleetName || 'Flotte' : `${v.year}`,
        statusTone: v.isFleet ? 'warning' : 'neutral',
      })),
    [vehicles]
  );

  const partRows: HomePreviewRow[] = useMemo(
    () =>
      parts.slice(0, 4).map((p) => ({
        id: p.id,
        primary: p.name,
        secondary: [p.sku, p.locationBin].filter(Boolean).join(' · '),
        trailing: `${p.stockQuantity} ${p.unit || 'u'}`,
        statusTone: p.stockQuantity <= p.minThreshold ? 'danger' : 'positive',
      })),
    [parts]
  );

  const invoiceRows: HomePreviewRow[] = useMemo(
    () =>
      invoices.slice(0, 4).map((inv) => ({
        id: inv.id,
        primary: `${inv.invoiceNumber} · ${inv.clientName}`,
        secondary: inv.vehiclePlate,
        trailing: formatMoney(inv.netToPayDzd || inv.totalTtc, currency),
        statusTone: inv.isPaid ? 'positive' : 'warning',
      })),
    [invoices, currency]
  );

  const historique = useMemo(
    () =>
      buildGarageHistorique({
        language,
        currency,
        branchName,
        role,
        orders,
        invoices,
        parts,
        bays,
        vehicles,
      }),
    [language, currency, branchName, role, orders, invoices, parts, bays, vehicles]
  );

  const quickActions: HomeQuickAction[] = [
    {
      id: 'gar-orders',
      label: l3(language, 'Ordres de Réparation (OR)', 'Repair Orders', 'أوامر التصليح'),
      icon: <Wrench size={16} strokeWidth={1.75} aria-hidden="true" />,
      targetScreen: 'scheduler',
      onClick: () => setScreenAction('scheduler'),
    },
    ...(!isParts
      ? [
          {
            id: 'gar-vehicles',
            label: l3(language, 'Parc Véhicules & Flottes', 'Vehicles & Fleets', 'المركبات والأساطيل'),
            icon: <Car size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'members' as const,
            onClick: () => setScreenAction('members'),
          },
        ]
      : []),
    {
      id: 'gar-parts',
      label: l3(language, 'Magasin Pièces Détachées', 'Spare Parts Depot', 'مخزن قطع الغيار'),
      icon: <Boxes size={16} strokeWidth={1.75} aria-hidden="true" />,
      targetScreen: 'shop',
      onClick: () => setScreenAction('shop'),
    },
  ];

  const primaryScreen =
    isTech || isReception
      ? ('scheduler' as const)
      : isParts
      ? ('shop' as const)
      : isCashier
      ? ('finance' as const)
      : ('dashboard' as const);

  const priorityCardNode = (
    <HomePreviewCard
      config={{
        id: 'gar-bays',
        tone: 'brown',
        title: l3(language, 'État des Ponts & Flottes', 'Workshop Bays Status', 'حالة الأرصفة والأساطيل'),
        icon: <Wrench size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: bays.length,
        statusHint: garageHints.baysHint,
        items: bays.slice(0, 4).map((b) => ({
          id: b.id,
          primary: b.name,
          secondary: b.assignedTechnicianName || b.bayType,
          trailing: b.isOccupied
            ? l3(language, 'Occupé', 'Busy', 'مشغول')
            : l3(language, 'Libre', 'Free', 'متاح'),
          statusTone: b.isOccupied ? 'warning' : 'positive',
        })),
        targetScreen: 'scheduler',
        emptyTitle: l3(language, 'Aucun pont configuré.', 'No workshop bays listed.', 'لا توجد أرصفة.'),
        emptyCtaLabel: l3(language, 'Ouvrir ponts', 'Open bays', 'فتح الأرصفة'),
      }}
    />
  );

  const dashboardTarget = role === 'gerant' || isReception || isCashier ? 'dashboard' : primaryScreen;

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget={dashboardTarget}
      dashboardLabel={
        isTech
          ? l3(language, 'Poste Ponts', 'Bay Kanban', 'أرصفة العمل')
          : isParts
          ? l3(language, 'Magasin Pièces', 'Parts Queue', 'قطع الغيار')
          : undefined
      }
      dashboardIcon={
        dashboardTarget === 'scheduler' ? (
          <Wrench size={18} strokeWidth={1.75} aria-hidden="true" />
        ) : dashboardTarget === 'shop' ? (
          <Boxes size={18} strokeWidth={1.75} aria-hidden="true" />
        ) : dashboardTarget === 'finance' ? (
          <Wallet size={18} strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />
        )
      }
      setupOverrides={{ garageOrders: orders }}
      testId={`home-garage-${role}`}
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.auto_garage}
        heroChildren={
          <HomeHealthCard
            state={garageHealth.state}
            headline={garageHealth.headline}
            summary={garageHealth.summary}
            appStatusLabel={garageHealth.appStatusLabel}
            ctaLabel={garageHealth.ctaLabel}
            onCtaClick={garageHealth.onCtaClick}
            checks={garageHealth.checks}
            stats={[
              {
                id: 'active-or',
                value: garageHealth.activeOrCount,
                label: l3(language, 'OR actifs', 'Active ORs', 'أوامر نشطة'),
                onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
              },
              {
                id: 'low-parts',
                value: lowPartsCount,
                label: l3(language, 'Ruptures', 'Low parts', 'نقص قطع'),
                dropdownTitle: l3(language, 'Alertes pièces', 'Low spare parts', 'تنبيهات القطع'),
                dropdownItems: garageHealth.lowPartItems,
                dropdownEmptyLabel: l3(language, 'Toutes les pièces sont en stock.', 'All spare parts stocked.', 'كل القطع متوفرة.'),
                dropdownFooterLabel: canAccessShop ? l3(language, 'Ouvrir le magasin', 'Open parts', 'فتح المخزن') : undefined,
                onDropdownFooterClick: canAccessShop ? () => setScreenAction('shop') : undefined,
              },
              {
                id: 'unpaid-inv',
                value: garageHealth.unpaidInvItems.length,
                label: l3(language, 'Impayées', 'Unpaid', 'غير مدفوعة'),
                dropdownTitle: l3(language, 'Factures à encaisser', 'Unpaid invoices', 'فواتير غير مسددة'),
                dropdownItems: garageHealth.unpaidInvItems,
                dropdownEmptyLabel: l3(language, 'Aucune facture impayée.', 'All invoices paid.', 'لا توجد فواتير معلقة.'),
                dropdownFooterLabel: canAccessFinance && !isTech && !isParts ? l3(language, 'Ouvrir caisse', 'Open billing', 'فتح الفوترة') : undefined,
                onDropdownFooterClick: canAccessFinance && !isTech && !isParts ? () => setScreenAction('finance') : undefined,
              },
            ]}
          />
        }
        priorityTitle={l3(language, 'État des Ponts & Travaux', 'Priority Workshop Bays', 'أولويات أرصفة الورشة')}
        priorityChildren={priorityCardNode}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces Atelier Auto', 'Garage Workspaces', 'أقسام الورشة')}
        displacedPriorityCard={priorityCardNode}
      >
        {canAccessScheduler && (
          <HomePreviewCard
            config={{
              id: 'gar-orders',
              tone: 'terracotta',
              title: l3(language, 'Ordres de Réparation (OR)', 'Repair Orders', 'أوامر التصليح'),
              icon: <Wrench size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: orders.length,
              statusHint: garageHints.ordersHint,
              items: orderRows,
              targetScreen: 'scheduler',
              emptyTitle: l3(language, 'Aucun ordre de réparation.', 'No repair orders open.', 'لا توجد أوامر تصليح.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Nouvel OR', 'Open orders', 'فتح الأوامر') : l3(language, 'Voir OR', 'Open orders', 'عرض الأوامر'),
            }}
          />
        )}

        {!isParts && canAccessMembers && (
          <HomePreviewCard
            config={{
              id: 'gar-vehicles',
              tone: 'lavender',
              title: l3(language, 'Véhicules & Cartes Grises', 'Vehicle Registry', 'سجل المركبات'),
              icon: <Car size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: vehicles.length,
              statusHint: garageHints.vehiclesHint,
              items: vehicleRows,
              targetScreen: 'members',
              emptyTitle: l3(language, 'Aucun véhicule référencé.', 'No vehicles registered.', 'لا توجد مركبات.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Ajouter véhicule', 'Open vehicles', 'عرض المركبات') : undefined,
            }}
          />
        )}

        {canAccessShop && (
          <HomePreviewCard
            config={{
              id: 'gar-parts',
              tone: 'brown',
              title: l3(language, 'Magasin Pièces Détachées', 'Spare Parts Inventory', 'مخزن قطع الغيار'),
              icon: <Boxes size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: parts.length,
              countLabel: `${lowPartsCount} ${l3(language, 'critiques', 'low', 'منخفضة')}`,
              statusHint: garageHints.partsHint,
              items: partRows,
              targetScreen: 'shop',
              emptyTitle: l3(language, 'Aucune pièce en stock.', 'No spare parts listed.', 'المخزن فارغ.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Gérer pièces', 'Open parts', 'فتح المخزن') : l3(language, 'Voir pièces', 'Open parts', 'عرض المخزن'),
            }}
          />
        )}

        {!isTech && !isParts && canAccessFinance && (
          <HomePreviewCard
            config={{
              id: 'gar-billing',
              tone: 'sage',
              title: l3(language, 'Facturation DGI & Caisse', 'Billing & Fleet Ledger', 'الفوترة والصندوق'),
              icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: invoices.length,
              statusHint: garageHints.billingHint,
              items: invoiceRows,
              targetScreen: 'finance',
              emptyTitle: l3(language, 'Aucune facture émise.', 'No invoices issued yet.', 'لا توجد فواتير.'),
              emptyCtaLabel: l3(language, 'Ouvrir caisse', 'Open billing', 'فتح الفوترة'),
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};

// ============================================================================
// 11. REAL ESTATE AGENCY (real_estate) — 4-Row Bento Home (42 / 58)
// ============================================================================
export const RealEstateHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessMandates = useCanAccessScreen('realestate_mandates');
  const canAccessMembers = useCanAccessScreen('members');
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessFinance = useCanAccessScreen('finance');
  const { role, currency, branchName, networkMode, isSyncing } = useAtriumSelector(
    (s) => ({
      role: s.activeRealEstateRole || 'direction',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'Agence',
      networkMode: s.networkMode,
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const { properties, mandates, leases, quittances, visits, inspections } = useRealEstateData();

  const totalRentRoll = useMemo(
    () =>
      leases
        .filter((l) => l.status === 'Active')
        .reduce((sum, l) => sum + (l.monthlyRentDzd || 0), 0),
    [leases]
  );

  const isNegociateur = role === 'negociateur';
  const isLocatif = role === 'gestionnaire_locatif';
  const isNotaireCompta = role === 'notaire_compta';

  const realEstateHealth = useMemo(() => {
    const { check: appCheck, appStatusLabel, isOffline } = buildAppSyncCheck(
      networkMode,
      isSyncing,
      language
    );

    const arrearsLeases = leases.filter((l) => (l.arrearsDzd || 0) > 0);
    const expiringMandates = mandates.filter((m) => m.status === 'Expiring');
    const unsignedInspections = inspections.filter((ins) => !ins.isSigned);
    const activeLeases = leases.filter((l) => l.status === 'Active');
    const undisbursedQuittances = quittances.filter((q) => !q.isDisbursedToOwner);

    const arrearsState: HomeHealthState =
      arrearsLeases.length >= 3
        ? 'unhealthy'
        : arrearsLeases.length > 0
        ? 'attention'
        : 'healthy';
    const mandatesState: HomeHealthState =
      expiringMandates.length > 0 ? 'attention' : 'healthy';
    const inspectionState: HomeHealthState =
      unsignedInspections.length > 0 ? 'attention' : 'healthy';
    const payoutState: HomeHealthState =
      undisbursedQuittances.length >= 5
        ? 'unhealthy'
        : undisbursedQuittances.length > 0
        ? 'attention'
        : 'healthy';

    const checks: HomeHealthCheckItem[] = [
      appCheck,
      {
        id: 'arrears',
        label: l3(language, 'Loyers & impayés', 'Rent arrears', 'الإيجارات والمتأخرات'),
        state: arrearsState,
        detail:
          arrearsLeases.length > 0
            ? l3(language, `${arrearsLeases.length} bail(aux) en retard`, `${arrearsLeases.length} lease(s) in arrears`, `${arrearsLeases.length} عقود متأخرة`)
            : l3(language, 'Tous les loyers à jour', 'All rents up to date', 'كل الإيجارات منتظمة'),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'mandates',
        label: l3(language, 'Mandats 09-18', 'Sales mandates', 'الوكالات العقارية'),
        state: mandatesState,
        detail:
          expiringMandates.length > 0
            ? l3(language, `${expiringMandates.length} mandat(s) proche(s) échéance`, `${expiringMandates.length} mandate(s) expiring`, `${expiringMandates.length} وكالات قريبة الانتهاء`)
            : l3(language, `${mandates.length} mandat(s) en règle`, `${mandates.length} mandate(s) active`, `${mandates.length} وكالات سارية`),
        onClick: canAccessMandates ? () => setScreenAction('realestate_mandates') : undefined,
      },
      {
        id: 'inspections',
        label: l3(language, 'États des lieux', 'Inspections', 'معاينة العقارات'),
        state: inspectionState,
        detail:
          unsignedInspections.length > 0
            ? l3(language, `${unsignedInspections.length} constat(s) à signer`, `${unsignedInspections.length} unsigned report(s)`, `${unsignedInspections.length} معاينات غير موقعة`)
            : l3(language, 'Constats tous signés', 'All inspections signed', 'كل المعاينات موقعة'),
        onClick: () => setScreenAction('registrations'),
      },
      {
        id: 'payouts',
        label: l3(language, 'Reversements propriétaires', 'Owner payouts', 'تسوية الملاك'),
        state: payoutState,
        detail:
          undisbursedQuittances.length > 0
            ? l3(language, `${undisbursedQuittances.length} quittance(s) à reverser`, `${undisbursedQuittances.length} receipt(s) to disburse`, `${undisbursedQuittances.length} وصولات بانتظار التحويل`)
            : l3(language, 'Comptes propriétaires à jour', 'Owner ledger settled', 'حسابات الملاك مسددة'),
        onClick: canAccessFinance && !isNegociateur ? () => setScreenAction('finance') : undefined,
      },
    ];

    const isFreshEmpty =
      properties.length === 0 && mandates.length === 0 && leases.length === 0;
    const overallState = resolveHealthVerdict(checks, isFreshEmpty, isOffline);
    const headline = getHealthVerdictHeadline(overallState, language);

    let summary = l3(
      language,
      `Application synchronisée · ${formatMoney(totalRentRoll, currency)} de loyers mensuels.`,
      `App is synced · ${formatMoney(totalRentRoll, currency)} monthly rent roll.`,
      `التطبيق متزامن · ${formatMoney(totalRentRoll, currency)} إيجارات شهرية.`
    );
    let ctaLabel = l3(language, 'Voir le tableau', 'Open dashboard', 'عرض لوحة التحكم');
    let onCtaClick = () => setScreenAction('dashboard');

    if (overallState === 'setup') {
      summary = l3(
        language,
        'Ajoutez vos premiers biens et mandats pour activer le suivi.',
        'Add your first properties and mandates to start tracking.',
        'أضف أول العقارات والوكالات للبدء.'
      );
      ctaLabel = l3(language, 'Ajouter un bien', 'Open properties', 'فتح العقارات');
      onCtaClick = () => setScreenAction(canAccessMembers ? 'members' : 'realestate_mandates');
    } else if (isOffline) {
      summary = l3(
        language,
        'Hors ligne — les modifications ne sont pas synchronisées.',
        "Offline — changes aren't syncing across devices.",
        'غير متصل — التغييرات لا تُزامن حالياً.'
      );
      ctaLabel = l3(language, 'Ouvrir les baux', 'Review leases', 'مراجعة العقود');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (arrearsLeases.length >= 3) {
      summary = l3(
        language,
        `${arrearsLeases.length} baux présentent des impayés à régulariser.`,
        `${arrearsLeases.length} leases have overdue rent arrears.`,
        `${arrearsLeases.length} عقود عليها متأخرات إيجار.`
      );
      ctaLabel = l3(language, 'Traiter les impayés', 'Review arrears', 'مراجعة المتأخرات');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (undisbursedQuittances.length >= 5) {
      summary = l3(
        language,
        `${undisbursedQuittances.length} quittances encaissées attendent un reversement.`,
        `${undisbursedQuittances.length} collected receipts await owner payout.`,
        `${undisbursedQuittances.length} وصولات تنتظر تحويلها للملاك.`
      );
      ctaLabel = l3(language, 'Ouvrir caisse', 'Review payouts', 'مراجعة التحويلات');
      onCtaClick = () => setScreenAction('finance');
    } else if (overallState === 'attention') {
      if (arrearsLeases.length > 0) {
        summary = l3(
          language,
          `${arrearsLeases.length} bail(aux) avec retard de loyer à suivre.`,
          `${arrearsLeases.length} lease(s) with rent arrears to follow up.`,
          `${arrearsLeases.length} عقود متأخرة السداد للمتابعة.`
        );
        ctaLabel = l3(language, 'Voir les baux', 'Review leases', 'مراجعة العقود');
        onCtaClick = () => setScreenAction('scheduler');
      } else if (expiringMandates.length > 0) {
        summary = l3(
          language,
          `${expiringMandates.length} mandat(s) arrivent bientôt à échéance.`,
          `${expiringMandates.length} mandate(s) expiring soon.`,
          `${expiringMandates.length} وكالات قريبة من الانتهاء.`
        );
        ctaLabel = l3(language, 'Voir les mandats', 'Open mandates', 'فتح الوكالات');
        onCtaClick = () => setScreenAction('realestate_mandates');
      } else if (unsignedInspections.length > 0) {
        summary = l3(
          language,
          `${unsignedInspections.length} état(s) des lieux restent à signer.`,
          `${unsignedInspections.length} property inspection(s) awaiting signature.`,
          `${unsignedInspections.length} معاينات تنتظر التوقيع.`
        );
        ctaLabel = l3(language, 'Ouvrir les constats', 'Open inspections', 'فتح المعاينات');
        onCtaClick = () => setScreenAction('registrations');
      } else {
        summary = l3(
          language,
          `${undisbursedQuittances.length} quittance(s) à reverser aux propriétaires.`,
          `${undisbursedQuittances.length} receipt(s) pending owner payout.`,
          `${undisbursedQuittances.length} وصولات بانتظار التحويل.`
        );
        ctaLabel = l3(language, 'Ouvrir caisse', 'Open finance', 'فتح المالية');
        onCtaClick = () => setScreenAction('finance');
      }
    }

    const arrearsItems: HomeHealthDropdownItem[] = arrearsLeases.map((l) => ({
      id: l.id,
      primary: `${l.propertyTitle} · ${l.tenantName}`,
      secondary: l.endDate,
      trailing: formatMoney(l.arrearsDzd || 0, currency),
      state: 'unhealthy',
      onClick: () => setScreenAction('scheduler'),
    }));

    const pendingVisitItems: HomeHealthDropdownItem[] = inspections
      .filter((ins) => !ins.isSigned)
      .map((ins) => ({
        id: ins.id,
        primary: ins.propertyTitle,
        secondary: ins.inspectionDate,
        trailing: l3(language, 'À signer', 'Draft', 'مسودة'),
        state: 'attention',
        onClick: () => setScreenAction('registrations'),
      }));

    return {
      state: overallState,
      headline,
      summary,
      appStatusLabel,
      ctaLabel,
      onCtaClick,
      checks,
      activeLeasesCount: activeLeases.length,
      arrearsItems,
      pendingVisitItems,
    };
  }, [
    networkMode,
    isSyncing,
    language,
    leases,
    mandates,
    inspections,
    quittances,
    properties.length,
    totalRentRoll,
    currency,
    canAccessMandates,
    canAccessMembers,
    canAccessScheduler,
    canAccessFinance,
    isNegociateur,
  ]);

  const realEstateHints = useMemo(() => {
    const sideHint: HomeRowStatusHint = isLocatif
      ? { value: String(inspections.length), label: l3(language, 'constats', 'checks', 'معاينات') }
      : { value: String(visits.length), label: l3(language, 'visites', 'visits', 'زيارات') };
    const mandateHint: HomeRowStatusHint = {
      value: String(mandates.length),
      label: l3(language, 'mandats', 'mandates', 'وكالات'),
    };
    const availableProps = properties.filter((p) => p.status === 'Available').length;
    const propertyHint: HomeRowStatusHint = {
      value: String(availableProps),
      label: l3(language, 'dispo.', 'listed', 'متاح'),
    };
    const leaseHint: HomeRowStatusHint = {
      value: String(leases.length),
      label: l3(language, 'baux', 'leases', 'عقود'),
    };
    const quittanceHint: HomeRowStatusHint = {
      value: String(quittances.length),
      label: l3(language, 'reçus', 'receipts', 'وصولات'),
    };
    return { sideHint, mandateHint, propertyHint, leaseHint, quittanceHint };
  }, [isLocatif, inspections.length, visits.length, mandates.length, properties, leases.length, quittances.length, language]);

  const mandateRows: HomePreviewRow[] = useMemo(
    () =>
      mandates.slice(0, 4).map((m) => ({
        id: m.id,
        primary: `${m.mandateNumber} · ${m.propertyTitle}`,
        secondary: [m.ownerFullName, m.isExclusive ? 'Exclusif' : 'Simple'].join(' · '),
        trailing: formatMoney(m.askingPriceDzd, currency),
        statusTone:
          m.status === 'Active' ? 'positive' : m.status === 'Expiring' ? 'warning' : 'neutral',
      })),
    [mandates, currency]
  );

  const propertyRows: HomePreviewRow[] = useMemo(
    () =>
      properties.slice(0, 4).map((p) => ({
        id: p.id,
        primary: p.title,
        secondary: [p.cityWilaya, `${p.surfaceM2} m²`, p.listingType].join(' · '),
        trailing: formatMoney(p.priceDzd, currency),
        statusTone: p.status === 'Available' ? 'positive' : 'neutral',
      })),
    [properties, currency]
  );

  const leaseRows: HomePreviewRow[] = useMemo(
    () =>
      leases.slice(0, 4).map((l) => ({
        id: l.id,
        primary: `${l.propertyTitle} · ${l.tenantName}`,
        secondary: l.endDate,
        trailing: `${formatMoney(l.monthlyRentDzd, currency)}/m`,
        statusTone: (l.arrearsDzd || 0) > 0 ? 'danger' : 'positive',
      })),
    [leases, currency]
  );

  const visitRows: HomePreviewRow[] = useMemo(
    () =>
      visits.slice(0, 4).map((v) => ({
        id: v.id,
        primary: `${v.clientFullName} · ${v.propertyTitle}`,
        secondary: [v.negotiatorName, v.visitTimestamp?.slice(0, 10)].filter(Boolean).join(' · '),
        trailing: v.clientImpression || 'Visite',
        statusTone:
          v.clientImpression === 'OfferSubmitted' || v.clientImpression === 'Interested'
            ? 'positive'
            : 'neutral',
      })),
    [visits]
  );

  const quittanceRows: HomePreviewRow[] = useMemo(
    () =>
      quittances.slice(0, 4).map((q) => ({
        id: q.id,
        primary: `${q.quittanceNumber} · ${q.tenantName}`,
        secondary: `${q.propertyTitle} · ${q.periodMonth}/${q.periodYear}`,
        trailing: formatMoney(q.totalCollectedDzd, currency),
        statusTone: q.isDisbursedToOwner ? 'positive' : 'warning',
      })),
    [quittances, currency]
  );

  const historique = useMemo(
    () =>
      buildRealEstateHistorique({
        language,
        currency,
        branchName,
        role,
        visits,
        quittances,
        mandates,
        inspections,
        leases,
        properties,
      }),
    [language, currency, branchName, role, visits, quittances, mandates, inspections, leases, properties]
  );

  const quickActions: HomeQuickAction[] = [
    ...(!isLocatif
      ? [
          {
            id: 're-mandates',
            label: l3(language, 'Mandats Décret 09-18', 'Mandates Registry', 'الوكالات العقارية'),
            icon: <FileText size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'realestate_mandates' as const,
            onClick: () => setScreenAction('realestate_mandates'),
          },
        ]
      : []),
    ...(!isNotaireCompta
      ? [
          {
            id: 're-properties',
            label: l3(language, 'Portefeuille Biens & Titres', 'Properties Portfolio', 'محفظة العقارات'),
            icon: <Building2 size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'members' as const,
            onClick: () => setScreenAction('members'),
          },
        ]
      : []),
    ...(!isNegociateur
      ? [
          {
            id: 're-leases',
            label: l3(language, 'Contrats & Baux', 'Leases & Renewals', 'عقود الكراء'),
            icon: <Key size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'scheduler' as const,
            onClick: () => setScreenAction('scheduler'),
          },
        ]
      : []),
  ];

  const priorityCardNode = (
    <HomePreviewCard
      config={{
        id: 're-side-activity',
        tone: 'brown',
        title: isLocatif
          ? l3(language, 'États des Lieux', 'Property Inspections', 'معاينة العقارات')
          : l3(language, 'Bons de Visite GPS', 'Signed Visit Slips', 'وصولات الزيارة'),
        icon: <FileCheck size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: isLocatif ? inspections.length : visits.length,
        statusHint: realEstateHints.sideHint,
        items: isLocatif
          ? inspections.slice(0, 4).map((ins) => ({
              id: ins.id,
              primary: ins.propertyTitle,
              secondary: `${ins.inspectionDate} · ${ins.generalCondition}`,
              trailing: ins.isSigned
                ? l3(language, 'Signé', 'Signed', 'موقع')
                : l3(language, 'Brouillon', 'Draft', 'مسودة'),
              statusTone: ins.isSigned ? 'positive' : 'warning',
            }))
          : visitRows,
        targetScreen: isNotaireCompta ? 'finance' : 'registrations',
        emptyTitle: l3(language, 'Aucune visite récente.', 'No recent visits logged.', 'لا توجد زيارات.'),
        emptyCtaLabel: l3(language, 'Voir suivi', 'Open view', 'عرض القائمة'),
      }}
    />
  );

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget="dashboard"
      dashboardIcon={<BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />}
      setupOverrides={{ reProperties: properties }}
      testId={`home-realestate-${role}`}
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.real_estate}
        heroChildren={
          <HomeHealthCard
            state={realEstateHealth.state}
            headline={realEstateHealth.headline}
            summary={realEstateHealth.summary}
            appStatusLabel={realEstateHealth.appStatusLabel}
            ctaLabel={realEstateHealth.ctaLabel}
            onCtaClick={realEstateHealth.onCtaClick}
            checks={realEstateHealth.checks}
            stats={[
              {
                id: 'arrears',
                value: realEstateHealth.arrearsItems.length,
                label: l3(language, 'Impayés', 'Arrears', 'المتأخرات'),
                dropdownTitle: l3(language, 'Baux en impayés', 'Overdue leases', 'عقود متأخرة'),
                dropdownItems: realEstateHealth.arrearsItems,
                dropdownEmptyLabel: l3(language, 'Aucun loyer en retard.', 'All rents settled.', 'لا توجد متأخرات.'),
                dropdownFooterLabel: canAccessScheduler ? l3(language, 'Ouvrir les baux', 'Open leases', 'فتح العقود') : undefined,
                onDropdownFooterClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
              },
              {
                id: 'active-leases',
                value: realEstateHealth.activeLeasesCount,
                label: l3(language, 'Baux actifs', 'Active', 'عقود نشطة'),
                onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
              },
              {
                id: 'pending-visits',
                value: realEstateHealth.pendingVisitItems.length,
                label: l3(language, 'À signer', 'Unsigned', 'غير موقع'),
                dropdownTitle: l3(language, 'États des lieux en attente', 'Unsigned inspections', 'معاينات غير موقعة'),
                dropdownItems: realEstateHealth.pendingVisitItems,
                dropdownEmptyLabel: l3(language, 'Tous les constats sont signés.', 'All inspections signed.', 'كل المعاينات موقعة.'),
                dropdownFooterLabel: l3(language, 'Ouvrir les constats', 'Open inspections', 'فتح المعاينات'),
                onDropdownFooterClick: () => setScreenAction('registrations'),
              },
            ]}
          />
        }
        priorityTitle={
          isLocatif
            ? l3(language, 'États des Lieux Récents', 'Property Inspections', 'معاينة العقارات')
            : l3(language, 'Bons de Visite GPS', 'Signed Visit Slips', 'وصولات الزيارة')
        }
        priorityChildren={priorityCardNode}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces Agence Immobilière', 'Real Estate Spaces', 'أقسام الوكالة')}
        displacedPriorityCard={priorityCardNode}
      >
        {!isLocatif && canAccessMandates && (
          <HomePreviewCard
            config={{
              id: 're-mandates',
              tone: 'terracotta',
              title: l3(language, 'Mandats Décret 09-18', 'Sales Mandates', 'الوكالات القانونية'),
              icon: <FileText size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: mandates.length,
              statusHint: realEstateHints.mandateHint,
              items: mandateRows,
              targetScreen: 'realestate_mandates',
              emptyTitle: l3(language, 'Aucun mandat enregistré.', 'No mandates registered.', 'لا توجد وكالات.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Nouveau mandat', 'Add mandate', 'إضافة وكالة') : undefined,
            }}
          />
        )}

        {!isNotaireCompta && canAccessMembers && (
          <HomePreviewCard
            config={{
              id: 're-properties',
              tone: 'lavender',
              title: l3(language, 'Biens & Livrets Fonciers', 'Properties & Titles', 'العقارات والدفاتر العقارية'),
              icon: <Building2 size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: properties.length,
              statusHint: realEstateHints.propertyHint,
              items: propertyRows,
              targetScreen: 'members',
              emptyTitle: l3(language, 'Aucun bien répertorié.', 'No properties listed.', 'لا توجد عقارات.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Ajouter bien', 'Add property', 'إضافة عقار') : undefined,
            }}
          />
        )}

        {!isNegociateur && canAccessScheduler && (
          <HomePreviewCard
            config={{
              id: 're-leases',
              tone: 'brown',
              title: l3(language, 'Baux & Locations', 'Active Leases', 'عقود الإيجار'),
              icon: <Key size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: leases.length,
              statusHint: realEstateHints.leaseHint,
              items: leaseRows,
              targetScreen: 'scheduler',
              emptyTitle: l3(language, 'Aucun bail actif.', 'No active leases.', 'لا توجد عقود إيجار.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Créer bail', 'Open leases', 'فتح العقود') : undefined,
            }}
          />
        )}

        {!isNegociateur && canAccessFinance && (
          <HomePreviewCard
            config={{
              id: 're-finance',
              tone: 'sage',
              title: l3(language, 'Quittances & Règlements', 'Receipts & Owner Payouts', 'الوصولات وتسوية الملاك'),
              icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: quittances.length,
              statusHint: realEstateHints.quittanceHint,
              items: quittanceRows,
              targetScreen: 'finance',
              emptyTitle: l3(language, 'Aucune quittance émise.', 'No rent receipts issued.', 'لا توجد وصولات.'),
              emptyCtaLabel: l3(language, 'Ouvrir caisse', 'Open finance', 'فتح المالية'),
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};

// ============================================================================
// 12. MANUFACTURING & PRODUCTION (manufacturing_production) — 4-Row Bento Home (36 / 64)
// ============================================================================
export const ManufacturingHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessMembers = useCanAccessScreen('members');
  const canAccessShop = useCanAccessScreen('shop');
  const canAccessFinance = useCanAccessScreen('finance');
  const { role, currency, branchName, networkMode, isSyncing } = useAtriumSelector(
    (s) => ({
      role: s.activeManufacturingRole || 'gerant',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'Usine',
      networkMode: s.networkMode,
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const { boms, orders, materials, vouchers, qcRecords } = useManufacturingData();

  const activeOrdersCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status === 'InProduction' || o.status === 'MaterialsIssued' || o.status === 'QC'
      ).length,
    [orders]
  );

  const lowMaterialsCount = useMemo(
    () => materials.filter((m) => m.availableStock <= m.reorderThreshold).length,
    [materials]
  );

  const mfgHints = useMemo(() => {
    const ordersHint: HomeRowStatusHint = {
      value: String(activeOrdersCount),
      label: l3(language, 'actifs', 'live', 'جارية'),
    };
    const materialsHint: HomeRowStatusHint = {
      value: String(materials.length),
      label: l3(language, 'réf.', 'SKUs', 'مواد'),
    };
    const qcHint: HomeRowStatusHint = {
      value: String(qcRecords.length),
      label: l3(language, 'contrôles', 'checks', 'فحوصات'),
    };
    const bomHint: HomeRowStatusHint = {
      value: String(boms.length),
      label: l3(language, 'gammes', 'BOMs', 'وصفات'),
    };
    return { ordersHint, materialsHint, qcHint, bomHint };
  }, [activeOrdersCount, materials.length, qcRecords.length, boms.length, language]);

  const mfgHealth = useMemo(() => {
    const { check: appCheck, appStatusLabel, isOffline } = buildAppSyncCheck(
      networkMode,
      isSyncing,
      language
    );

    const qcAlerts = qcRecords.filter(
      (q) => q.verdict === 'Quarantined' || q.verdict === 'Scrapped'
    );
    const pendingQc = orders.filter(
      (o) => o.status === 'QC' || o.status === 'QC_Pending'
    );
    const outMaterials = materials.filter((m) => m.availableStock <= 0);
    const lowMaterials = materials.filter((m) => m.availableStock <= m.reorderThreshold);

    const qcState: HomeHealthState =
      qcAlerts.length > 0 ? 'unhealthy' : pendingQc.length > 0 ? 'attention' : 'healthy';
    const mpState: HomeHealthState =
      outMaterials.length > 0 ? 'unhealthy' : lowMaterials.length > 0 ? 'attention' : 'healthy';
    const prodState: HomeHealthState =
      pendingQc.length >= 4 ? 'attention' : 'healthy';
    const bomState: HomeHealthState =
      orders.length > 0 && boms.length === 0 ? 'attention' : 'healthy';

    const checks: HomeHealthCheckItem[] = [
      appCheck,
      {
        id: 'qc',
        label: l3(language, 'Qualité & quarantaine', 'Quality control', 'الجودة والحجز'),
        state: qcState,
        detail:
          qcAlerts.length > 0
            ? l3(language, `${qcAlerts.length} lot(s) non conforme(s)`, `${qcAlerts.length} alert lot(s)`, `${qcAlerts.length} دفعات غير مطابقة`)
            : pendingQc.length > 0
            ? l3(language, `${pendingQc.length} contrôle(s) en attente`, `${pendingQc.length} pending QC`, `${pendingQc.length} فحوصات منتظرة`)
            : l3(language, 'Tous les lots conformes', 'All batches compliant', 'كل الدفعات مطابقة'),
        onClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
      },
      {
        id: 'materials',
        label: l3(language, 'Matières premières', 'Raw materials', 'المواد الأولية'),
        state: mpState,
        detail:
          lowMaterials.length > 0
            ? l3(
                language,
                `${outMaterials.length} rupture(s) · ${lowMaterials.length} sous seuil`,
                `${outMaterials.length} out · ${lowMaterials.length} low`,
                `${outMaterials.length} نفاد · ${lowMaterials.length} منخفض`
              )
            : l3(language, 'Approvisionnement nominal', 'Materials well stocked', 'المخزون متوفر'),
        onClick: canAccessMembers ? () => setScreenAction('members') : undefined,
      },
      {
        id: 'production',
        label: l3(language, 'Cadence des OF', 'Production orders', 'أوامر التصنيع'),
        state: prodState,
        detail:
          activeOrdersCount > 0
            ? l3(language, `${activeOrdersCount} OF en production`, `${activeOrdersCount} live batch(es)`, `${activeOrdersCount} أوامر قيد الإنتاج`)
            : l3(language, 'Lignes disponibles', 'Lines ready', 'الخطوط جاهزة'),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'boms',
        label: l3(language, 'Nomenclatures BOM', 'BOM recipes', 'وصفات التصنيع'),
        state: bomState,
        detail:
          boms.length > 0
            ? l3(language, `${boms.length} gamme(s) active(s)`, `${boms.length} BOM recipe(s)`, `${boms.length} وصفات نشطة`)
            : l3(language, 'Aucune nomenclature créée', 'No BOM recipes yet', 'لا توجد وصفات'),
        onClick: canAccessShop ? () => setScreenAction('shop') : undefined,
      },
    ];

    const isFreshEmpty = orders.length === 0 && boms.length === 0 && materials.length === 0;
    const overallState = resolveHealthVerdict(checks, isFreshEmpty, isOffline);
    const headline = getHealthVerdictHeadline(overallState, language);

    let summary = l3(
      language,
      'Application synchronisée et lignes de production conformes.',
      'App is synced and all factory checks are clear.',
      'التطبيق متزامن وجميع مؤشرات المصنع سليمة.'
    );
    let ctaLabel = l3(language, 'Voir le tableau', 'Open dashboard', 'عرض لوحة التحكم');
    let onCtaClick = () => setScreenAction('dashboard');

    if (overallState === 'setup') {
      summary = l3(
        language,
        'Créez vos premières nomenclatures BOM pour lancer la production.',
        'Add your first BOM recipes to start production tracking.',
        'أضف أول وصفات التصنيع لبدء المتابعة.'
      );
      ctaLabel = l3(language, 'Créer une gamme', 'Open BOMs', 'فتح الوصفات');
      onCtaClick = () => setScreenAction(canAccessShop ? 'shop' : 'scheduler');
    } else if (isOffline) {
      summary = l3(
        language,
        'Hors ligne — les modifications ne sont pas synchronisées.',
        "Offline — changes aren't syncing across devices.",
        'غير متصل — التغييرات لا تُزامن حالياً.'
      );
      ctaLabel = l3(language, 'Ouvrir les OF', 'Open orders', 'فتح الأوامر');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (qcAlerts.length > 0) {
      summary = l3(
        language,
        `${qcAlerts.length} lot(s) en quarantaine ou rebut à arbitrer.`,
        `${qcAlerts.length} quarantined or scrapped batch(es) need review.`,
        `${qcAlerts.length} دفعات محجوزة أو مرفوضة للمراجعة.`
      );
      ctaLabel = l3(language, 'Ouvrir le contrôle QC', 'Review QC', 'مراجعة الجودة');
      onCtaClick = () => setScreenAction('finance');
    } else if (outMaterials.length > 0) {
      summary = l3(
        language,
        `${outMaterials.length} matière(s) première(s) en rupture de stock.`,
        `${outMaterials.length} raw material(s) out of stock.`,
        `${outMaterials.length} مواد أولية نافذة من المخزون.`
      );
      ctaLabel = l3(language, 'Ouvrir le magasin', 'Restock materials', 'فتح المخزن');
      onCtaClick = () => setScreenAction('members');
    } else if (overallState === 'attention') {
      if (lowMaterials.length > 0) {
        summary = l3(
          language,
          `${lowMaterials.length} matière(s) première(s) bientôt sous seuil.`,
          `${lowMaterials.length} raw material(s) running low.`,
          `${lowMaterials.length} مواد أولية مخزونها منخفض.`
        );
        ctaLabel = l3(language, 'Voir les matières', 'Open materials', 'عرض المواد');
        onCtaClick = () => setScreenAction('members');
      } else if (pendingQc.length > 0) {
        summary = l3(
          language,
          `${pendingQc.length} ordre(s) OF en attente de contrôle qualité.`,
          `${pendingQc.length} order(s) waiting for quality inspection.`,
          `${pendingQc.length} أوامر بانتظار فحص الجودة.`
        );
        ctaLabel = l3(language, 'Voir les OF', 'Open orders', 'عرض الأوامر');
        onCtaClick = () => setScreenAction('scheduler');
      } else {
        summary = l3(
          language,
          'Ajoutez une nomenclature BOM pour suivre les rendements.',
          'Create a BOM recipe to track production yields.',
          'أضف وصفة تصنيع لمتابعة المردود.'
        );
        ctaLabel = l3(language, 'Ouvrir les BOM', 'Open BOMs', 'فتح الوصفات');
        onCtaClick = () => setScreenAction('shop');
      }
    }

    const lowMpItems: HomeHealthDropdownItem[] = lowMaterials.map((m) => ({
      id: m.id,
      primary: m.name,
      secondary: `${m.availableStock} / ${m.reorderThreshold} ${m.unit}`,
      trailing:
        m.availableStock <= 0
          ? l3(language, 'Rupture', 'Out', 'نفاد')
          : l3(language, 'Bas', 'Low', 'منخفض'),
      state: m.availableStock <= 0 ? 'unhealthy' : 'attention',
      onClick: () => setScreenAction('members'),
    }));

    const qcAlertItems: HomeHealthDropdownItem[] = qcAlerts.map((q) => ({
      id: q.id,
      primary: `${q.inspectionNumber} · ${q.productName}`,
      secondary: `Lot ${q.batchLotNumber}`,
      trailing: q.verdict,
      state: 'unhealthy',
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
      lowMpItems,
      qcAlertItems,
    };
  }, [
    networkMode,
    isSyncing,
    language,
    qcRecords,
    orders,
    materials,
    boms.length,
    activeOrdersCount,
    canAccessFinance,
    canAccessMembers,
    canAccessScheduler,
    canAccessShop,
  ]);

  const orderRows: HomePreviewRow[] = useMemo(
    () =>
      orders.slice(0, 4).map((o) => ({
        id: o.id,
        primary: `${o.orderNumber} · ${o.productName}`,
        secondary: [`${o.actualQuantityProduced || 0}/${o.targetQuantity}`, o.dueDate].join(' · '),
        trailing: o.status,
        statusTone:
          o.status === 'Completed'
            ? 'positive'
            : o.status === 'QC' || o.status === 'QC_Pending'
            ? 'warning'
            : 'neutral',
      })),
    [orders]
  );

  const bomRows: HomePreviewRow[] = useMemo(
    () =>
      boms.slice(0, 4).map((b) => ({
        id: b.id,
        primary: `${b.bomCode} · ${b.finishedProductName}`,
        secondary: `${b.components.length} comp. · ${b.batchYield} ${b.unit}`,
        trailing: formatMoney(b.estimatedCostDzd, currency),
        statusTone: b.isActive ? 'positive' : 'neutral',
      })),
    [boms, currency]
  );

  const materialRows: HomePreviewRow[] = useMemo(
    () =>
      materials.slice(0, 4).map((m) => ({
        id: m.id,
        primary: m.name,
        secondary: [m.sku, m.warehouseLocation].filter(Boolean).join(' · '),
        trailing: `${m.availableStock} ${m.unit}`,
        statusTone: m.availableStock <= m.reorderThreshold ? 'danger' : 'positive',
      })),
    [materials]
  );

  const qcRows: HomePreviewRow[] = useMemo(
    () =>
      qcRecords.slice(0, 4).map((q) => ({
        id: q.id,
        primary: `${q.inspectionNumber} · ${q.productName}`,
        secondary: [q.orderNumber, `Lot ${q.batchLotNumber}`].join(' · '),
        trailing: `${q.acceptedQuantity}/${q.inspectedQuantity}`,
        statusTone:
          q.verdict === 'Accepted'
            ? 'positive'
            : q.verdict === 'Quarantined' || q.verdict === 'Scrapped'
            ? 'danger'
            : 'warning',
      })),
    [qcRecords]
  );

  const historique = useMemo(
    () =>
      buildManufacturingHistorique({
        language,
        currency,
        branchName,
        role,
        orders,
        qcRecords,
        materials,
        vouchers,
        boms,
      }),
    [language, currency, branchName, role, orders, qcRecords, materials, vouchers, boms]
  );

  // OPERATOR KIOSK ROLE (non-executive)
  if (role === 'operateur') {
    return (
      <HomeShell
        roleKey="operateur"
        quickActions={[
          {
            id: 'mfg-station',
            label: l3(language, 'Poste Machine Tactile', 'Open Machine Station', 'محطة الآلة'),
            icon: <Factory size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'dashboard',
            onClick: () => setScreenAction('dashboard'),
          },
          {
            id: 'mfg-tasks',
            label: l3(language, 'Mes Ordres OF', 'Assigned Orders', 'أوامر التصنيع'),
            icon: <Layers size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'scheduler',
            onClick: () => setScreenAction('scheduler'),
          },
        ]}
        dashboardTarget="dashboard"
        dashboardLabel={l3(language, 'Ouvrir Poste Machine', 'Open Station', 'فتح محطة الآلة')}
        dashboardIcon={<Factory size={18} strokeWidth={1.75} aria-hidden="true" />}
        setupOverrides={{ mfgBomRecipes: boms }}
        testId="home-manufacturing-operateur"
      >
        <HomeHeroRow
          ratio={CATEGORY_HOME_RATIO.manufacturing_production}
          heroChildren={
            <HomeAnchorCard
              eyebrow={l3(language, 'Usine · Ligne active', 'Factory · Shop floor', 'المصنع · الخط النشط')}
              headline={
                activeOrdersCount > 0
                  ? l3(
                      language,
                      `${activeOrdersCount} OF en production`,
                      `${activeOrdersCount} live batch${activeOrdersCount > 1 ? 'es' : ''}`,
                      `${activeOrdersCount} أوامر جارية`
                    )
                  : orders.length > 0
                  ? l3(
                      language,
                      `${orders.length} OF assignés`,
                      `${orders.length} assigned order${orders.length > 1 ? 's' : ''}`,
                      `${orders.length} أوامر مسندة`
                    )
                  : l3(language, 'Poste en veille', 'Station ready', 'المحطة جاهزة')
              }
              summary={l3(
                language,
                `${orders.length} ordre(s) de fabrication assigné(s), ${materials.length} matière(s) première(s) et ${qcRecords.length} contrôle(s) qualité.`,
                `${orders.length} production order(s) assigned, ${materials.length} raw material(s), and ${qcRecords.length} QC check(s).`,
                `${orders.length} أوامر تصنيع، ${materials.length} مواد أولية و${qcRecords.length} فحوصات جودة.`
              )}
              stats={[
                { value: activeOrdersCount, label: l3(language, 'OF actifs', 'Live OFs', 'أوامر جارية') },
                { value: materials.length, label: l3(language, 'Matières', 'Materials', 'المواد') },
                { value: qcRecords.length, label: l3(language, 'Contrôles QC', 'QC checks', 'الجودة') },
              ]}
              targetScreen="dashboard"
            />
          }
          priorityTitle={l3(language, 'Ordres Assignés', 'Assigned Fabrication Orders', 'الأوامر الموكلة')}
          priorityChildren={
            <HomePreviewCard
              config={{
                id: 'mfg-op-orders',
                tone: 'brown',
                title: l3(language, 'Ordres de Fabrication (OF)', 'Production Orders', 'أوامر التصنيع'),
                icon: <Factory size={20} strokeWidth={1.8} aria-hidden="true" />,
                count: orders.length,
                statusHint: mfgHints.ordersHint,
                items: orderRows,
                targetScreen: 'scheduler',
                emptyTitle: l3(language, 'Aucun ordre de fabrication.', 'No orders assigned.', 'لا توجد أوامر.'),
                emptyCtaLabel: l3(language, 'Voir file', 'Open orders', 'عرض الأوامر'),
              }}
            />
          }
        />

        <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

        <HomeOperationalRow title={l3(language, 'Suivi Atelier & Consommation', 'Shop Floor Resources', 'موارد خط الإنتاج')}>
          <HomeKioskCard
            config={{
              id: 'mfg-workstation-kiosk',
              eyebrow: l3(language, 'Ligne active', 'Shop floor live', 'الخط النشط'),
              title: l3(language, 'Chrono Poste & Déclaration Pièces', 'Run Timer & Scrap Declaration', 'تسجيل الإنتاج والقطع التالفة'),
              ctaLabel: l3(language, 'Ouvrir la Station', 'Launch Workstation', 'فتح محطة العمل'),
              icon: <Factory size={20} strokeWidth={1.8} aria-hidden="true" />,
              metricValue: activeOrdersCount,
              metricLabel: l3(language, 'OF actifs', 'Live OFs', 'أوامر جارية'),
              statusHint: { value: String(orders.length), label: l3(language, 'assignés', 'assigned', 'مسندة') },
              items: orderRows.slice(0, 3),
              targetScreen: 'dashboard',
            }}
          />
          <HomePreviewCard
            config={{
              id: 'mfg-op-materials',
              tone: 'terracotta',
              title: l3(language, 'Matières & Bons BSM', 'Assigned Raw Materials', 'المواد الأولية'),
              icon: <Boxes size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: materials.length,
              statusHint: mfgHints.materialsHint,
              items: materialRows,
              targetScreen: 'scheduler',
              emptyTitle: l3(language, 'Aucune matière listée.', 'No raw materials listed.', 'لا توجد مواد.'),
              emptyCtaLabel: l3(language, 'Voir magasin', 'Open depot', 'فتح المخزن'),
            }}
          />
          <HomePreviewCard
            config={{
              id: 'mfg-op-qc',
              tone: 'sage',
              title: l3(language, 'Contrôles & Conformité Lots', 'Batch Quality Checks', 'فحوصات المطابقة'),
              icon: <ShieldCheck size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: qcRecords.length,
              statusHint: mfgHints.qcHint,
              items: qcRows,
              targetScreen: 'dashboard',
              emptyTitle: l3(language, 'Aucun contrôle enregistré.', 'No QC inspections yet.', 'لا توجد فحوصات.'),
              emptyCtaLabel: l3(language, 'Voir QC', 'Open QC', 'فتح الجودة'),
            }}
          />
        </HomeOperationalRow>
      </HomeShell>
    );
  }

  const isStorekeeper = role === 'magasinier';
  const isQuality = role === 'qualite';

  const quickActions: HomeQuickAction[] = [
    ...(!isStorekeeper
      ? [
          {
            id: 'mfg-of',
            label: l3(language, 'Ordres de Fabrication (OF)', 'Production Orders', 'أوامر التصنيع'),
            icon: <Factory size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'scheduler' as const,
            onClick: () => setScreenAction('scheduler'),
          },
        ]
      : []),
    ...(!isQuality
      ? [
          {
            id: 'mfg-materials',
            label: l3(language, 'Matières Premières & BSM', 'Raw Materials', 'المواد الأولية'),
            icon: <Boxes size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'members' as const,
            onClick: () => setScreenAction('members'),
          },
        ]
      : []),
    ...(role !== 'magasinier'
      ? [
          {
            id: 'mfg-qc',
            label: l3(language, 'Contrôle Qualité & Lots', 'Quality Control', 'مراقبة الجودة'),
            icon: <ShieldCheck size={16} strokeWidth={1.75} aria-hidden="true" />,
            targetScreen: 'finance' as const,
            onClick: () => setScreenAction('finance'),
          },
        ]
      : []),
  ];

  const priorityCardNode = (
    <HomePreviewCard
      config={{
        id: 'mfg-boms',
        tone: 'brown',
        title: isQuality
          ? l3(language, 'Lots en Quarantaine', 'Quarantined & Alert Batches', 'الدفعات المحجوزة')
          : l3(language, 'Nomenclatures (BOM)', 'Recipes & BOMs', 'وصفات التصنيع'),
        icon: isQuality ? <AlertTriangle size={20} strokeWidth={1.8} aria-hidden="true" /> : <Layers size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: isQuality ? qcRecords.length : boms.length,
        statusHint: isQuality ? mfgHints.qcHint : mfgHints.bomHint,
        items: isQuality ? qcRows : bomRows,
        targetScreen: isQuality ? 'finance' : 'shop',
        emptyTitle: l3(language, 'Aucune fiche enregistrée.', 'No entries yet.', 'لا توجد بيانات.'),
        emptyCtaLabel: l3(language, 'Ouvrir module', 'Open module', 'فتح القسم'),
      }}
    />
  );

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget="dashboard"
      dashboardIcon={<BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />}
      setupOverrides={{ mfgBomRecipes: boms }}
      testId={`home-manufacturing-${role}`}
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.manufacturing_production}
        heroChildren={
          <HomeHealthCard
            state={mfgHealth.state}
            headline={mfgHealth.headline}
            summary={mfgHealth.summary}
            appStatusLabel={mfgHealth.appStatusLabel}
            ctaLabel={mfgHealth.ctaLabel}
            onCtaClick={mfgHealth.onCtaClick}
            checks={mfgHealth.checks}
            stats={[
              {
                id: 'active-of',
                value: activeOrdersCount,
                label: l3(language, 'OF actifs', 'Active OFs', 'أوامر نشطة'),
                onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
              },
              {
                id: 'low-mp',
                value: lowMaterialsCount,
                label: l3(language, 'Alertes MP', 'Low stock', 'نقص مواد'),
                dropdownTitle: l3(language, 'Matières sous seuil', 'Low raw materials', 'مواد منخفضة'),
                dropdownItems: mfgHealth.lowMpItems,
                dropdownEmptyLabel: l3(language, 'Toutes les matières sont disponibles.', 'All materials stocked.', 'كل المواد متوفرة.'),
                dropdownFooterLabel: canAccessMembers ? l3(language, 'Ouvrir le magasin', 'Open materials', 'فتح المخزن') : undefined,
                onDropdownFooterClick: canAccessMembers ? () => setScreenAction('members') : undefined,
              },
              {
                id: 'qc-alerts',
                value: mfgHealth.qcAlertItems.length,
                label: l3(language, 'Alertes QC', 'QC alerts', 'تنبيهات الجودة'),
                dropdownTitle: l3(language, 'Lots non conformes', 'Alert batches', 'دفعات محجوزة'),
                dropdownItems: mfgHealth.qcAlertItems,
                dropdownEmptyLabel: l3(language, 'Tous les lots sont conformes.', 'All batches compliant.', 'كل الدفعات مطابقة.'),
                dropdownFooterLabel: canAccessFinance ? l3(language, 'Ouvrir QC', 'Open QC', 'فتح الجودة') : undefined,
                onDropdownFooterClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
              },
            ]}
          />
        }
        priorityTitle={
          isQuality
            ? l3(language, 'Lots & Arbitrages Qualité', 'Quarantined & QC Lots', 'الدفعات ومراقبة الجودة')
            : l3(language, 'Nomenclatures Actives (BOM)', 'Active Recipes & BOMs', 'وصفات التصنيع النشطة')
        }
        priorityChildren={priorityCardNode}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces Atelier & Stock', 'Factory Spaces', 'أقسام المصنع')}
        displacedPriorityCard={priorityCardNode}
      >
        {!isStorekeeper && canAccessScheduler && (
          <HomePreviewCard
            config={{
              id: 'mfg-orders',
              tone: 'terracotta',
              title: l3(language, 'Ordres de Fabrication (OF)', 'Production Orders', 'أوامر التصنيع'),
              icon: <Factory size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: orders.length,
              statusHint: mfgHints.ordersHint,
              items: orderRows,
              targetScreen: 'scheduler',
              emptyTitle: l3(language, 'Aucun OF planifié.', 'No production orders.', 'لا توجد أوامر تصنيع.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Lancer un OF', 'Create order', 'إنشاء أمر') : undefined,
            }}
          />
        )}

        {!isQuality && canAccessMembers && (
          <HomePreviewCard
            config={{
              id: 'mfg-materials',
              tone: 'lavender',
              title: l3(language, 'Matières Premières & BSM', 'Raw Materials & Issues', 'المواد الأولية والمخزن'),
              icon: <Boxes size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: materials.length,
              countLabel: `${lowMaterialsCount} ${l3(language, 'alertes', 'alerts', 'تنبيهات')}`,
              statusHint: mfgHints.materialsHint,
              items: materialRows,
              targetScreen: 'members',
              emptyTitle: l3(language, 'Magasin matières vide.', 'No raw materials yet.', 'لا توجد مواد أولية.'),
              emptyCtaLabel: l3(language, 'Ouvrir magasin', 'Open depot', 'فتح المخزن'),
            }}
          />
        )}

        {!isStorekeeper && !isQuality && canAccessShop && (
          <HomePreviewCard
            config={{
              id: 'mfg-bom-card',
              tone: 'brown',
              title: l3(language, 'Recettes & Gammes BOM', 'Bills of Materials', 'المقايييس والوصفات'),
              icon: <Layers size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: boms.length,
              statusHint: mfgHints.bomHint,
              items: bomRows,
              targetScreen: 'shop',
              emptyTitle: l3(language, 'Aucune nomenclature.', 'No BOMs created.', 'لا توجد وصفات.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Créer BOM', 'Open BOMs', 'فتح الوصفات') : undefined,
            }}
          />
        )}

        {!isStorekeeper && canAccessFinance && (
          <HomePreviewCard
            config={{
              id: 'mfg-qc',
              tone: 'sage',
              title: l3(language, 'Contrôle Qualité & Certificats', 'Quality Control & Metrology', 'مراقبة الجودة'),
              icon: <ShieldCheck size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: qcRecords.length,
              statusHint: mfgHints.qcHint,
              items: qcRows,
              targetScreen: 'finance',
              emptyTitle: l3(language, 'Aucun contrôle enregistré.', 'No QC inspections yet.', 'لا توجد فحوصات.'),
              emptyCtaLabel: l3(language, 'Ouvrir QC', 'Open QC', 'فتح الجودة'),
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};
