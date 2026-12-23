import React, { useMemo } from 'react';
import {
  Users,
  Calendar,
  ShoppingBag,
  ClipboardList,
  CreditCard,
  History,
  UserPlus,
  Scissors,
  Clock,
  GraduationCap,
  Award,
  Boxes,
  Wallet,
  UserCheck,
  Receipt,
  BarChart3,
  Plus,
} from 'lucide-react';
import {
  useAtriumSelector,
  shallowEqualObjects,
  selectCurrentBranchFromState,
  selectCurrentBusinessConfigFromState,
  selectCurrentMembersFromState,
  selectCurrentLeadsFromState,
  selectCurrentProductsFromState,
  selectCurrentStaffFromState,
  selectCurrentSalesFromState,
  selectCurrentScheduleFromState,
  selectCurrentAppointmentsFromState,
  selectCurrentServicesFromState,
  selectCurrentParkedOrdersFromState,
  selectCurrentMemberCheckInsFromState,
  selectCurrentEduStudentsFromState,
  selectCurrentEduCohortsFromState,
  selectCurrentEduSessionsFromState,
  selectCurrentEduAdmissionsFromState,
  selectCurrentEduEnrollmentsFromState,
  setScreenAction,
  selectMemberAction,
  openWebsiteInboxAction,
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
  HomePreviewRow,
  HomeQuickAction,
  CATEGORY_HOME_RATIO,
  l3,
  isSameLocalDay,
  formatRelativeTime,
  formatNextSlotHint,
  sumTodayAmounts,
  buildAppSyncCheck,
  resolveHealthVerdict,
} from '../../common/home';
import type {
  HomeHealthCheckItem,
  HomeHealthDropdownItem,
  HomeHealthState,
  HomeRowStatusHint,
} from '../../common/home';
import {
  buildAppointmentHistorique,
  buildEducationHistorique,
  buildMembershipHistorique,
  buildPosHistorique,
} from './homeActivityAdapters';

export interface HomeViewProps {
  onAddMember?: () => void;
  onOpenVoucherModal?: () => void;
  onAddLead?: () => void;
}

const DAY_NAMES_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_NAMES_FR = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const DAY_NAMES_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

// ============================================================================
// 1. MEMBERSHIP & CLUBS (membership_session) — 4-Row Bento Home
// ============================================================================
export const MembershipHomeView: React.FC<HomeViewProps> = ({
  onAddMember,
  onAddLead,
}) => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessMembers = useCanAccessScreen('members');
  const canAccessKiosk = useCanAccessScreen('kiosk');
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessWebsite = useCanAccessScreen('website');
  const canAccessShop = useCanAccessScreen('shop');
  const canAccessHistory = useCanAccessScreen('history');
  const canAccessDashboard = useCanAccessScreen('dashboard');
  const {
    role,
    currency,
    passExpiryWarningDays,
    branchName,
    members,
    leads,
    schedule,
    products,
    staff,
    checkIns,
    sales,
    networkMode,
    isSyncing,
  } = useAtriumSelector(
    (s) => {
      const cfg = selectCurrentBusinessConfigFromState(s);
      return {
        role: s.activeMembershipRole || 'owner',
        currency: cfg.currency || 'DZD',
        passExpiryWarningDays: Math.max(1, cfg.categorySettings?.passExpiryWarningDays ?? 5),
        branchName: selectCurrentBranchFromState(s)?.name || 'Club',
        members: selectCurrentMembersFromState(s),
        leads: selectCurrentLeadsFromState(s),
        schedule: selectCurrentScheduleFromState(s),
        products: selectCurrentProductsFromState(s),
        staff: selectCurrentStaffFromState(s),
        checkIns: selectCurrentMemberCheckInsFromState(s),
        sales: selectCurrentSalesFromState(s),
        networkMode: s.networkMode || 'online',
        isSyncing: Boolean(s.isSyncing),
      };
    },
    shallowEqualObjects
  );
  const canMutateClub = !isReadOnlyAuditor && role !== 'coach' && role !== 'hq_auditor';

  const isMemberExpiringSoon = (m: (typeof members)[number]) => {
    if (m.status !== 'Active' || !m.expirationDate) return false;
    const diffMs = new Date(m.expirationDate).getTime() - Date.now();
    return diffMs >= 0 && diffMs <= passExpiryWarningDays * 86400000;
  };

  const activeCount = useMemo(
    () => members.filter((m) => m.status === 'Active').length,
    [members]
  );
  const expiringCount = useMemo(
    () => members.filter((m) => isMemberExpiringSoon(m) || m.status === 'Expired').length,
    [members, passExpiryWarningDays]
  );
  const pendingLeadsCount = useMemo(
    () => leads.filter((l) => l.status === 'Pending').length,
    [leads]
  );

  const nextExpiringMember = useMemo(() => {
    const now = Date.now();
    const upcoming = members
      .filter((m) => m.status === 'Active' && m.expirationDate)
      .map((m) => ({
        name: m.fullName,
        daysLeft: Math.ceil((new Date(m.expirationDate!).getTime() - now) / 86400000),
      }))
      .filter((x) => Number.isFinite(x.daysLeft) && x.daysLeft >= 0)
      .sort((a, b) => a.daysLeft - b.daysLeft);
    return upcoming[0] || null;
  }, [members]);

  const membershipHealth = useMemo(() => {
    const now = Date.now();
    const openMember = (memberId: string) => {
      selectMemberAction(memberId);
      setScreenAction('members');
    };

    const expiredMembers = members.filter((m) => m.status === 'Expired');
    const expiringSoonMembers = members
      .filter((m) => m.status === 'Active' && m.expirationDate)
      .map((m) => ({
        member: m,
        daysLeft: Math.ceil((new Date(m.expirationDate!).getTime() - now) / 86400000),
      }))
      .filter((x) => Number.isFinite(x.daysLeft) && x.daysLeft >= 0 && x.daysLeft <= passExpiryWarningDays)
      .sort((a, b) => a.daysLeft - b.daysLeft);

    const blockedCheckIns = checkIns.filter(
      (ci) => ci.accessStatus !== 'Granted' && ci.accessStatus !== 'Warning_Expiring'
    );
    const warningCheckIns = checkIns.filter(
      (ci) => ci.accessStatus === 'Warning_Expiring'
    );

    const pendingLeads = leads.filter((l) => l.status === 'Pending');
    const outOfStockProducts = products.filter((p) => p.stockQuantity <= 0);
    const lowStockProducts = products.filter(
      (p) => p.stockQuantity > 0 && p.stockQuantity <= p.reorderLevel
    );
    const fullClasses = schedule.filter((ev) => ev.capacity > 0 && ev.enrolledCount >= ev.capacity);

    // Build sorted Members at Risk dropdown list (blocked -> expired -> expiring soon)
    const seenIds = new Set<string>();
    const atRiskItems: HomeHealthDropdownItem[] = [];

    for (const ci of blockedCheckIns) {
      const matched = members.find(
        (m) => m.id === ci.memberId || m.fullName.toLowerCase() === ci.memberName.toLowerCase()
      );
      const key = matched ? matched.id : `ci-${ci.id}`;
      if (seenIds.has(key)) continue;
      seenIds.add(key);
      atRiskItems.push({
        id: key,
        primary: matched?.fullName || ci.memberName,
        secondary: [
          ci.planName || matched?.membershipPlanName,
          ci.timestamp?.slice(11, 16),
        ]
          .filter(Boolean)
          .join(' · '),
        trailing: l3(language, 'Bloqué', 'Blocked', 'محظور'),
        state: 'unhealthy',
        onClick: () => {
          if (matched) {
            openMember(matched.id);
          } else {
            setScreenAction('history');
          }
        },
      });
    }

    for (const m of expiredMembers) {
      if (seenIds.has(m.id)) continue;
      seenIds.add(m.id);
      atRiskItems.push({
        id: m.id,
        primary: m.fullName,
        secondary: [m.membershipPlanName, m.expirationDate?.slice(0, 10)]
          .filter(Boolean)
          .join(' · '),
        trailing: l3(language, 'Expiré', 'Expired', 'منتهي'),
        state: 'unhealthy',
        onClick: () => openMember(m.id),
      });
    }

    for (const { member: m, daysLeft } of expiringSoonMembers) {
      if (seenIds.has(m.id)) continue;
      seenIds.add(m.id);
      atRiskItems.push({
        id: m.id,
        primary: m.fullName,
        secondary: [m.membershipPlanName, m.expirationDate?.slice(0, 10)]
          .filter(Boolean)
          .join(' · '),
        trailing:
          daysLeft === 0
            ? l3(language, "Aujourd'hui", 'Today', 'اليوم')
            : l3(language, `Dans ${daysLeft} j`, `${daysLeft}d left`, `${daysLeft} يوم`),
        state: 'attention',
        onClick: () => openMember(m.id),
      });
    }

    const pendingLeadItems: HomeHealthDropdownItem[] = pendingLeads.map((l) => ({
      id: l.id,
      primary: l.fullName,
      secondary: [l.preferredPlanName || l.source, l.phoneNumber].filter(Boolean).join(' · '),
      trailing: l3(language, 'En attente', 'Pending', 'منتظر'),
      state: pendingLeads.length >= 5 ? 'unhealthy' : 'attention',
      onClick: () => openWebsiteInboxAction('inquiries'),
    }));

    // 1. App Sync check
    const isOffline = networkMode === 'offline';
    const appState: HomeHealthState = isOffline
      ? 'unhealthy'
      : isSyncing
      ? 'attention'
      : 'healthy';
    const appStatusLabel = isOffline
      ? l3(language, 'Hors ligne', 'Offline', 'غير متصل')
      : isSyncing
      ? l3(language, 'Synchro…', 'Syncing…', 'مزامنة…')
      : l3(language, 'Synchronisé', 'Synced', 'متزامن');

    // 2. Renewals check
    const expiredRatio = members.length > 0 ? expiredMembers.length / members.length : 0;
    const renewalsState: HomeHealthState =
      (members.length > 0 && activeCount === 0) || expiredRatio >= 0.15
        ? 'unhealthy'
        : expiredMembers.length > 0 || expiringSoonMembers.length > 0
        ? 'attention'
        : 'healthy';

    // 3. Inquiries check
    const inquiriesState: HomeHealthState =
      pendingLeads.length >= 5
        ? 'unhealthy'
        : pendingLeads.length > 0
        ? 'attention'
        : 'healthy';

    // 4. Check-in alerts check
    const checkInState: HomeHealthState =
      blockedCheckIns.length > 0
        ? 'unhealthy'
        : warningCheckIns.length > 0
        ? 'attention'
        : 'healthy';

    // 5. Shop & Schedule check
    const opsState: HomeHealthState =
      outOfStockProducts.length > 0
        ? 'unhealthy'
        : lowStockProducts.length > 0 || fullClasses.length > 0
        ? 'attention'
        : 'healthy';

    const checks: HomeHealthCheckItem[] = [
      {
        id: 'app-sync',
        label: l3(language, 'Application & synchro', 'App sync', 'مزامنة التطبيق'),
        state: appState,
        detail: isOffline
          ? l3(language, 'Connexion perdue', 'Changes not syncing', 'التغييرات لا تُزامن')
          : isSyncing
          ? l3(language, 'Synchronisation en cours', 'Sync in progress', 'جارٍ المزامنة')
          : l3(language, 'En ligne et synchronisé', 'Online and synced', 'متصل ومتزامن'),
      },
      {
        id: 'renewals',
        label: l3(language, 'Abonnements & renouvellements', 'Renewals', 'التجديدات'),
        state: renewalsState,
        detail:
          expiredMembers.length > 0 || expiringSoonMembers.length > 0
            ? l3(
                language,
                `${expiredMembers.length} expiré(s) · ${expiringSoonMembers.length} proche(s)`,
                `${expiredMembers.length} expired · ${expiringSoonMembers.length} expiring`,
                `${expiredMembers.length} منتهٍ · ${expiringSoonMembers.length} قريب الانتهاء`
              )
            : l3(language, 'Tous les abonnements actifs', 'All passes active', 'كل الاشتراكات نشطة'),
        onClick: canAccessMembers ? () => setScreenAction('members') : undefined,
      },
      {
        id: 'inquiries',
        label: l3(language, 'Demandes & prospects', 'Inquiries', 'طلبات التسجيل'),
        state: inquiriesState,
        detail:
          pendingLeads.length > 0
            ? l3(
                language,
                `${pendingLeads.length} demande(s) en attente`,
                `${pendingLeads.length} pending review`,
                `${pendingLeads.length} طلبات منتظرة`
              )
            : l3(language, 'Aucun retard', 'No backlog', 'لا توجد طلبات متأخرة'),
        onClick: canAccessWebsite ? () => openWebsiteInboxAction('inquiries') : undefined,
      },
      {
        id: 'checkins',
        label: l3(language, 'Contrôle d’accès', 'Check-in alerts', 'تنبيهات الدخول'),
        state: checkInState,
        detail:
          blockedCheckIns.length > 0
            ? l3(
                language,
                `${blockedCheckIns.length} passage(s) bloqué(s)`,
                `${blockedCheckIns.length} blocked check-in(s)`,
                `${blockedCheckIns.length} عمليات دخول محظورة`
              )
            : warningCheckIns.length > 0
            ? l3(
                language,
                `${warningCheckIns.length} alerte(s) d’échéance`,
                `${warningCheckIns.length} expiring warning(s)`,
                `${warningCheckIns.length} تنبيهات انتهاء`
              )
            : l3(language, 'Passages fluides', 'All check-ins granted', 'كل عمليات الدخول سليمة'),
        onClick: canAccessHistory ? () => setScreenAction('history') : undefined,
      },
      {
        id: 'shop-schedule',
        label: l3(language, 'Boutique & planning', 'Shop & schedule', 'المتجر والجدول'),
        state: opsState,
        detail:
          outOfStockProducts.length > 0
            ? l3(
                language,
                `${outOfStockProducts.length} rupture(s) de stock`,
                `${outOfStockProducts.length} out of stock`,
                `${outOfStockProducts.length} منتجات نافذة`
              )
            : lowStockProducts.length > 0 || fullClasses.length > 0
            ? l3(
                language,
                `${lowStockProducts.length} stock faible · ${fullClasses.length} séance(s) complète(s)`,
                `${lowStockProducts.length} low stock · ${fullClasses.length} full class(es)`,
                `${lowStockProducts.length} مخزون منخفض · ${fullClasses.length} حصص ممتلئة`
              )
            : l3(language, 'Stock et capacités ok', 'Stock and capacity clear', 'المخزون والحصص جيدة'),
        onClick: canAccessShop ? () => setScreenAction('shop') : undefined,
      },
    ];

    const isFreshEmptyClub =
      members.length === 0 && pendingLeads.length === 0 && checkIns.length === 0 && !isOffline;
    const hasUnhealthy = checks.some((c) => c.state === 'unhealthy');
    const hasAttention = checks.some((c) => c.state === 'attention');

    const overallState: HomeHealthState = isFreshEmptyClub
      ? 'setup'
      : hasUnhealthy
      ? 'unhealthy'
      : hasAttention
      ? 'attention'
      : 'healthy';

    // Pick single highest-priority verdict summary & CTA
    let headline = l3(language, 'En bonne santé', 'Healthy', 'حالة ممتازة');
    let summary = l3(
      language,
      'Application synchronisée et activité du club au vert.',
      'App is synced and all club checks are clear.',
      'التطبيق متزامن وجميع مؤشرات النادي سليمة.'
    );
    let ctaLabel = l3(language, 'Voir le tableau', 'Open dashboard', 'عرض لوحة التحكم');
    let onCtaClick = () => setScreenAction(canAccessDashboard ? 'dashboard' : 'members');

    if (overallState === 'setup') {
      headline = l3(language, 'Prêt à démarrer', 'Ready to start', 'جاهز للبدء');
      summary = l3(
        language,
        'Ajoutez vos premiers adhérents pour activer le suivi santé.',
        'Add your first members to activate live health checks.',
        'أضف أول الأعضاء لتفعيل فحص سلامة النادي.'
      );
      ctaLabel = canMutateClub
        ? l3(language, 'Ajouter un adhérent', 'Add member', 'إضافة عضو')
        : l3(language, 'Voir les adhérents', 'Open members', 'عرض الأعضاء');
      onCtaClick = () => {
        if (canMutateClub && onAddMember) {
          onAddMember();
        } else {
          setScreenAction('members');
        }
      };
    } else if (isOffline) {
      headline = l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
      summary = l3(
        language,
        'Hors ligne — les modifications ne sont pas synchronisées.',
        "Offline — changes aren't syncing across devices.",
        'غير متصل — التغييرات لا تُزامن حالياً.'
      );
      ctaLabel = l3(language, 'Ouvrir historique', 'Review history', 'عرض السجل');
      onCtaClick = () => setScreenAction('history');
    } else if (blockedCheckIns.length > 0) {
      headline = l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
      summary = l3(
        language,
        `${blockedCheckIns.length} passage(s) bloqué(s) à l’entrée.`,
        `${blockedCheckIns.length} blocked check-in alert(s) detected.`,
        `تم رصد ${blockedCheckIns.length} عمليات دخول محظورة.`
      );
      ctaLabel = l3(language, 'Vérifier les accès', 'Review alerts', 'مراجعة التنبيهات');
      onCtaClick = () => setScreenAction('history');
    } else if (renewalsState === 'unhealthy') {
      headline = l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
      summary = l3(
        language,
        `${expiredMembers.length} abonnement(s) expiré(s) à régulariser.`,
        `${expiredMembers.length} expired pass(es) need renewal now.`,
        `${expiredMembers.length} اشتراكات منتهية تحتاج تجديداً.`
      );
      ctaLabel = l3(language, 'Gérer les renouvellements', 'Review renewals', 'مراجعة التجديدات');
      onCtaClick = () => setScreenAction('members');
    } else if (outOfStockProducts.length > 0) {
      headline = l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
      summary = l3(
        language,
        `${outOfStockProducts.length} produit(s) en rupture de stock.`,
        `${outOfStockProducts.length} shop item(s) out of stock.`,
        `${outOfStockProducts.length} منتجات نافذة من المتجر.`
      );
      ctaLabel = l3(language, 'Ouvrir boutique', 'Restock items', 'تحديث المخزون');
      onCtaClick = () => setScreenAction('shop');
    } else if (pendingLeads.length >= 5) {
      headline = l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
      summary = l3(
        language,
        `${pendingLeads.length} demandes d’inscription s’accumulent.`,
        `${pendingLeads.length} pending inquiries are piling up.`,
        `${pendingLeads.length} طلبات تسجيل بانتظار المراجعة.`
      );
      ctaLabel = l3(language, 'Traiter les demandes', 'Open inquiries', 'فتح الطلبات');
      onCtaClick = () => openWebsiteInboxAction('inquiries');
    } else if (overallState === 'attention') {
      headline = l3(language, 'À surveiller', 'Needs attention', 'يحتاج متابعة');
      if (expiringSoonMembers.length > 0 || expiredMembers.length > 0) {
        const totalRenewals = expiredMembers.length + expiringSoonMembers.length;
        summary = l3(
          language,
          `${totalRenewals} abonnement(s) à surveiller sous ${passExpiryWarningDays} j.`,
          `${totalRenewals} pass(es) expiring within ${passExpiryWarningDays} days.`,
          `${totalRenewals} اشتراكات تنتهي خلال ${passExpiryWarningDays} أيام.`
        );
        ctaLabel = l3(language, 'Voir les adhérents', 'Review renewals', 'مراجعة التجديدات');
        onCtaClick = () => setScreenAction('members');
      } else if (pendingLeads.length > 0) {
        summary = l3(
          language,
          `${pendingLeads.length} demande(s) d’inscription en attente.`,
          `${pendingLeads.length} inquiry(s) waiting for approval.`,
          `${pendingLeads.length} طلبات تسجيل منتظرة.`
        );
        ctaLabel = l3(language, 'Voir les demandes', 'Open inquiries', 'فتح الطلبات');
        onCtaClick = () => openWebsiteInboxAction('inquiries');
      } else if (lowStockProducts.length > 0) {
        summary = l3(
          language,
          `${lowStockProducts.length} article(s) bientôt en rupture.`,
          `${lowStockProducts.length} shop item(s) running low.`,
          `${lowStockProducts.length} منتجات مخزونها منخفض.`
        );
        ctaLabel = l3(language, 'Ouvrir boutique', 'Open shop', 'فتح المتجر');
        onCtaClick = () => setScreenAction('shop');
      } else if (fullClasses.length > 0) {
        summary = l3(
          language,
          `${fullClasses.length} séance(s) ont atteint leur capacité maximale.`,
          `${fullClasses.length} scheduled class(es) at full capacity.`,
          `${fullClasses.length} حصص وصلت للسعة القصوى.`
        );
        ctaLabel = l3(language, 'Voir le planning', 'Open schedule', 'عرض الجدول');
        onCtaClick = () => setScreenAction('scheduler');
      }
    }

    return {
      state: overallState,
      headline,
      summary,
      appStatusLabel,
      ctaLabel,
      onCtaClick,
      checks,
      atRiskItems,
      pendingLeadItems,
      activeCountLabel: `${activeCount}/${members.length}`,
    };
  }, [
    members,
    leads,
    checkIns,
    products,
    schedule,
    activeCount,
    passExpiryWarningDays,
    networkMode,
    isSyncing,
    language,
    canAccessMembers,
    canAccessWebsite,
    canAccessHistory,
    canAccessShop,
    canAccessDashboard,
    canMutateClub,
    onAddMember,
  ]);

  const memberRows: HomePreviewRow[] = useMemo(() => {
    const getPriorityKey = (m: (typeof members)[number]) =>
      isMemberExpiringSoon(m) ? 0 : m.status === 'Active' ? 1 : m.status === 'Expired' ? 2 : 3;
    const prioritized = [...members].sort((a, b) => getPriorityKey(a) - getPriorityKey(b));
    return prioritized.slice(0, 4).map((m) => {
      const expiringSoon = isMemberExpiringSoon(m);
      return {
        id: m.id,
        primary: m.fullName,
        secondary: [m.membershipPlanName || l3(language, 'Abonnement', 'Plan', 'اشتراك'), m.expirationDate?.slice(0, 10)]
          .filter(Boolean)
          .join(' · '),
        trailing: expiringSoon
          ? l3(language, 'À renouveler', 'Expiring', 'قريب الانتهاء')
          : m.status === 'Active'
          ? l3(language, 'Actif', 'Active', 'نشط')
          : l3(language, 'Expiré', 'Expired', 'منتهي'),
        statusTone: expiringSoon ? 'warning' : m.status === 'Active' ? 'positive' : 'danger',
      };
    });
  }, [members, language, passExpiryWarningDays]);

  const leadRows: HomePreviewRow[] = useMemo(
    () =>
      leads.slice(0, 4).map((l) => ({
        id: l.id,
        primary: l.fullName,
        secondary: [l.preferredPlanName || l.source, l.phoneNumber].filter(Boolean).join(' · '),
        trailing:
          l.status === 'Pending'
            ? l3(language, 'En attente', 'Pending', 'قيد الانتظار')
            : l.status === 'Approved'
            ? l3(language, 'Approuvé', 'Approved', 'مقبول')
            : l3(language, 'Refusé', 'Declined', 'مرفوض'),
        statusTone: l.status === 'Pending' ? 'warning' : l.status === 'Approved' ? 'positive' : 'danger',
      })),
    [leads, language]
  );

  const dayNames = language === 'ar' ? DAY_NAMES_AR : language === 'fr' ? DAY_NAMES_FR : DAY_NAMES_EN;

  const scheduleRows: HomePreviewRow[] = useMemo(
    () =>
      schedule.slice(0, 3).map((ev) => ({
        id: ev.id,
        primary: ev.title,
        secondary: [ev.trainerOrStaff, dayNames[ev.dayOfWeek] || '', ev.roomOrArea]
          .filter(Boolean)
          .join(' · '),
        trailing: `${ev.startTime} (${ev.enrolledCount}/${ev.capacity})`,
        statusTone: ev.enrolledCount >= ev.capacity ? 'warning' : 'positive',
      })),
    [schedule, dayNames]
  );

  const shopRows: HomePreviewRow[] = useMemo(
    () =>
      products.slice(0, 3).map((p) => {
        const unitPrice = typeof p.price === 'number' ? p.price : p.price?.amount || 0;
        const unitCurrency = typeof p.price === 'number' ? currency : p.price?.currency || currency;
        return {
          id: p.id,
          primary: p.name,
          secondary: [p.category, `${p.stockQuantity} ${l3(language, 'en stock', 'in stock', 'في المخزن')}`]
            .filter(Boolean)
            .join(' · '),
          trailing: formatMoney(unitPrice, unitCurrency),
          statusTone: p.stockQuantity <= p.reorderLevel ? 'warning' : 'neutral',
        };
      }),
    [products, currency, language]
  );

  const staffRows: HomePreviewRow[] = useMemo(
    () =>
      staff.slice(0, 3).map((st) => ({
        id: st.id,
        primary: st.fullName,
        secondary: st.role,
        trailing: st.isClockedInToday
          ? l3(language, 'En poste', 'On shift', 'في الخدمة')
          : l3(language, 'Hors poste', 'Off shift', 'خارج الخدمة'),
        statusTone: st.isClockedInToday ? 'positive' : 'neutral',
      })),
    [staff, language]
  );

  const checkInRows: HomePreviewRow[] = useMemo(
    () =>
      checkIns.slice(0, 3).map((ci) => ({
        id: ci.id,
        primary: ci.memberName,
        secondary: [ci.planName, ci.timestamp?.slice(11, 16)].filter(Boolean).join(' · '),
        trailing:
          ci.accessStatus === 'Granted'
            ? l3(language, 'Autorisé', 'Granted', 'مسموح')
            : ci.accessStatus === 'Warning_Expiring'
            ? l3(language, 'Expire bientôt', 'Expiring', 'ينتهي قريباً')
            : l3(language, 'Alerte', 'Alert', 'تنبيه'),
        statusTone:
          ci.accessStatus === 'Granted'
            ? 'positive'
            : ci.accessStatus === 'Warning_Expiring'
            ? 'warning'
            : 'danger',
      })),
    [checkIns, language]
  );

  const historique = useMemo(
    () =>
      buildMembershipHistorique({
        language,
        currency,
        branchName,
        role,
        checkIns,
        leads,
        sales,
        schedule,
        members,
      }),
    [language, currency, branchName, role, checkIns, leads, sales, schedule, members]
  );

  const workspaceStatusHints = useMemo(() => {
    const now = new Date();
    const nowMs = now.getTime();
    const nowDay = now.getDay();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const locale = language === 'ar' ? 'ar-DZ' : language === 'fr' ? 'fr-FR' : 'en-US';

    const parseTimeToMin = (t?: string): number | null => {
      if (!t) return null;
      const parts = t.trim().split(':');
      if (parts.length < 2) return null;
      const h = Number(parts[0]);
      const m = Number(parts[1]);
      if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
      return h * 60 + m;
    };

    const isSameLocalDay = (d: Date, ref: Date) =>
      d.getFullYear() === ref.getFullYear() &&
      d.getMonth() === ref.getMonth() &&
      d.getDate() === ref.getDate();

    const formatRelativeTime = (iso?: string, prefixLast = false): string | null => {
      if (!iso) return null;
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return null;
      const diffMin = Math.floor((nowMs - d.getTime()) / 60000);
      if (diffMin >= 0 && diffMin < 1) {
        return l3(language, "À l'instant", 'Just now', 'الآن');
      }
      if (diffMin >= 1 && diffMin < 60) {
        return l3(language, `Il y a ${diffMin} min`, `${diffMin}m ago`, `منذ ${diffMin} د`);
      }
      if (isSameLocalDay(d, now)) {
        const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        return prefixLast
          ? l3(language, `Dernier · ${hhmm}`, `Last · ${hhmm}`, `آخر دخول · ${hhmm}`)
          : hhmm;
      }
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      if (isSameLocalDay(d, yesterday)) {
        return prefixLast
          ? l3(language, 'Dernier hier', 'Last yesterday', 'آخر دخول أمس')
          : l3(language, 'Hier', 'Yesterday', 'أمس');
      }
      const diffDays = Math.floor((nowMs - d.getTime()) / 86400000);
      if (diffDays >= 1 && diffDays < 7) {
        return l3(language, `Il y a ${diffDays} j`, `${diffDays}d ago`, `منذ ${diffDays} ي`);
      }
      const shortDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(d);
      return prefixLast
        ? l3(language, `Dernier · ${shortDate}`, `Last · ${shortDate}`, `آخر · ${shortDate}`)
        : shortDate;
    };

    // 1. Planning & Séances — next upcoming class timing (or 0 séance)
    let scheduleHint: HomeRowStatusHint = {
      value: '0',
      label: l3(language, 'séance', 'classes', 'حصة'),
    };
    let liveNow = false;
    let bestDelta = Infinity;
    let bestDayOffset = 7;
    let bestEvent: (typeof schedule)[number] | null = null;
    for (const ev of schedule) {
      const startMin = parseTimeToMin(ev.startTime);
      if (startMin === null) continue;
      const endMin = parseTimeToMin(ev.endTime) ?? startMin + 60;
      const rawDayOffset = (ev.dayOfWeek - nowDay + 7) % 7;
      if (rawDayOffset === 0 && nowMin >= startMin && nowMin < endMin) {
        liveNow = true;
        break;
      }
      let deltaMinutes = rawDayOffset * 1440 + (startMin - nowMin);
      let dayOffset = rawDayOffset;
      if (deltaMinutes <= 0) {
        deltaMinutes += 7 * 1440;
        dayOffset = 7;
      }
      if (deltaMinutes < bestDelta) {
        bestDelta = deltaMinutes;
        bestDayOffset = dayOffset;
        bestEvent = ev;
      }
    }
    if (liveNow) {
      scheduleHint = l3(language, 'En cours', 'Live now', 'جارية الآن');
    } else if (bestEvent) {
      if (bestDayOffset === 0) {
        if (bestDelta < 60) {
          scheduleHint = l3(language, `Dans ${bestDelta} min`, `In ${bestDelta}m`, `خلال ${bestDelta} د`);
        } else {
          const h = Math.floor(bestDelta / 60);
          const m = bestDelta % 60;
          scheduleHint =
            m >= 10
              ? l3(language, `Dans ${h}h${String(m).padStart(2, '0')}`, `In ${h}h ${m}m`, `خلال ${h} س ${m} د`)
              : l3(language, `Dans ${h}h`, `In ${h}h`, `خلال ${h} س`);
        }
      } else if (bestDayOffset === 1) {
        scheduleHint = l3(
          language,
          `Demain · ${bestEvent.startTime}`,
          `Tomorrow · ${bestEvent.startTime}`,
          `غداً · ${bestEvent.startTime}`
        );
      } else {
        scheduleHint = `${dayNames[bestEvent.dayOfWeek] || ''} · ${bestEvent.startTime}`.trim();
      }
    }

    // 2. Adhérents & Abonnements — new growth rhythm (not active/expiring count already on Health card)
    const weekStartMs = nowMs - 7 * 86400000;
    let joinedToday = 0;
    let joinedThisWeek = 0;
    for (const m of members) {
      const refIso = m.createdAt || m.startDate;
      if (!refIso) continue;
      const d = new Date(refIso);
      if (Number.isNaN(d.getTime())) continue;
      if (isSameLocalDay(d, now)) joinedToday += 1;
      if (d.getTime() >= weekStartMs && d.getTime() <= nowMs + 86400000) joinedThisWeek += 1;
    }
    const membersHint: HomeRowStatusHint =
      joinedToday > 0
        ? { value: `+${joinedToday}`, label: l3(language, 'auj.', 'today', 'اليوم') }
        : joinedThisWeek > 0
        ? { value: `+${joinedThisWeek}`, label: l3(language, '7 j', '7d', '7 ي') }
        : members.length === 0
        ? { value: '0', label: l3(language, 'inscrit', 'members', 'عضو') }
        : { value: '0', label: l3(language, 'auj.', 'today', 'اليوم') };

    // 3. Inscriptions & Prospects — freshness of latest pending lead (not count already on Health card)
    const pendingSorted = leads
      .filter((l) => l.status === 'Pending')
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    let leadsHint: HomeRowStatusHint;
    if (pendingSorted.length > 0) {
      leadsHint =
        formatRelativeTime(pendingSorted[0].createdAt, false) ||
        l3(language, 'À traiter', 'To review', 'للمراجعة');
    } else if (leads.length > 0) {
      leadsHint = l3(language, 'À jour', 'Caught up', 'مكتمل');
    } else {
      leadsHint = { value: '0', label: l3(language, 'demande', 'inquiries', 'طلب') };
    }

    // 4. Boutique & Produits — today's sales total (not stock alerts already on Health card)
    let todaySalesTotal = 0;
    let todaySalesCount = 0;
    for (const sale of sales) {
      if (sale.status === 'Refunded' || sale.status === 'Voided') continue;
      if (!sale.createdAt) continue;
      const d = new Date(sale.createdAt);
      if (Number.isNaN(d.getTime()) || !isSameLocalDay(d, now)) continue;
      todaySalesTotal += sale.totalAmount || 0;
      todaySalesCount += 1;
    }
    const shopHint: HomeRowStatusHint =
      todaySalesCount > 0 && todaySalesTotal > 0
        ? {
            value: formatMoney(todaySalesTotal, currency),
            label: l3(language, 'auj.', 'today', 'اليوم'),
          }
        : { value: '0', label: l3(language, 'vente', 'sales', 'مبيعة') };

    // 5. Historique & Passages / Borne Accueil — latest check-in activity (not blocked alerts)
    const latestCheckIn = [...checkIns].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    )[0];
    const historyHint: HomeRowStatusHint =
      formatRelativeTime(latestCheckIn?.timestamp, false) || {
        value: '0',
        label: l3(language, 'passage', 'check-ins', 'دخول'),
      };

    return {
      scheduleHint,
      membersHint,
      leadsHint,
      shopHint,
      historyHint,
    };
  }, [schedule, members, leads, sales, checkIns, currency, language, dayNames]);

  const quickActions: HomeQuickAction[] = [
    ...(canMutateClub && canAccessMembers
      ? [
          {
            id: 'add-member',
            label: l3(language, 'Nouvel adhérent', 'New member', 'عضو جديد'),
            icon: <UserPlus size={20} strokeWidth={1.8} aria-hidden="true" />,
            targetScreen: 'members' as const,
            onClick: () => (onAddMember ? onAddMember() : setScreenAction('members')),
          },
        ]
      : []),
    ...(canMutateClub && canAccessWebsite
      ? [
          {
            id: 'add-lead',
            label: l3(language, "Demande d'inscription", 'New inquiry', 'طلب تسجيل'),
            icon: <ClipboardList size={20} strokeWidth={1.8} aria-hidden="true" />,
            targetScreen: 'website' as const,
            onClick: () => (onAddLead ? onAddLead() : openWebsiteInboxAction('inquiries')),
          },
        ]
      : []),
    ...(canAccessScheduler
      ? [
          {
            id: 'open-scheduler',
            label: l3(language, 'Planning des séances', 'Class schedule', 'جدول الحصص'),
            icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
            targetScreen: 'scheduler' as const,
            onClick: () => setScreenAction('scheduler'),
          },
        ]
      : []),
  ];

  // STAFF / FRONT DESK / COACH ROLE HOME
  if (role === 'staff' || role === 'front_desk' || role === 'coach') {
    const isCoachRole = role === 'coach';
    const staffPrimaryTarget = isCoachRole
      ? 'scheduler'
      : canAccessKiosk
      ? 'kiosk'
      : canAccessMembers
      ? 'members'
      : 'scheduler';
    return (
      <HomeShell
        roleKey={role}
        quickActions={isCoachRole ? quickActions.filter((q) => q.id === 'open-scheduler') : quickActions}
        dashboardTarget={staffPrimaryTarget}
        dashboardLabel={
          isCoachRole
            ? l3(language, 'Planning Séances', 'Class Schedule', 'جدول الحصص')
            : l3(language, 'Borne Accueil', 'Check-In Kiosk', 'كشك الدخول')
        }
        refinedHeaderButtons
        refinedTypography
        quickActionsIcon={<Plus size={18} strokeWidth={1.75} aria-hidden="true" />}
        dashboardIcon={
          staffPrimaryTarget === 'scheduler' ? (
            <Calendar size={18} strokeWidth={1.75} aria-hidden="true" />
          ) : staffPrimaryTarget === 'members' ? (
            <Users size={18} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <UserCheck size={18} strokeWidth={1.75} aria-hidden="true" />
          )
        }
        testId="home-membership-staff"
      >
        <HomeHeroRow
          ratio={CATEGORY_HOME_RATIO.membership_session}
          priorityTitle={
            isCoachRole
              ? l3(language, 'Séances du Jour', 'Today Class Roster', 'حصص اليوم')
              : l3(language, 'Inscriptions & Accueil', 'Today Desk Priorities', 'أولويات الاستقبال')
          }
          heroChildren={
            <HomeAnchorCard
              eyebrow={
                isCoachRole
                  ? l3(language, 'Club · Coaching', 'Club · Coaching', 'النادي · التدريب')
                  : l3(language, 'Club · Accueil', 'Club · Front desk', 'النادي · الاستقبال')
              }
              headline={
                isCoachRole
                  ? l3(
                      language,
                      `${schedule.length} séance${schedule.length > 1 ? 's' : ''} au planning`,
                      `${schedule.length} scheduled class${schedule.length > 1 ? 'es' : ''}`,
                      `${schedule.length} حصص مبرمجة`
                    )
                  : expiringCount > 0 || pendingLeadsCount > 0
                  ? l3(
                      language,
                      `${expiringCount + pendingLeadsCount} à suivre`,
                      `${expiringCount + pendingLeadsCount} to review`,
                      `${expiringCount + pendingLeadsCount} للمتابعة`
                    )
                  : checkIns.length > 0
                  ? l3(
                      language,
                      `${checkIns.length} passage${checkIns.length > 1 ? 's' : ''} aujourd’hui`,
                      `${checkIns.length} check-in${checkIns.length > 1 ? 's' : ''} today`,
                      `${checkIns.length} دخول اليوم`
                    )
                  : activeCount > 0
                  ? l3(
                      language,
                      `${activeCount} adhérent${activeCount > 1 ? 's' : ''} actif${activeCount > 1 ? 's' : ''}`,
                      `${activeCount} active member${activeCount > 1 ? 's' : ''}`,
                      `${activeCount} عضو نشط`
                    )
                  : l3(language, 'Accueil prêt', 'Desk ready', 'الاستقبال جاهز')
              }
              summary={
                isCoachRole
                  ? l3(
                      language,
                      `${schedule.length} séance(s) au planning et ${activeCount} adhérent(s) actif(s) en consultation seule.`,
                      `${schedule.length} scheduled class(es) and ${activeCount} active member(s) in read-only view.`,
                      `${schedule.length} حصة مبرمجة و${activeCount} عضو نشط للعرض فقط.`
                    )
                  : pendingLeadsCount > 0
                  ? l3(
                      language,
                      `${pendingLeadsCount} demande(s) en attente à l’accueil et ${checkIns.length} passage(s) enregistrés.`,
                      `${pendingLeadsCount} pending inquiry(s) at reception and ${checkIns.length} check-in(s) logged.`,
                      `${pendingLeadsCount} طلبات انتظار في الاستقبال و${checkIns.length} عمليات دخول مسجلة.`
                    )
                  : nextExpiringMember
                  ? l3(
                      language,
                      `Accueil à jour. ${activeCount} adhérent(s) actif(s) · prochaine échéance : ${nextExpiringMember.name} dans ${nextExpiringMember.daysLeft} j.`,
                      `Front desk is clear. ${activeCount} active member(s) · next renewal: ${nextExpiringMember.name} in ${nextExpiringMember.daysLeft}d.`,
                      `الاستقبال منتظم. ${activeCount} عضو نشط · أقرب تجديد: ${nextExpiringMember.name} خلال ${nextExpiringMember.daysLeft} يوم.`
                    )
                  : l3(
                      language,
                      `Accueil à jour. ${activeCount} adhérent(s) actif(s) et ${checkIns.length} passage(s) du jour.`,
                      `Front desk is clear. ${activeCount} active member(s) and ${checkIns.length} check-in(s) today.`,
                      `الاستقبال منتظم. ${activeCount} عضو نشط و${checkIns.length} عمليات دخول اليوم.`
                    )
              }
              stats={[
                { value: checkIns.length, label: l3(language, 'Passages', 'Check-ins', 'الدخول') },
                { value: isCoachRole ? schedule.length : pendingLeadsCount, label: isCoachRole ? l3(language, 'Séances', 'Classes', 'الحصص') : l3(language, 'Demandes', 'Inquiries', 'الطلبات') },
                { value: activeCount, label: l3(language, 'Actifs', 'Active', 'النشطون') },
              ]}
              targetScreen={staffPrimaryTarget}
            />
          }
          priorityChildren={
            isCoachRole || !canAccessWebsite ? (
              <HomePreviewCard
                config={{
                  id: 'gym-schedule-priority',
                  tone: 'brown',
                  title: l3(language, 'Planning & Séances', 'Classes & Schedule', 'جدول الحصص'),
                  icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
                  count: schedule.length,
                  countLabel: `${schedule.length} ${l3(language, 'créneaux', 'sessions', 'حصص')}`,
                  statusHint: workspaceStatusHints.scheduleHint,
                  items: scheduleRows,
                  targetScreen: canAccessScheduler ? 'scheduler' : 'home',
                  emptyTitle: l3(language, 'Aucune séance planifiée.', 'No scheduled sessions.', 'لا توجد حصص مبرمجة.'),
                }}
              />
            ) : (
              <HomePreviewCard
                config={{
                  id: 'gym-leads',
                  tone: 'lavender',
                  title: l3(language, 'Inscriptions & Essais', 'Registrations & Trials', 'التسجيلات والتجارب'),
                  icon: <ClipboardList size={20} strokeWidth={1.8} aria-hidden="true" />,
                  count: leads.length,
                  countLabel: `${pendingLeadsCount} ${l3(language, 'en attente', 'pending', 'قيد الانتظار')}`,
                  statusHint: workspaceStatusHints.leadsHint,
                  items: leadRows,
                  targetScreen: 'website',
                  onNavigate: () => openWebsiteInboxAction('inquiries'),
                  emptyTitle: l3(language, "Aucune demande d'inscription.", 'No pending inquiries.', 'لا توجد طلبات تسجيل.'),
                  emptyCtaLabel: canMutateClub ? l3(language, 'Créer une demande', 'Add inquiry', 'إضافة طلب') : undefined,
                  onEmptyAction: canMutateClub ? onAddLead : undefined,
                }}
              />
            )
          }
        />

        <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

        <HomeOperationalRow title={l3(language, 'Espaces Autorisés', 'Staff Workspaces', 'المساحات المتاحة')}>
          {canAccessKiosk && (
            <HomeKioskCard
              config={{
                id: 'gym-front-desk',
                eyebrow: l3(language, 'Poste Actif', 'Live Gate', 'البوابة المباشرة'),
                title: l3(language, 'Contrôle Accès & Pointage', 'Check-in & Walk-ins', 'تسجيل الدخول والزوار'),
                ctaLabel: l3(language, 'Ouvrir la Borne', 'Open Kiosk', 'فتح الكشك'),
                icon: <UserCheck size={20} strokeWidth={1.8} aria-hidden="true" />,
                metricValue: checkIns.length,
                metricLabel: l3(language, 'Passages', 'Check-ins', 'عمليات الدخول'),
                statusHint: workspaceStatusHints.historyHint,
                items: checkInRows,
                targetScreen: 'kiosk',
              }}
            />
          )}
          {canAccessMembers && (
            <HomePreviewCard
              config={{
                id: 'gym-members',
                tone: 'terracotta',
                title: l3(language, 'Adhérents', 'Members', 'الأعضاء'),
                icon: <Users size={20} strokeWidth={1.8} aria-hidden="true" />,
                count: members.length,
                countLabel: `${activeCount} ${l3(language, 'actifs', 'active', 'نشط')}`,
                statusHint: workspaceStatusHints.membersHint,
                items: memberRows,
                targetScreen: 'members',
                emptyTitle: l3(language, 'Aucun adhérent enregistré.', 'No members registered yet.', 'لا يوجد أعضاء مسجلون بعد.'),
                emptyCtaLabel: canMutateClub ? l3(language, 'Ajouter un adhérent', 'Add member', 'إضافة عضو') : undefined,
                onEmptyAction: canMutateClub ? onAddMember : undefined,
              }}
            />
          )}
          {canAccessScheduler && (
            <HomePreviewCard
              config={{
                id: 'gym-schedule-staff',
                tone: 'brown',
                title: l3(language, 'Planning & Séances', 'Classes & Schedule', 'جدول الحصص'),
                icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
                count: schedule.length,
                countLabel: `${schedule.length} ${l3(language, 'créneaux', 'sessions', 'حصص')}`,
                statusHint: workspaceStatusHints.scheduleHint,
                items: scheduleRows,
                targetScreen: 'scheduler',
                emptyTitle: l3(language, 'Aucune séance planifiée.', 'No scheduled sessions.', 'لا توجد حصص مبرمجة.'),
                emptyCtaLabel: canMutateClub ? l3(language, 'Planifier', 'Schedule', 'برمجة حصة') : undefined,
              }}
            />
          )}
        </HomeOperationalRow>
      </HomeShell>
    );
  }

  // OWNER / MANAGER / AUDITOR ROLE HOME
  const ownerPriorityCard = (
    <HomePreviewCard
      config={{
        id: 'gym-schedule',
        tone: 'brown',
        title: l3(language, 'Planning & Séances', 'Classes & Schedule', 'جدول الحصص'),
        icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
        count: schedule.length,
        countLabel: `${schedule.length} ${l3(language, 'créneaux', 'sessions', 'حصص')}`,
        statusHint: workspaceStatusHints.scheduleHint,
        items: scheduleRows,
        targetScreen: canAccessScheduler ? 'scheduler' : 'home',
        emptyTitle: l3(language, 'Aucune séance planifiée.', 'No scheduled sessions.', 'لا توجد حصص مبرمجة.'),
        emptyCtaLabel: canMutateClub && canAccessScheduler ? l3(language, 'Planifier', 'Schedule', 'برمجة حصة') : undefined,
      }}
    />
  );

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget="dashboard"
      refinedHeaderButtons
      refinedTypography
      quickActionsIcon={<Plus size={18} strokeWidth={1.75} aria-hidden="true" />}
      dashboardIcon={<BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />}
      testId="home-membership-owner"
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.membership_session}
        heroChildren={
          <HomeHealthCard
            state={membershipHealth.state}
            headline={membershipHealth.headline}
            summary={membershipHealth.summary}
            appStatusLabel={membershipHealth.appStatusLabel}
            ctaLabel={membershipHealth.ctaLabel}
            onCtaClick={membershipHealth.onCtaClick}
            checks={membershipHealth.checks}
            stats={[
              {
                id: 'active',
                value: membershipHealth.activeCountLabel,
                label: l3(language, 'Actifs', 'Active', 'النشطون'),
                onClick: canAccessMembers ? () => setScreenAction('members') : undefined,
              },
              {
                id: 'at-risk',
                value: membershipHealth.atRiskItems.length,
                label: l3(language, 'À risque', 'At risk', 'معرض للخطر'),
                dropdownTitle: l3(language, 'Adhérents à risque', 'Members at risk', 'أعضاء للمتابعة'),
                dropdownItems: membershipHealth.atRiskItems,
                dropdownEmptyLabel: l3(
                  language,
                  'Aucun adhérent à risque pour le moment.',
                  'No members at risk right now.',
                  'لا يوجد أعضاء بحاجة لمتابعة.'
                ),
                dropdownFooterLabel: canAccessMembers
                  ? l3(language, 'Ouvrir les adhérents', 'View all members', 'عرض جميع الأعضاء')
                  : undefined,
                onDropdownFooterClick: canAccessMembers
                  ? () => setScreenAction('members')
                  : undefined,
              },
              {
                id: 'pending',
                value: membershipHealth.pendingLeadItems.length,
                label: l3(language, 'En attente', 'Pending', 'قيد الانتظار'),
                dropdownTitle: l3(language, 'Demandes en attente', 'Pending inquiries', 'الطلبات المنتظرة'),
                dropdownItems: membershipHealth.pendingLeadItems,
                dropdownEmptyLabel: l3(
                  language,
                  'Aucune demande en attente.',
                  'No pending inquiries.',
                  'لا توجد طلبات منتظرة.'
                ),
                dropdownFooterLabel: canAccessWebsite
                  ? l3(language, 'Ouvrir les demandes', 'Open inquiries', 'فتح الطلبات')
                  : undefined,
                onDropdownFooterClick: canAccessWebsite
                  ? () => openWebsiteInboxAction('inquiries')
                  : undefined,
              },
            ]}
          />
        }
        priorityTitle={l3(language, 'Planning & Séances du Jour', 'Today Priority Schedule', 'أولويات الحصص اليوم')}
        priorityChildren={ownerPriorityCard}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces du Club', 'Club Workspaces', 'أقسام النادي')}
        displacedPriorityCard={ownerPriorityCard}
      >
        {canAccessMembers && (
          <HomePreviewCard
            config={{
              id: 'gym-members-main',
              tone: 'terracotta',
              title: l3(language, 'Adhérents & Abonnements', 'Members & Passes', 'الأعضاء والاشتراكات'),
              icon: <Users size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: members.length,
              countLabel: `${activeCount} ${l3(language, 'actifs', 'active', 'نشط')}`,
              statusHint: workspaceStatusHints.membersHint,
              items: memberRows,
              targetScreen: 'members',
              emptyTitle: l3(language, 'Aucun adhérent enregistré.', 'No members registered.', 'لا يوجد أعضاء بعد.'),
              emptyCtaLabel: canMutateClub ? l3(language, 'Ajouter un adhérent', 'Add member', 'إضافة عضو') : undefined,
              onEmptyAction: canMutateClub ? onAddMember : undefined,
            }}
          />
        )}

        {canAccessWebsite && (
          <HomePreviewCard
            config={{
              id: 'gym-leads-main',
              tone: 'lavender',
              title: l3(language, 'Inscriptions & Prospects', 'Registrations & Leads', 'طلبات التسجيل'),
              icon: <ClipboardList size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: leads.length,
              countLabel: `${pendingLeadsCount} ${l3(language, 'en attente', 'pending', 'منتظر')}`,
              statusHint: workspaceStatusHints.leadsHint,
              items: leadRows,
              targetScreen: 'website',
              onNavigate: () => openWebsiteInboxAction('inquiries'),
              emptyTitle: l3(language, 'Aucune demande en attente.', 'No inquiries pending.', 'لا توجد طلبات حالية.'),
              emptyCtaLabel: canMutateClub ? l3(language, 'Nouvelle demande', 'Add inquiry', 'إضافة طلب') : undefined,
              onEmptyAction: canMutateClub ? onAddLead : undefined,
            }}
          />
        )}

        {canAccessShop && (
          <HomePreviewCard
            config={{
              id: 'gym-shop-main',
              tone: 'brown',
              title: l3(language, 'Boutique & Produits', 'Club Shop & Merch', 'المتجر والمكملات'),
              icon: <ShoppingBag size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: products.length,
              countLabel: `${products.filter((p) => p.stockQuantity <= p.reorderLevel).length} ${l3(language, 'alerte stock', 'low stock', 'نقص مخزون')}`,
              statusHint: workspaceStatusHints.shopHint,
              items: shopRows,
              targetScreen: 'shop',
              emptyTitle: l3(language, 'Boutique vide.', 'No products listed.', 'المتجر فارغ.'),
              emptyCtaLabel: l3(language, 'Ouvrir boutique', 'Open shop', 'فتح المتجر'),
            }}
          />
        )}

        {canAccessHistory && (
          <HomePreviewCard
            config={{
              id: 'gym-history-main',
              tone: 'lavender',
              title: l3(language, 'Historique & Passages', 'Check-ins & History', 'سجل الحضور والدخول'),
              icon: <History size={20} strokeWidth={1.8} aria-hidden="true" />,
              count: checkIns.length,
              countLabel: `${checkIns.length} ${l3(language, 'entrées', 'entries', 'عملية دخول')}`,
              statusHint: workspaceStatusHints.historyHint,
              items: checkInRows,
              targetScreen: 'history',
              emptyTitle: l3(language, 'Aucun passage récent.', 'No recent check-ins.', 'لا يوجد سجل دخول حديث.'),
              emptyCtaLabel: l3(language, 'Voir historique', 'View history', 'عرض السجل'),
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};

// ============================================================================
// 2. APPOINTMENT & SALON (appointment_service)
// ============================================================================
export const AppointmentHomeView: React.FC<HomeViewProps> = ({ onAddMember }) => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessDashboard = useCanAccessScreen('dashboard');
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessMembers = useCanAccessScreen('members');
  const canAccessShop = useCanAccessScreen('shop');
  const canAccessFinance = useCanAccessScreen('finance');
  const canAccessHistory = useCanAccessScreen('history');

  const { role, currency, branchName, appointments, members, services, staff, sales, networkMode, isSyncing } = useAtriumSelector(
    (s) => ({
      role: s.activeAppointmentRole || 'owner',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'Salon',
      appointments: selectCurrentAppointmentsFromState(s),
      members: selectCurrentMembersFromState(s),
      services: selectCurrentServicesFromState(s),
      staff: selectCurrentStaffFromState(s),
      sales: selectCurrentSalesFromState(s),
      networkMode: s.networkMode || 'online',
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const inChairCount = useMemo(
    () => appointments.filter((a) => a.status === 'InChair').length,
    [appointments]
  );

  const apptRows: HomePreviewRow[] = useMemo(
    () =>
      appointments.slice(0, 4).map((a) => ({
        id: a.id,
        primary: `${a.startTime} · ${a.clientName}`,
        secondary: [a.serviceName, a.staffName].filter(Boolean).join(' · '),
        trailing: formatMoney(a.price, currency),
        statusTone:
          a.status === 'InChair'
            ? 'positive'
            : a.status === 'Confirmed' || a.status === 'Booked'
            ? 'warning'
            : 'neutral',
      })),
    [appointments, currency]
  );

  const clientRows: HomePreviewRow[] = useMemo(
    () =>
      members.slice(0, 4).map((m) => ({
        id: m.id,
        primary: m.fullName,
        secondary: [m.phoneNumber, m.lastVisitDate?.slice(0, 10)].filter(Boolean).join(' · '),
        trailing: m.membershipPlanName || l3(language, 'Client', 'Client', 'عميل'),
        statusTone: m.status === 'Active' ? 'positive' : 'neutral',
      })),
    [members, language]
  );

  const serviceRows: HomePreviewRow[] = useMemo(
    () =>
      services.slice(0, 3).map((sv) => ({
        id: sv.id,
        primary: sv.name,
        secondary: [sv.category, `${sv.durationMinutes} min`].join(' · '),
        trailing: formatMoney(sv.price, currency),
        statusTone: 'neutral',
      })),
    [services, currency]
  );

  const staffRows: HomePreviewRow[] = useMemo(
    () =>
      staff.slice(0, 3).map((st) => ({
        id: st.id,
        primary: st.fullName,
        secondary: st.chairOrStudio || st.assignedChairOrStudio || st.role,
        trailing: st.isClockedInToday
          ? l3(language, 'Disponible', 'Active', 'متاح')
          : l3(language, 'Repos', 'Off', 'غائب'),
        statusTone: st.isClockedInToday ? 'positive' : 'neutral',
      })),
    [staff, language]
  );

  const historique = useMemo(
    () =>
      buildAppointmentHistorique({
        language,
        currency,
        branchName,
        role,
        appointments,
        sales,
        staff,
        members,
      }),
    [language, currency, branchName, role, appointments, sales, staff, members]
  );

  const quickActions: HomeQuickAction[] = [
    ...(canAccessScheduler && !isReadOnlyAuditor
      ? [
          {
            id: 'open-agenda',
            label: l3(language, 'Nouveau rendez-vous', 'Book appointment', 'موعد جديد'),
            icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
            targetScreen: 'scheduler' as const,
            onClick: () => setScreenAction('scheduler'),
          },
        ]
      : []),
    ...(canAccessMembers && !isReadOnlyAuditor
      ? [
          {
            id: 'add-client',
            label: l3(language, 'Nouvelle fiche client', 'New client', 'عميل جديد'),
            icon: <UserPlus size={20} strokeWidth={1.8} aria-hidden="true" />,
            targetScreen: 'members' as const,
            onClick: () => (onAddMember ? onAddMember() : setScreenAction('members')),
          },
        ]
      : []),
    ...(canAccessShop
      ? [
          {
            id: 'open-services',
            label: l3(language, 'Carte des soins', 'Service menu', 'قائمة الخدمات'),
            icon: <Scissors size={20} strokeWidth={1.8} aria-hidden="true" />,
            targetScreen: 'shop' as const,
            onClick: () => setScreenAction('shop'),
          },
        ]
      : []),
  ];

  const appointmentHealth = useMemo(() => {
    const sync = buildAppSyncCheck(networkMode, isSyncing, language);
    const unpaidCompleted = appointments.filter(
      (a) => !a.isPaid && (a.status === 'Completed' || a.status === 'InChair')
    );
    const onFloorStaff = staff.filter((st) => st.isClockedInToday);
    const bookedCount = appointments.filter(
      (a) => a.status === 'Booked' || a.status === 'Confirmed' || a.status === 'InChair'
    ).length;

    const checks: HomeHealthCheckItem[] = [
      sync.check,
      {
        id: 'schedule',
        label: l3(language, 'Agenda & réservations', 'Bookings', 'المواعيد'),
        state: bookedCount > 0 ? 'healthy' : appointments.length === 0 ? 'healthy' : 'attention',
        detail:
          bookedCount > 0
            ? l3(language, `${bookedCount} rendez-vous actifs`, `${bookedCount} active booking(s)`, `${bookedCount} مواعيد نشطة`)
            : l3(language, 'Aucun rendez-vous actif', 'No active bookings', 'لا توجد مواعيد نشطة'),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'unpaid',
        label: l3(language, 'Encaissements', 'Payments', 'التحصيلات'),
        state: unpaidCompleted.length >= 3 ? 'unhealthy' : unpaidCompleted.length > 0 ? 'attention' : 'healthy',
        detail:
          unpaidCompleted.length > 0
            ? l3(language, `${unpaidCompleted.length} prestation(s) à encaisser`, `${unpaidCompleted.length} unpaid visit(s)`, `${unpaidCompleted.length} زيارات غير مدفوعة`)
            : l3(language, 'Tous les tickets réglés', 'All visits settled', 'كل الفواتير مسددة'),
        onClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
      },
      {
        id: 'team',
        label: l3(language, 'Équipe en poste', 'Staff on floor', 'الفريق المناوب'),
        state: staff.length > 0 && onFloorStaff.length === 0 ? 'attention' : 'healthy',
        detail:
          staff.length > 0
            ? l3(language, `${onFloorStaff.length}/${staff.length} praticien(s) actifs`, `${onFloorStaff.length}/${staff.length} on floor`, `${onFloorStaff.length}/${staff.length} في الخدمة`)
            : l3(language, 'Aucun praticien configuré', 'No team added yet', 'لا يوجد فريق بعد'),
      },
      {
        id: 'menu',
        label: l3(language, 'Carte des soins', 'Service menu', 'قائمة الخدمات'),
        state: services.length > 0 ? 'healthy' : 'attention',
        detail:
          services.length > 0
            ? l3(language, `${services.length} prestation(s) actives`, `${services.length} active service(s)`, `${services.length} خدمات نشطة`)
            : l3(language, 'Ajoutez vos prestations', 'Add your services', 'أضف خدماتك'),
        onClick: canAccessShop ? () => setScreenAction('shop') : undefined,
      },
    ];

    const isFreshEmpty = appointments.length === 0 && members.length === 0 && services.length === 0;
    const state = resolveHealthVerdict(checks, isFreshEmpty, sync.isOffline);

    let headline = l3(language, 'En bonne santé', 'Healthy', 'حالة ممتازة');
    let summary = l3(
      language,
      'Agenda fluide et encaissements à jour.',
      'Schedule is clear and all visits are settled.',
      'الجدول منظم وجميع المدفوعات مسددة.'
    );
    let ctaLabel = l3(language, 'Voir le tableau', 'Open dashboard', 'لوحة التحكم');
    let onCtaClick = () => setScreenAction(canAccessDashboard ? 'dashboard' : 'scheduler');

    if (state === 'setup') {
      headline = l3(language, 'Prêt à démarrer', 'Ready to start', 'جاهز للبدء');
      summary = l3(
        language,
        'Ajoutez vos soins et vos clients pour activer le suivi du salon.',
        'Add services and clients to activate salon health checks.',
        'أضف خدماتك وزبائنك لتفعيل متابعة الصالون.'
      );
      ctaLabel = l3(language, 'Configurer la carte', 'Manage menu', 'إدارة الخدمات');
      onCtaClick = () => setScreenAction(canAccessShop ? 'shop' : 'members');
    } else if (sync.isOffline) {
      headline = l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
      summary = l3(language, 'Hors ligne — les modifications ne sont pas synchronisées.', "Offline — changes aren't syncing.", 'غير متصل — التغييرات لا تُزامن.');
      ctaLabel = l3(language, 'Voir agenda', 'Open agenda', 'فتح المواعيد');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (unpaidCompleted.length >= 3) {
      headline = l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
      summary = l3(language, `${unpaidCompleted.length} prestations terminées attendent un règlement.`, `${unpaidCompleted.length} completed visit(s) await payment.`, `${unpaidCompleted.length} زيارات بانتظار السداد.`);
      ctaLabel = l3(language, 'Ouvrir finance', 'Open finance', 'فتح المالية');
      onCtaClick = () => setScreenAction(canAccessFinance ? 'finance' : 'scheduler');
    } else if (state === 'attention') {
      headline = l3(language, 'À surveiller', 'Needs attention', 'يحتاج متابعة');
      if (unpaidCompleted.length > 0) {
        summary = l3(language, `${unpaidCompleted.length} ticket(s) en attente d’encaissement.`, `${unpaidCompleted.length} visit(s) waiting for checkout.`, `${unpaidCompleted.length} زيارات بانتظار التحصيل.`);
        ctaLabel = l3(language, 'Encaisser', 'Review payments', 'مراجعة المدفوعات');
        onCtaClick = () => setScreenAction(canAccessFinance ? 'finance' : 'scheduler');
      } else if (staff.length > 0 && onFloorStaff.length === 0) {
        summary = l3(language, 'Aucun praticien n’est pointé en poste aujourd’hui.', 'No team members clocked in today.', 'لا يوجد مختصون مسجلون اليوم.');
        ctaLabel = l3(language, 'Voir agenda', 'Open agenda', 'فتح المواعيد');
        onCtaClick = () => setScreenAction('scheduler');
      } else {
        summary = l3(language, 'Complétez votre carte de soins pour réserver plus vite.', 'Add services to speed up bookings.', 'أضف خدماتك لتسريع الحجز.');
        ctaLabel = l3(language, 'Ouvrir les soins', 'Open menu', 'فتح الخدمات');
        onCtaClick = () => setScreenAction(canAccessShop ? 'shop' : 'scheduler');
      }
    }

    const unpaidItems: HomeHealthDropdownItem[] = unpaidCompleted.map((a) => ({
      id: a.id,
      primary: a.clientName,
      secondary: [a.serviceName, a.startTime].filter(Boolean).join(' · '),
      trailing: formatMoney((a.price || 0) + (a.retailProductsTotal || 0), currency),
      state: unpaidCompleted.length >= 3 ? 'unhealthy' : 'attention',
      onClick: () => setScreenAction(canAccessFinance ? 'finance' : 'scheduler'),
    }));

    const teamItems: HomeHealthDropdownItem[] = onFloorStaff.map((st) => ({
      id: st.id,
      primary: st.fullName,
      secondary: st.chairOrStudio || st.assignedChairOrStudio || st.role,
      trailing: l3(language, 'En poste', 'On floor', 'في الخدمة'),
      state: 'healthy',
      onClick: () => setScreenAction('scheduler'),
    }));

    return {
      state,
      headline,
      summary,
      appStatusLabel: sync.appStatusLabel,
      ctaLabel,
      onCtaClick,
      checks,
      unpaidItems,
      teamItems,
      bookedCount,
      onFloorCount: onFloorStaff.length,
    };
  }, [appointments, members, services, staff, currency, networkMode, isSyncing, language, canAccessScheduler, canAccessFinance, canAccessShop, canAccessDashboard]);

  const workspaceStatusHints = useMemo(() => {
    const now = new Date();
    const upcomingSlots = appointments
      .filter((a) => a.status === 'Booked' || a.status === 'Confirmed' || a.status === 'InChair')
      .map((a) => ({ date: a.date, startTime: a.startTime }));
    const scheduleHint: HomeRowStatusHint = formatNextSlotHint(
      upcomingSlots,
      now,
      language,
      l3(language, 'créneau', 'slots', 'موعد')
    );

    const servicesHint: HomeRowStatusHint = {
      value: String(services.length),
      label: l3(language, 'soin', 'services', 'خدمة'),
    };

    const joinedToday = members.filter((m) => isSameLocalDay(m.createdAt || m.startDate, now)).length;
    const clientsHint: HomeRowStatusHint =
      joinedToday > 0
        ? { value: `+${joinedToday}`, label: l3(language, 'auj.', 'today', 'اليوم') }
        : { value: '0', label: l3(language, 'client', 'clients', 'زبون') };

    const todayRevenue = sumTodayAmounts(
      sales,
      (s) => s.createdAt,
      (s) => s.totalAmount,
      (s) => s.status !== 'Voided' && s.status !== 'Refunded',
      now
    );
    const financeHint: HomeRowStatusHint =
      todayRevenue > 0
        ? { value: formatMoney(todayRevenue, currency), label: l3(language, 'auj.', 'today', 'اليوم') }
        : { value: '0', label: l3(language, 'vente', 'sales', 'مبيعة') };

    const completedSorted = appointments
      .filter((a) => a.status === 'Completed')
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const historyHint: HomeRowStatusHint =
      completedSorted.length > 0 && completedSorted[0].date
        ? formatRelativeTime(completedSorted[0].date, now, language)
        : { value: '0', label: l3(language, 'soin', 'visits', 'زيارة') };

    return { scheduleHint, servicesHint, clientsHint, financeHint, historyHint };
  }, [appointments, services, members, sales, currency, language]);

  if (role === 'staff' || role === 'stylist') {
    const stylistTarget = canAccessScheduler ? 'scheduler' : canAccessMembers ? 'members' : 'home';
    return (
      <HomeShell
        roleKey={role}
        quickActions={quickActions}
        dashboardTarget={stylistTarget}
        dashboardLabel={l3(language, 'Poste Fauteuils', 'Chair Station', 'محطة الكراسي')}
        dashboardIcon={<Scissors size={18} strokeWidth={1.75} aria-hidden="true" />}
        testId="home-appointment-staff"
      >
        <HomeHeroRow
          ratio={CATEGORY_HOME_RATIO.appointment_service}
          priorityTitle={l3(language, 'Prochains Rendez-vous', 'Next Booked Slots', 'المواعيد القادمة')}
          heroChildren={
            <HomeAnchorCard
              eyebrow={l3(language, 'Salon · Poste praticien', 'Salon · Chair desk', 'الصالون · محطة المختص')}
              headline={
                inChairCount > 0
                  ? l3(language, `${inChairCount} en fauteuil`, `${inChairCount} in chair`, `${inChairCount} قيد الخدمة`)
                  : appointments.length > 0
                  ? l3(language, `${appointments.length} rendez-vous`, `${appointments.length} booked`, `${appointments.length} مواعيد`)
                  : services.length > 0
                  ? l3(language, `Agenda libre · ${services.length} soins`, `Open · ${services.length} services`, `متاح · ${services.length} خدمات`)
                  : l3(language, 'Fauteuil prêt', 'Chair ready', 'المحطة جاهزة')
              }
              summary={
                appointments.length > 0
                  ? l3(
                      language,
                      `${inChairCount} prestation(s) active(s) au fauteuil sur ${appointments.length} créneau(x) du jour.`,
                      `${inChairCount} active chair session(s) across ${appointments.length} scheduled booking(s).`,
                      `${inChairCount} جلسة نشطة حالياً من أصل ${appointments.length} مواعيد مجدولة.`
                    )
                  : l3(
                      language,
                      `Agenda ouvert sans attente. ${services.length} soin(s) disponible(s) à la carte et ${members.length} fiche(s) client.`,
                      `Agenda open with no wait. ${services.length} service(s) on menu and ${members.length} client profile(s).`,
                      `الجدول متاح دون انتظار. ${services.length} خدمة متوفرة و${members.length} ملف زبون.`
                    )
              }
              stats={[
                { value: inChairCount, label: l3(language, 'En fauteuil', 'In chair', 'قيد الخدمة') },
                { value: appointments.length, label: l3(language, 'Rendez-vous', 'Bookings', 'المواعيد') },
                { value: services.length, label: l3(language, 'Prestations', 'Services', 'الخدمات') },
              ]}
              targetScreen={stylistTarget}
            />
          }
          priorityChildren={
            <HomePreviewCard
              config={{
                id: 'salon-agenda-staff',
                tone: 'terracotta',
                title: l3(language, 'Rendez-vous', 'Appointments', 'المواعيد'),
                icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
                statusHint: workspaceStatusHints.scheduleHint,
                items: apptRows,
                targetScreen: 'scheduler',
                emptyTitle: l3(language, 'Aucun rendez-vous prévu.', 'No appointments booked.', 'لا توجد مواعيد محجوزة.'),
                emptyCtaLabel: l3(language, 'Voir agenda', 'Open agenda', 'فتح المواعيد'),
              }}
            />
          }
        />

        <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

        <HomeOperationalRow title={l3(language, 'Agenda & Fichier Clients', 'Salon Spaces', 'أقسام الصالون')}>
          {canAccessScheduler && (
            <HomeKioskCard
              config={{
                id: 'salon-chair-kiosk',
                eyebrow: l3(language, 'Poste praticien', 'Stylist station', 'محطة المختص'),
                title: l3(language, 'Fauteuils & Encaissement Rapide', 'Quick Chair & Walk-ins', 'إدارة الكراسي والزبائن'),
                ctaLabel: l3(language, 'Ouvrir les Fauteuils', 'Open Chair Desk', 'فتح محطة الكراسي'),
                icon: <Scissors size={20} strokeWidth={1.8} aria-hidden="true" />,
                metricValue: inChairCount,
                metricLabel: l3(language, 'En fauteuil', 'In chair', 'قيد الخدمة'),
                statusHint: { value: String(inChairCount), label: l3(language, 'en cours', 'in chair', 'قيد الخدمة') },
                items: apptRows.slice(0, 3),
                targetScreen: 'scheduler',
              }}
            />
          )}
          {canAccessMembers && (
            <HomePreviewCard
              config={{
                id: 'salon-clients-staff',
                tone: 'lavender',
                title: l3(language, 'Clientèle', 'Clients', 'الزبائن'),
                icon: <Users size={20} strokeWidth={1.8} aria-hidden="true" />,
                statusHint: workspaceStatusHints.clientsHint,
                items: clientRows,
                targetScreen: 'members',
                emptyTitle: l3(language, 'Aucun client enregistré.', 'No clients registered.', 'لا يوجد زبائن بعد.'),
                emptyCtaLabel: l3(language, 'Ajouter client', 'Add client', 'إضافة زبون'),
                onEmptyAction: isReadOnlyAuditor ? undefined : onAddMember,
              }}
            />
          )}
          <HomePreviewCard
            config={{
              id: 'salon-services-staff',
              tone: 'brown',
              title: l3(language, 'Carte des Prestations', 'Service Menu', 'قائمة الخدمات'),
              icon: <Scissors size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.servicesHint,
              items: serviceRows,
              targetScreen: canAccessShop ? 'shop' : stylistTarget,
              emptyTitle: l3(language, 'Aucune prestation configurée.', 'No services configured.', 'لا توجد خدمات مضافة.'),
              emptyCtaLabel: l3(language, 'Voir la carte', 'View menu', 'عرض القائمة'),
            }}
          />
        </HomeOperationalRow>
      </HomeShell>
    );
  }

  const ownerPriorityCard = canAccessShop ? (
    <HomePreviewCard
      config={{
        id: 'salon-services',
        tone: 'brown',
        title: l3(language, 'Carte des Prestations', 'Service Menu', 'قائمة الخدمات'),
        icon: <Scissors size={20} strokeWidth={1.8} aria-hidden="true" />,
        statusHint: workspaceStatusHints.servicesHint,
        items: serviceRows,
        targetScreen: 'shop',
        emptyTitle: l3(language, 'Aucune prestation configurée.', 'No services configured.', 'لا توجد خدمات مضافة.'),
        emptyCtaLabel: l3(language, 'Configurer la carte', 'Manage menu', 'إدارة الخدمات'),
      }}
    />
  ) : null;

  const ownerDashboardTarget = canAccessDashboard
    ? 'dashboard'
    : canAccessScheduler
    ? 'scheduler'
    : canAccessShop
    ? 'shop'
    : 'home';

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget={ownerDashboardTarget}
      dashboardIcon={<BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />}
      testId="home-appointment-owner"
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.appointment_service}
        heroChildren={
          <HomeHealthCard
            state={appointmentHealth.state}
            headline={appointmentHealth.headline}
            summary={appointmentHealth.summary}
            appStatusLabel={appointmentHealth.appStatusLabel}
            ctaLabel={appointmentHealth.ctaLabel}
            onCtaClick={appointmentHealth.onCtaClick}
            checks={appointmentHealth.checks}
            stats={[
              {
                id: 'booked',
                value: appointmentHealth.bookedCount,
                label: l3(language, 'Rendez-vous', 'Booked', 'المواعيد'),
                onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
              },
              {
                id: 'unpaid',
                value: appointmentHealth.unpaidItems.length,
                label: l3(language, 'À encaisser', 'Unpaid', 'غير مدفوع'),
                dropdownTitle: l3(language, 'Prestations à encaisser', 'Unpaid visits', 'زيارات غير مدفوعة'),
                dropdownItems: appointmentHealth.unpaidItems,
                dropdownEmptyLabel: l3(language, 'Aucun ticket en attente.', 'All visits settled.', 'كل الفواتير مسددة.'),
                dropdownFooterLabel: canAccessFinance ? l3(language, 'Ouvrir finance', 'Open finance', 'فتح المالية') : undefined,
                onDropdownFooterClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
              },
              {
                id: 'on-floor',
                value: appointmentHealth.onFloorCount,
                label: l3(language, 'En poste', 'On floor', 'في الخدمة'),
                dropdownTitle: l3(language, 'Praticiens actifs', 'Team on floor', 'المختصون في الخدمة'),
                dropdownItems: appointmentHealth.teamItems,
                dropdownEmptyLabel: l3(language, 'Aucun praticien pointé.', 'No staff clocked in.', 'لا يوجد مختصون حالياً.'),
              },
            ]}
          />
        }
        priorityTitle={l3(language, 'Carte & Prestations Phares', 'Featured Service Menu', 'الخدمات والأسعار')}
        priorityChildren={ownerPriorityCard}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces du Salon', 'Salon Workspaces', 'أقسام الصالون')}
        displacedPriorityCard={ownerPriorityCard}
      >
        {canAccessScheduler && (
          <HomePreviewCard
            config={{
              id: 'salon-scheduler',
              tone: 'terracotta',
              title: l3(language, 'Agenda & Rendez-vous', 'Agenda & Schedule', 'جدول المواعيد'),
              icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.scheduleHint,
              items: apptRows,
              targetScreen: 'scheduler',
              emptyTitle: l3(language, 'Aucun rendez-vous.', 'No appointments yet.', 'لا توجد مواعيد.'),
              emptyCtaLabel: l3(language, 'Ouvrir agenda', 'Open agenda', 'فتح المواعيد'),
            }}
          />
        )}

        {canAccessMembers && (
          <HomePreviewCard
            config={{
              id: 'salon-clients',
              tone: 'lavender',
              title: l3(language, 'Fichier Clientèle', 'Client Directory', 'دليل الزبائن'),
              icon: <Users size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.clientsHint,
              items: clientRows,
              targetScreen: 'members',
              emptyTitle: l3(language, 'Aucun client enregistré.', 'No clients yet.', 'لا يوجد زبائن بعد.'),
              emptyCtaLabel: l3(language, 'Nouveau client', 'Add client', 'إضافة زبون'),
              onEmptyAction: isReadOnlyAuditor ? undefined : onAddMember,
            }}
          />
        )}

        {canAccessFinance && (
          <HomePreviewCard
            config={{
              id: 'salon-finance',
              tone: 'brown',
              title: l3(language, 'Commissions & Trésorerie', 'Payouts & Finance', 'العمولات والمالية'),
              icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.financeHint,
              items: appointments
                .filter((a) => a.isPaid)
                .slice(0, 3)
                .map((a) => ({
                  id: `fin-${a.id}`,
                  primary: a.clientName,
                  secondary: `${a.staffName} · ${a.serviceName}`,
                  trailing: formatMoney((a.price || 0) + (a.retailProductsTotal || 0), currency),
                  statusTone: 'positive',
                })),
              targetScreen: 'finance',
              emptyTitle: l3(language, 'Aucune transaction finalisée.', 'No settled tickets yet.', 'لا توجد معاملات مسددة.'),
              emptyCtaLabel: l3(language, 'Ouvrir finance', 'Open finance', 'فتح المالية'),
            }}
          />
        )}

        {canAccessHistory && (
          <HomePreviewCard
            config={{
              id: 'salon-history',
              tone: 'lavender',
              title: l3(language, 'Historique des Soins', 'Visit History', 'سجل الزيارات'),
              icon: <History size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.historyHint,
              items: appointments
                .filter((a) => a.status === 'Completed')
                .slice(0, 3)
                .map((a) => ({
                  id: `hist-${a.id}`,
                  primary: a.serviceName,
                  secondary: `${a.clientName} · ${a.date}`,
                  trailing: a.staffName,
                  statusTone: 'neutral',
                })),
              targetScreen: 'history',
              emptyTitle: l3(language, 'Aucune visite clôturée.', 'No completed visits yet.', 'لا توجد زيارات منتهية.'),
              emptyCtaLabel: l3(language, 'Voir historique', 'View history', 'عرض السجل'),
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};

// ============================================================================
// 3. POS & INVENTORY (pos_inventory)
// ============================================================================
export const PosHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessShop = useCanAccessScreen('shop');
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessRegistrations = useCanAccessScreen('registrations');
  const canAccessFinance = useCanAccessScreen('finance');
  const canAccessHistory = useCanAccessScreen('history');
  const canAccessDashboard = useCanAccessScreen('dashboard');
  const { role, currency, branchName, products, sales, parkedOrders, staff, members, networkMode, isSyncing } = useAtriumSelector(
    (s) => ({
      role: s.activePosRole || 'owner',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'Boutique',
      products: selectCurrentProductsFromState(s),
      sales: selectCurrentSalesFromState(s),
      parkedOrders: selectCurrentParkedOrdersFromState(s),
      staff: selectCurrentStaffFromState(s),
      members: selectCurrentMembersFromState(s),
      networkMode: s.networkMode || 'online',
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stockQuantity <= p.reorderLevel),
    [products]
  );

  const totalSalesAmount = useMemo(
    () =>
      sales
        .filter((s) => s.status !== 'Voided' && s.status !== 'Refunded')
        .reduce((sum, s) => sum + (s.totalAmount || 0), 0),
    [sales]
  );

  const saleRows: HomePreviewRow[] = useMemo(
    () =>
      sales.slice(0, 4).map((s) => ({
        id: s.id,
        primary: s.memberName || l3(language, 'Client comptoir', 'Walk-in customer', 'زبون عابر'),
        secondary: [`${s.items?.length || 0} art.`, s.paymentMethod, s.createdAt?.slice(11, 16)]
          .filter(Boolean)
          .join(' · '),
        trailing: formatMoney(s.totalAmount, currency),
        statusTone: s.status === 'Refunded' ? 'danger' : 'positive',
      })),
    [sales, currency, language]
  );

  const stockRows: HomePreviewRow[] = useMemo(() => {
    const sorted = [...products].sort((a, b) => a.stockQuantity - b.stockQuantity);
    return sorted.slice(0, 4).map((p) => ({
      id: p.id,
      primary: p.name,
      secondary: [p.sku, p.category].filter(Boolean).join(' · '),
      trailing: `${p.stockQuantity} ${p.unit || 'u'}`,
      statusTone:
        p.stockQuantity <= 0
          ? 'danger'
          : p.stockQuantity <= p.reorderLevel
          ? 'warning'
          : 'positive',
    }));
  }, [products]);

  const parkedRows: HomePreviewRow[] = useMemo(
    () =>
      parkedOrders.slice(0, 3).map((po) => ({
        id: po.id,
        primary: po.referenceName || po.customerName || l3(language, 'Panier suspendu', 'Parked ticket', 'سلة معلقة'),
        secondary: `${po.items?.length || 0} ${l3(language, 'articles', 'items', 'عناصر')}`,
        trailing: formatMoney(po.totalAmount, currency),
        statusTone: 'warning',
      })),
    [parkedOrders, currency, language]
  );

  const historique = useMemo(
    () =>
      buildPosHistorique({
        language,
        currency,
        branchName,
        sales,
        parkedOrders,
        products,
        staff,
        members,
      }),
    [language, currency, branchName, sales, parkedOrders, products, staff, members]
  );

  const quickActions: HomeQuickAction[] = [
    {
      id: 'open-register',
      label: l3(language, 'Ouvrir la Caisse POS', 'Open POS Register', 'فتح صندوق البيع'),
      icon: <ShoppingBag size={20} strokeWidth={1.8} aria-hidden="true" />,
      targetScreen: 'shop',
      onClick: () => setScreenAction('shop'),
    },
    {
      id: 'open-inventory',
      label: l3(language, 'Contrôler le stock', 'Check inventory', 'مراقبة المخزون'),
      icon: <Boxes size={20} strokeWidth={1.8} aria-hidden="true" />,
      targetScreen: 'scheduler',
      onClick: () => setScreenAction('scheduler'),
    },
    {
      id: 'open-orders',
      label: l3(language, 'Commandes & Tickets', 'Orders & Tickets', 'الطلبات والفواتير'),
      icon: <ClipboardList size={20} strokeWidth={1.8} aria-hidden="true" />,
      targetScreen: 'registrations',
      onClick: () => setScreenAction('registrations'),
    },
  ];

  const posHealth = useMemo(() => {
    const sync = buildAppSyncCheck(networkMode, isSyncing, language);
    const outOfStock = products.filter((p) => p.stockQuantity <= 0);
    const lowStockOnly = products.filter((p) => p.stockQuantity > 0 && p.stockQuantity <= p.reorderLevel);
    const refunded = sales.filter((s) => s.status === 'Refunded' || s.status === 'Voided');
    const onShiftCount = staff.filter((st) => st.isClockedInToday).length;
    const todaySalesCount = sales.filter((s) => s.status !== 'Refunded' && s.status !== 'Voided' && isSameLocalDay(s.createdAt)).length;

    const checks: HomeHealthCheckItem[] = [
      sync.check,
      {
        id: 'stock',
        label: l3(language, 'Stock & réassort', 'Stock levels', 'المخزون'),
        state: outOfStock.length > 0 ? 'unhealthy' : lowStockOnly.length > 0 ? 'attention' : 'healthy',
        detail:
          outOfStock.length > 0
            ? l3(language, `${outOfStock.length} rupture(s) de stock`, `${outOfStock.length} out of stock`, `${outOfStock.length} أصناف نافذة`)
            : lowStockOnly.length > 0
            ? l3(language, `${lowStockOnly.length} article(s) bas`, `${lowStockOnly.length} low stock`, `${lowStockOnly.length} مخزون منخفض`)
            : l3(language, 'Stocks disponibles', 'All stock healthy', 'المخزون جيد'),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'parked',
        label: l3(language, 'Paniers suspendus', 'Parked carts', 'السلال المعلقة'),
        state: parkedOrders.length >= 5 ? 'unhealthy' : parkedOrders.length > 0 ? 'attention' : 'healthy',
        detail:
          parkedOrders.length > 0
            ? l3(language, `${parkedOrders.length} panier(s) en attente`, `${parkedOrders.length} awaiting checkout`, `${parkedOrders.length} بانتظار الإغلاق`)
            : l3(language, 'Caisse fluide', 'No parked carts', 'لا توجد سلال معلقة'),
        onClick: canAccessShop ? () => setScreenAction('shop') : undefined,
      },
      {
        id: 'refunds',
        label: l3(language, 'Retours & annulations', 'Refunds & voids', 'المرتجعات'),
        state: sales.length > 0 && refunded.length / sales.length >= 0.15 ? 'unhealthy' : refunded.length > 0 ? 'attention' : 'healthy',
        detail:
          refunded.length > 0
            ? l3(language, `${refunded.length} ticket(s) annulés/remboursés`, `${refunded.length} refunded/voided`, `${refunded.length} ملغى أو مسترجع`)
            : l3(language, 'Aucun retour anormal', 'No unusual voids', 'لا توجد مرتجعات'),
        onClick: canAccessRegistrations ? () => setScreenAction('registrations') : undefined,
      },
      {
        id: 'team',
        label: l3(language, 'Équipe caisse', 'Register team', 'فريق الصندوق'),
        state: staff.length > 0 && onShiftCount === 0 ? 'attention' : 'healthy',
        detail:
          staff.length > 0
            ? l3(language, `${onShiftCount}/${staff.length} en poste`, `${onShiftCount}/${staff.length} on shift`, `${onShiftCount}/${staff.length} في الخدمة`)
            : l3(language, 'Catalogue prêt', 'Terminal ready', 'الصندوق جاهز'),
      },
    ];

    const isFreshEmpty = products.length === 0 && sales.length === 0 && parkedOrders.length === 0;
    const state = resolveHealthVerdict(checks, isFreshEmpty, sync.isOffline);

    let headline = l3(language, 'En bonne santé', 'Healthy', 'حالة ممتازة');
    let summary = l3(language, 'Caisse synchronisée et niveaux de stock sains.', 'Register synced and stock levels are healthy.', 'الصندوق متزامن والمخزون في حالة جيدة.');
    let ctaLabel = l3(language, 'Ouvrir la caisse', 'Open register', 'فتح الصندوق');
    let onCtaClick = () => setScreenAction(canAccessShop ? 'shop' : 'dashboard');

    if (state === 'setup') {
      headline = l3(language, 'Prêt à démarrer', 'Ready to start', 'جاهز للبدء');
      summary = l3(language, 'Ajoutez vos articles pour activer le suivi de stock et de caisse.', 'Add products to activate stock and register checks.', 'أضف منتجاتك لتفعيل مراقبة المخزون والصندوق.');
      ctaLabel = l3(language, 'Ouvrir le stock', 'Open inventory', 'فتح المخزون');
      onCtaClick = () => setScreenAction(canAccessScheduler ? 'scheduler' : 'shop');
    } else if (sync.isOffline) {
      headline = l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
      summary = l3(language, 'Hors ligne — les ventes ne sont pas synchronisées.', "Offline — sales aren't syncing.", 'غير متصل — المبيعات لا تُزامن.');
      ctaLabel = l3(language, 'Voir commandes', 'View orders', 'عرض الطلبات');
      onCtaClick = () => setScreenAction('registrations');
    } else if (outOfStock.length > 0) {
      headline = l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
      summary = l3(language, `${outOfStock.length} article(s) en rupture de stock.`, `${outOfStock.length} item(s) out of stock.`, `${outOfStock.length} أصناف نافذة من المخزون.`);
      ctaLabel = l3(language, 'Réapprovisionner', 'Restock items', 'تحديث المخزون');
      onCtaClick = () => setScreenAction(canAccessScheduler ? 'scheduler' : 'shop');
    } else if (parkedOrders.length >= 5) {
      headline = l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
      summary = l3(language, `${parkedOrders.length} paniers suspendus attendent en caisse.`, `${parkedOrders.length} parked carts awaiting checkout.`, `${parkedOrders.length} سلال معلقة بانتظار الدفع.`);
      ctaLabel = l3(language, 'Ouvrir la caisse', 'Open register', 'فتح الصندوق');
      onCtaClick = () => setScreenAction('shop');
    } else if (state === 'attention') {
      headline = l3(language, 'À surveiller', 'Needs attention', 'يحتاج متابعة');
      if (lowStockOnly.length > 0) {
        summary = l3(language, `${lowStockOnly.length} article(s) approchent du seuil de réassort.`, `${lowStockOnly.length} item(s) below reorder level.`, `${lowStockOnly.length} أصناف قريبة من النفاد.`);
        ctaLabel = l3(language, 'Voir le stock', 'Open inventory', 'عرض المخزون');
        onCtaClick = () => setScreenAction(canAccessScheduler ? 'scheduler' : 'shop');
      } else if (parkedOrders.length > 0) {
        summary = l3(language, `${parkedOrders.length} panier(s) suspendu(s) au comptoir.`, `${parkedOrders.length} parked cart(s) waiting.`, `${parkedOrders.length} سلال معلقة حالياً.`);
        ctaLabel = l3(language, 'Reprendre', 'Open register', 'فتح الصندوق');
        onCtaClick = () => setScreenAction('shop');
      } else {
        summary = l3(language, 'Quelques tickets annulés ou équipe à pointer.', 'Check recent voids or register shifts.', 'راجع المرتجعات أو نوبات الفريق.');
        ctaLabel = l3(language, 'Voir journal', 'Open ledger', 'فتح السجل');
        onCtaClick = () => setScreenAction(canAccessHistory ? 'history' : 'registrations');
      }
    }

    const lowStockItems: HomeHealthDropdownItem[] = [...outOfStock, ...lowStockOnly].map((p) => ({
      id: p.id,
      primary: p.name,
      secondary: p.sku || p.category,
      trailing: `${p.stockQuantity} ${p.unit || 'u'}`,
      state: p.stockQuantity <= 0 ? 'unhealthy' : 'attention',
      onClick: () => setScreenAction(canAccessScheduler ? 'scheduler' : 'shop'),
    }));

    const parkedItems: HomeHealthDropdownItem[] = parkedOrders.map((po) => ({
      id: po.id,
      primary: po.referenceName || po.customerName || l3(language, 'Panier suspendu', 'Parked cart', 'سلة معلقة'),
      secondary: `${po.items?.length || 0} ${l3(language, 'articles', 'items', 'عناصر')}`,
      trailing: formatMoney(po.totalAmount, currency),
      state: parkedOrders.length >= 5 ? 'unhealthy' : 'attention',
      onClick: () => setScreenAction('shop'),
    }));

    return {
      state,
      headline,
      summary,
      appStatusLabel: sync.appStatusLabel,
      ctaLabel,
      onCtaClick,
      checks,
      lowStockItems,
      parkedItems,
      todaySalesCount,
    };
  }, [products, sales, parkedOrders, staff, currency, networkMode, isSyncing, language, canAccessScheduler, canAccessShop, canAccessRegistrations, canAccessHistory]);

  const workspaceStatusHints = useMemo(() => {
    const now = new Date();
    const parkedHint: HomeRowStatusHint =
      parkedOrders.length > 0 && parkedOrders[0].createdAt
        ? formatRelativeTime(parkedOrders[0].createdAt, now, language)
        : { value: String(parkedOrders.length), label: l3(language, 'panier', 'parked', 'معلق') };
    const inventoryHint: HomeRowStatusHint = {
      value: String(products.length),
      label: l3(language, 'article', 'SKUs', 'صنف'),
    };
    const latestSale = [...sales].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )[0];
    const ordersHint: HomeRowStatusHint =
      latestSale?.createdAt
        ? formatRelativeTime(latestSale.createdAt, now, language)
        : { value: '0', label: l3(language, 'ticket', 'tickets', 'فاتورة') };
    const todayTotal = sumTodayAmounts(
      sales,
      (s) => s.createdAt,
      (s) => s.totalAmount,
      (s) => s.status !== 'Voided' && s.status !== 'Refunded',
      now
    );
    const financeHint: HomeRowStatusHint =
      todayTotal > 0
        ? { value: formatMoney(todayTotal, currency), label: l3(language, 'auj.', 'today', 'اليوم') }
        : { value: '0', label: l3(language, 'vente', 'sales', 'مبيعة') };
    const onShiftCount = staff.filter((st) => st.isClockedInToday).length;
    const teamHint: HomeRowStatusHint = {
      value: String(onShiftCount),
      label: l3(language, 'en poste', 'on shift', 'في الخدمة'),
    };
    return { parkedHint, inventoryHint, ordersHint, financeHint, teamHint };
  }, [parkedOrders, products, sales, staff, currency, language]);

  if (role === 'staff' || role === 'waiter' || role === 'kitchen' || role === 'cashier') {
    const isFloorOrKitchen = role === 'waiter' || role === 'kitchen';
    return (
      <HomeShell
        roleKey={role}
        quickActions={quickActions}
        dashboardTarget={role === 'kitchen' ? 'registrations' : 'shop'}
        dashboardLabel={
          role === 'kitchen'
            ? l3(language, 'Écran Cuisine', 'Kitchen Display', 'شاشة التحضير')
            : role === 'waiter'
            ? l3(language, 'Prise de Commande', 'Table Orders', 'طلبات الطاولة')
            : l3(language, 'Ouvrir la Caisse', 'Open Register', 'فتح الصندوق')
        }
        dashboardIcon={
          role === 'kitchen'
            ? <ClipboardList size={18} strokeWidth={1.75} aria-hidden="true" />
            : <ShoppingBag size={18} strokeWidth={1.75} aria-hidden="true" />
        }
        testId="home-pos-staff"
      >
        <HomeHeroRow
          ratio={CATEGORY_HOME_RATIO.pos_inventory}
          priorityTitle={l3(language, 'Tickets & Commandes', 'Recent Register Tickets', 'الطلبات الحديثة')}
          heroChildren={
            <HomeAnchorCard
              eyebrow={l3(language, 'Boutique · Caisse', 'Store · Register', 'المتجر · الصندوق')}
              headline={
                parkedOrders.length > 0
                  ? l3(
                      language,
                      `${parkedOrders.length} panier${parkedOrders.length > 1 ? 's' : ''} suspendu${parkedOrders.length > 1 ? 's' : ''}`,
                      `${parkedOrders.length} parked cart${parkedOrders.length > 1 ? 's' : ''}`,
                      `${parkedOrders.length} سلال معلقة`
                    )
                  : lowStockProducts.length > 0
                  ? l3(
                      language,
                      `${lowStockProducts.length} alerte${lowStockProducts.length > 1 ? 's' : ''} stock`,
                      `${lowStockProducts.length} low stock`,
                      `${lowStockProducts.length} نقص مخزون`
                    )
                  : sales.length > 0
                  ? l3(
                      language,
                      `${sales.length} vente${sales.length > 1 ? 's' : ''} du jour`,
                      `${sales.length} today sale${sales.length > 1 ? 's' : ''}`,
                      `${sales.length} مبيعات اليوم`
                    )
                  : l3(language, 'Caisse ouverte', 'Register ready', 'الصندوق جاهز')
              }
              summary={
                lowStockProducts.length > 0 || parkedOrders.length > 0
                  ? l3(
                      language,
                      `${parkedOrders.length} panier(s) suspendu(s) au comptoir et ${lowStockProducts.length} article(s) sous seuil d’alerte.`,
                      `${parkedOrders.length} parked order(s) at register and ${lowStockProducts.length} low-stock SKU(s).`,
                      `${parkedOrders.length} سلال معلقة في الصندوق و${lowStockProducts.length} أصناف منخفضة المخزون.`
                    )
                  : isFloorOrKitchen
                  ? l3(
                      language,
                      `${products.length} articles disponibles et ${sales.length} commande(s) traitée(s) ce jour.`,
                      `${products.length} menu SKUs active and ${sales.length} order(s) handled today.`,
                      `${products.length} أصناف متوفرة و${sales.length} طلبات معالجة اليوم.`
                    )
                  : l3(
                      language,
                      `Rayons approvisionnés (${products.length} articles) et ${formatMoney(totalSalesAmount, currency)} encaissés sur ${sales.length} ticket(s).`,
                      `Shelves stocked (${products.length} SKUs) and ${formatMoney(totalSalesAmount, currency)} collected across ${sales.length} ticket(s).`,
                      `المخزون متوفر (${products.length} صنف) و${formatMoney(totalSalesAmount, currency)} محصلة عبر ${sales.length} فواتير.`
                    )
              }
              stats={[
                { value: parkedOrders.length, label: l3(language, 'Suspendus', 'Parked', 'معلقة') },
                { value: sales.length, label: l3(language, 'Tickets', 'Tickets', 'الفواتير') },
                { value: lowStockProducts.length, label: l3(language, 'Stock bas', 'Low stock', 'نقص مخزون') },
              ]}
              targetScreen={role === 'kitchen' ? 'registrations' : 'shop'}
            />
          }
          priorityChildren={
            <HomePreviewCard
              config={{
                id: 'pos-orders-staff',
                tone: 'terracotta',
                title: l3(language, 'Tickets & Commandes', 'Recent Tickets', 'الطلبات الحديثة'),
                icon: <Receipt size={20} strokeWidth={1.8} aria-hidden="true" />,
                statusHint: workspaceStatusHints.ordersHint,
                items: saleRows,
                targetScreen: 'registrations',
                emptyTitle: l3(language, 'Aucune vente enregistrée.', 'No sales recorded yet.', 'لا توجد مبيعات بعد.'),
                emptyCtaLabel: !isReadOnlyAuditor && canAccessShop ? l3(language, 'Nouvelle vente', 'New sale', 'بيع جديد') : undefined,
                onEmptyAction: !isReadOnlyAuditor && canAccessShop ? () => setScreenAction('shop') : undefined,
              }}
            />
          }
        />

        <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

        <HomeOperationalRow title={l3(language, 'Commandes & Rayon', 'Store Modules', 'المخزون والفريق')}>
          <HomeKioskCard
            config={{
              id: 'pos-register-kiosk',
              eyebrow: l3(language, 'Caisse active', 'Active terminal', 'الصندوق النشط'),
              title: l3(language, 'Terminal Point de Vente', 'Quick Checkout Register', 'محطة البيع السريع'),
              ctaLabel: l3(language, 'Ouvrir la Caisse', 'Launch Register', 'تشغيل الصندوق'),
              icon: <ShoppingBag size={20} strokeWidth={1.8} aria-hidden="true" />,
              metricValue: parkedOrders.length,
              metricLabel: l3(language, 'En attente', 'Parked', 'معلقة'),
              statusHint: workspaceStatusHints.parkedHint,
              items: parkedRows,
              targetScreen: 'shop',
            }}
          />
          {canAccessScheduler && (
            <HomePreviewCard
              config={{
                id: 'pos-stock-staff',
                tone: 'lavender',
                title: l3(language, 'État du Stock', 'Inventory Levels', 'حالة المخزون'),
                icon: <Boxes size={20} strokeWidth={1.8} aria-hidden="true" />,
                statusHint: workspaceStatusHints.inventoryHint,
                items: stockRows,
                targetScreen: 'scheduler',
                emptyTitle: l3(language, 'Catalogue vide.', 'No products in stock.', 'لا توجد منتجات.'),
                emptyCtaLabel: l3(language, 'Voir stock', 'View inventory', 'عرض المخزون'),
              }}
            />
          )}
          {canAccessShop && (
            <HomePreviewCard
              config={{
                id: 'pos-parked-staff',
                tone: 'brown',
                title: l3(language, 'Paniers Suspendus', 'Parked Orders', 'السلال المعلقة'),
                icon: <ShoppingBag size={20} strokeWidth={1.8} aria-hidden="true" />,
                statusHint: workspaceStatusHints.parkedHint,
                items: parkedRows,
                targetScreen: 'shop',
                emptyTitle: l3(language, 'Aucun panier suspendu.', 'No parked carts.', 'لا توجد سلال معلقة.'),
                emptyCtaLabel: l3(language, 'Ouvrir caisse', 'Open POS', 'فتح الصندوق'),
              }}
            />
          )}
        </HomeOperationalRow>
      </HomeShell>
    );
  }

  const ownerPriorityCard = canAccessShop ? (
    <HomePreviewCard
      config={{
        id: 'pos-parked',
        tone: 'brown',
        title: l3(language, 'Paniers Suspendus & Caisse', 'Live Register & Parked', 'الصندوق والطلبات المعلقة'),
        icon: <ShoppingBag size={20} strokeWidth={1.8} aria-hidden="true" />,
        statusHint: workspaceStatusHints.parkedHint,
        items: parkedRows,
        targetScreen: 'shop',
        emptyTitle: l3(language, 'Aucun panier en attente.', 'No parked carts right now.', 'لا توجد سلال معلقة.'),
        emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Ouvrir la caisse', 'Open register', 'فتح الصندوق') : undefined,
      }}
    />
  ) : canAccessRegistrations ? (
    <HomePreviewCard
      config={{
        id: 'pos-orders-priority',
        tone: 'brown',
        title: l3(language, 'Commandes & Ventes', 'Orders & Receipts', 'الطلبات والمبيعات'),
        icon: <ClipboardList size={20} strokeWidth={1.8} aria-hidden="true" />,
        statusHint: workspaceStatusHints.ordersHint,
        items: saleRows,
        targetScreen: 'registrations',
        emptyTitle: l3(language, 'Aucune commande récente.', 'No recent orders.', 'لا توجد طلبات حديثة.'),
        emptyCtaLabel: l3(language, 'Voir commandes', 'View orders', 'عرض الطلبات'),
      }}
    />
  ) : null;

  return (
    <HomeShell
      roleKey={role}
      quickActions={quickActions}
      dashboardTarget="dashboard"
      dashboardIcon={<BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />}
      testId="home-pos-owner"
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.pos_inventory}
        heroChildren={
          <HomeHealthCard
            state={posHealth.state}
            headline={posHealth.headline}
            summary={posHealth.summary}
            appStatusLabel={posHealth.appStatusLabel}
            ctaLabel={posHealth.ctaLabel}
            onCtaClick={posHealth.onCtaClick}
            checks={posHealth.checks}
            stats={[
              {
                id: 'sales-today',
                value: posHealth.todaySalesCount,
                label: l3(language, 'Ventes jour', 'Sales today', 'مبيعات اليوم'),
                onClick: canAccessRegistrations ? () => setScreenAction('registrations') : undefined,
              },
              {
                id: 'low-stock',
                value: posHealth.lowStockItems.length,
                label: l3(language, 'Stock bas', 'Low stock', 'نقص مخزون'),
                dropdownTitle: l3(language, 'Articles à réapprovisionner', 'Low & out of stock', 'أصناف بحاجة لتوريد'),
                dropdownItems: posHealth.lowStockItems,
                dropdownEmptyLabel: l3(language, 'Tous les articles sont en stock.', 'All items well stocked.', 'المخزون مكتمل.'),
                dropdownFooterLabel: canAccessScheduler ? l3(language, 'Ouvrir le stock', 'Open inventory', 'فتح المخزون') : undefined,
                onDropdownFooterClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
              },
              {
                id: 'parked',
                value: posHealth.parkedItems.length,
                label: l3(language, 'Suspendus', 'Parked', 'معلقة'),
                dropdownTitle: l3(language, 'Paniers suspendus', 'Parked carts', 'السلال المعلقة'),
                dropdownItems: posHealth.parkedItems,
                dropdownEmptyLabel: l3(language, 'Aucun panier en attente.', 'No parked carts.', 'لا توجد سلال معلقة.'),
                dropdownFooterLabel: canAccessShop ? l3(language, 'Ouvrir la caisse', 'Open register', 'فتح الصندوق') : undefined,
                onDropdownFooterClick: canAccessShop ? () => setScreenAction('shop') : undefined,
              },
            ]}
          />
        }
        priorityTitle={l3(language, 'Paniers Suspendus & Comptoir', 'Live Register & Parked', 'الصندوق والطلبات المعلقة')}
        priorityChildren={ownerPriorityCard}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces Magasin', 'Store Workspaces', 'أقسام المتجر')}
        displacedPriorityCard={ownerPriorityCard}
      >
        {canAccessScheduler && (
          <HomePreviewCard
            config={{
              id: 'pos-inventory',
              tone: 'terracotta',
              title: l3(language, 'Stocks & Réassort', 'Inventory & Alerts', 'المخزون والتنبيهات'),
              icon: <Boxes size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.inventoryHint,
              items: stockRows,
              targetScreen: 'scheduler',
              emptyTitle: l3(language, 'Aucun article référencé.', 'No inventory items yet.', 'لا توجد أصناف.'),
              emptyCtaLabel: !isReadOnlyAuditor
                ? l3(language, 'Gérer stock', 'Manage stock', 'إدارة المخزون')
                : l3(language, 'Voir stock', 'View inventory', 'عرض المخزون'),
            }}
          />
        )}

        {canAccessRegistrations && (
          <HomePreviewCard
            config={{
              id: 'pos-orders',
              tone: 'lavender',
              title: l3(language, 'Commandes & Ventes', 'Orders & Receipts', 'الطلبات والمبيعات'),
              icon: <ClipboardList size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.ordersHint,
              items: saleRows,
              targetScreen: 'registrations',
              emptyTitle: l3(language, 'Aucune commande récente.', 'No recent orders.', 'لا توجد طلبات حديثة.'),
              emptyCtaLabel: l3(language, 'Voir commandes', 'View orders', 'عرض الطلبات'),
            }}
          />
        )}

        {canAccessFinance && (
          <HomePreviewCard
            config={{
              id: 'pos-finance',
              tone: 'brown',
              title: l3(language, 'Trésorerie & Clôture', 'Finance & Z-Close', 'المالية وإغلاق الصندوق'),
              icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.financeHint,
              items: saleRows.slice(0, 3),
              targetScreen: 'finance',
              emptyTitle: l3(language, 'Aucun encaissement à afficher.', 'No financial entries yet.', 'لا توجد قيود مالية.'),
              emptyCtaLabel: l3(language, 'Ouvrir finance', 'Open finance', 'فتح المالية'),
            }}
          />
        )}

        {canAccessHistory && (
          <HomePreviewCard
            config={{
              id: 'pos-ledger-staff',
              tone: 'lavender',
              title: l3(language, 'Journal & Équipe Caisse', 'Ledger & Store Team', 'السجل وفريق المتجر'),
              icon: <History size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.teamHint,
              items: staff.slice(0, 3).map((st) => ({
                id: st.id,
                primary: st.fullName,
                secondary: st.assignedRegisterId || st.role,
                trailing: st.isClockedInToday ? l3(language, 'En poste', 'Active', 'نشط') : l3(language, 'Fermé', 'Off', 'مغلق'),
                statusTone: st.isClockedInToday ? 'positive' : 'neutral',
              })),
              targetScreen: 'history',
              emptyTitle: l3(language, 'Aucun journal actif.', 'No ledger logs yet.', 'لا توجد سجلات.'),
              emptyCtaLabel: l3(language, 'Ouvrir journal', 'Open ledger', 'فتح السجل'),
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};

// ============================================================================
// 4. EDUCATION & TRAINING (education_cohort) — 4-Row Bento Home
// ============================================================================
export const EducationHomeView: React.FC<HomeViewProps> = () => {
  const { language } = useTranslation();
  const isReadOnlyAuditor = useIsReadOnlyAuditor();
  const canAccessScheduler = useCanAccessScreen('scheduler');
  const canAccessMembers = useCanAccessScreen('members');
  const canAccessShop = useCanAccessScreen('shop');
  const canAccessWebsite = useCanAccessScreen('website');
  const canAccessFinance = useCanAccessScreen('finance');
  const canAccessDashboard = useCanAccessScreen('dashboard');
  const {
    role,
    currency,
    branchName,
    students,
    cohorts,
    sessions,
    admissions,
    enrollments,
    networkMode,
    isSyncing,
  } = useAtriumSelector(
    (s) => ({
      role: s.activeEducationRole || 'owner',
      currency: selectCurrentBusinessConfigFromState(s).currency || 'DZD',
      branchName: selectCurrentBranchFromState(s)?.name || 'Académie',
      students: selectCurrentEduStudentsFromState(s),
      cohorts: selectCurrentEduCohortsFromState(s),
      sessions: selectCurrentEduSessionsFromState(s),
      admissions: selectCurrentEduAdmissionsFromState(s),
      enrollments: selectCurrentEduEnrollmentsFromState(s),
      networkMode: s.networkMode || 'online',
      isSyncing: Boolean(s.isSyncing),
    }),
    shallowEqualObjects
  );

  const outstandingTuition = useMemo(
    () => enrollments.reduce((sum, e) => sum + (e.balanceDue || 0), 0),
    [enrollments]
  );

  const sessionRows: HomePreviewRow[] = useMemo(
    () =>
      sessions.slice(0, 4).map((ses) => ({
        id: ses.id,
        primary: ses.cohortName,
        secondary: [ses.instructorName, ses.classroomName || 'Salle', ses.date].filter(Boolean).join(' · '),
        trailing: `${ses.startTime}–${ses.endTime}`,
        statusTone: ses.status === 'InProgress' ? 'positive' : ses.status === 'Cancelled' ? 'danger' : 'warning',
      })),
    [sessions]
  );

  const studentRows: HomePreviewRow[] = useMemo(
    () =>
      students.slice(0, 4).map((st) => ({
        id: st.id,
        primary: st.fullName,
        secondary: [st.schoolGrade || st.phone, st.attendanceRatePercent !== undefined ? `${st.attendanceRatePercent}%` : '']
          .filter(Boolean)
          .join(' · '),
        trailing: st.status,
        statusTone: st.status === 'Active' ? 'positive' : st.status === 'Suspended' ? 'danger' : 'neutral',
      })),
    [students]
  );

  const cohortRows: HomePreviewRow[] = useMemo(
    () =>
      cohorts.slice(0, 3).map((co) => ({
        id: co.id,
        primary: co.name,
        secondary: [co.courseTitle, co.scheduleSummary].filter(Boolean).join(' · '),
        trailing: `${co.enrolledCount}/${co.maxStudents}`,
        statusTone: co.status === 'InProgress' ? 'positive' : co.status === 'Enrolling' ? 'warning' : 'neutral',
      })),
    [cohorts]
  );

  const admissionRows: HomePreviewRow[] = useMemo(
    () =>
      admissions.slice(0, 3).map((ad) => ({
        id: ad.id,
        primary: ad.studentName,
        secondary: [ad.desiredCourseTitle, ad.phone].filter(Boolean).join(' · '),
        trailing: ad.stage,
        statusTone: ad.stage === 'Admitted' || ad.stage === 'Enrolled' ? 'positive' : ad.stage === 'Declined' ? 'danger' : 'warning',
      })),
    [admissions]
  );

  const historique = useMemo(
    () =>
      buildEducationHistorique({
        language,
        currency,
        branchName,
        role,
        sessions,
        admissions,
        enrollments,
        cohorts,
        students,
      }),
    [language, currency, branchName, role, sessions, admissions, enrollments, cohorts, students]
  );

  const quickActions: HomeQuickAction[] = [
    {
      id: 'edu-timetable',
      label: l3(language, 'Emploi du temps', 'Timetable', 'الجدول الزمني'),
      icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
      targetScreen: 'scheduler',
      onClick: () => setScreenAction('scheduler'),
    },
    {
      id: 'edu-admissions',
      label: l3(language, 'Nouvelle admission', 'New admission', 'طلب قبول جديد'),
      icon: <ClipboardList size={20} strokeWidth={1.8} aria-hidden="true" />,
      targetScreen: 'website',
      onClick: () => openWebsiteInboxAction('admissions'),
    },
    {
      id: 'edu-cohorts',
      label: l3(language, 'Cohortes & Groupes', 'Cohorts & Batches', 'الأفواج والدورات'),
      icon: <GraduationCap size={20} strokeWidth={1.8} aria-hidden="true" />,
      targetScreen: 'shop',
      onClick: () => setScreenAction('shop'),
    },
  ];

  const educationHealth = useMemo(() => {
    const sync = buildAppSyncCheck(networkMode, isSyncing, language);
    const overdueEnrollments = enrollments.filter((e) => e.paymentStatus === 'Overdue');
    const dueEnrollments = enrollments.filter((e) => (e.balanceDue || 0) > 0);
    const pendingAdmissions = admissions.filter((a) => a.stage !== 'Admitted' && a.stage !== 'Enrolled' && a.stage !== 'Declined');
    const cancelledSessions = sessions.filter((ses) => ses.status === 'Cancelled');
    const suspendedStudents = students.filter((st) => st.status === 'Suspended');
    const activeStudentsCount = students.filter((st) => st.status === 'Active').length;

    const checks: HomeHealthCheckItem[] = [
      sync.check,
      {
        id: 'tuition',
        label: l3(language, 'Frais de scolarité', 'Tuition payments', 'الرسوم الدراسية'),
        state: overdueEnrollments.length > 0 ? 'unhealthy' : dueEnrollments.length > 0 ? 'attention' : 'healthy',
        detail:
          overdueEnrollments.length > 0
            ? l3(language, `${overdueEnrollments.length} échéance(s) en retard`, `${overdueEnrollments.length} overdue`, `${overdueEnrollments.length} متأخرة`)
            : dueEnrollments.length > 0
            ? l3(language, `${dueEnrollments.length} solde(s) à percevoir`, `${dueEnrollments.length} balance(s) due`, `${dueEnrollments.length} أرصدة مستحقة`)
            : l3(language, 'Paiements à jour', 'Tuition up to date', 'الرسوم منتظمة'),
        onClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
      },
      {
        id: 'admissions',
        label: l3(language, 'Admissions', 'Admissions', 'طلبات القبول'),
        state: pendingAdmissions.length >= 5 ? 'unhealthy' : pendingAdmissions.length > 0 ? 'attention' : 'healthy',
        detail:
          pendingAdmissions.length > 0
            ? l3(language, `${pendingAdmissions.length} dossier(s) à traiter`, `${pendingAdmissions.length} pending review`, `${pendingAdmissions.length} بانتظار المراجعة`)
            : l3(language, 'Aucun dossier en attente', 'No backlog', 'لا توجد طلبات معلقة'),
        onClick: canAccessWebsite ? () => openWebsiteInboxAction('admissions') : undefined,
      },
      {
        id: 'sessions',
        label: l3(language, 'Emploi du temps', 'Sessions', 'الحصص'),
        state: cancelledSessions.length > 0 ? 'unhealthy' : 'healthy',
        detail:
          cancelledSessions.length > 0
            ? l3(language, `${cancelledSessions.length} séance(s) annulée(s)`, `${cancelledSessions.length} cancelled`, `${cancelledSessions.length} حصص ملغاة`)
            : l3(language, 'Planning maintenu', 'Timetable on track', 'الجدول منتظم'),
        onClick: canAccessScheduler ? () => setScreenAction('scheduler') : undefined,
      },
      {
        id: 'roster',
        label: l3(language, 'Apprenants', 'Student roster', 'الطلبة'),
        state: suspendedStudents.length > 0 ? 'attention' : 'healthy',
        detail:
          suspendedStudents.length > 0
            ? l3(language, `${suspendedStudents.length} dossier(s) suspendu(s)`, `${suspendedStudents.length} suspended`, `${suspendedStudents.length} موقوف`)
            : l3(language, `${activeStudentsCount} apprenant(s) actifs`, `${activeStudentsCount} active learner(s)`, `${activeStudentsCount} طالب نشط`),
        onClick: canAccessMembers ? () => setScreenAction('members') : undefined,
      },
    ];

    const isFreshEmpty = students.length === 0 && cohorts.length === 0 && admissions.length === 0;
    const state = resolveHealthVerdict(checks, isFreshEmpty, sync.isOffline);

    let headline = l3(language, 'En bonne santé', 'Healthy', 'حالة ممتازة');
    let summary = l3(language, 'Scolarité à jour et cours maintenus sans anomalie.', 'Tuition is clear and classes are running smoothly.', 'الرسوم منتظمة والحصص تجري بشكل سليم.');
    let ctaLabel = l3(language, 'Voir le tableau', 'Open dashboard', 'لوحة التحكم');
    let onCtaClick = () => setScreenAction(canAccessDashboard ? 'dashboard' : 'scheduler');

    if (state === 'setup') {
      headline = l3(language, 'Prêt à démarrer', 'Ready to start', 'جاهز للبدء');
      summary = l3(language, 'Créez votre première cohorte et inscrivez vos apprenants.', 'Create your first cohort and enroll students.', 'أنشئ أول فوج وسجّل الطلبة.');
      ctaLabel = l3(language, 'Ouvrir les cohortes', 'Open cohorts', 'فتح الأفواج');
      onCtaClick = () => setScreenAction(canAccessShop ? 'shop' : 'members');
    } else if (sync.isOffline) {
      headline = l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
      summary = l3(language, 'Hors ligne — les modifications ne sont pas synchronisées.', "Offline — changes aren't syncing.", 'غير متصل — التغييرات لا تُزامن.');
      ctaLabel = l3(language, 'Voir planning', 'Open timetable', 'عرض الجدول');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (overdueEnrollments.length > 0) {
      headline = l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
      summary = l3(language, `${overdueEnrollments.length} échéance(s) de scolarité en retard.`, `${overdueEnrollments.length} overdue tuition balance(s).`, `${overdueEnrollments.length} أقساط دراسية متأخرة.`);
      ctaLabel = l3(language, 'Ouvrir finance', 'Open finance', 'فتح المالية');
      onCtaClick = () => setScreenAction(canAccessFinance ? 'finance' : 'members');
    } else if (cancelledSessions.length > 0) {
      headline = l3(language, 'Action requise', 'Unhealthy', 'حالة حرجة');
      summary = l3(language, `${cancelledSessions.length} séance(s) annulée(s) à reprogrammer.`, `${cancelledSessions.length} cancelled session(s) need rescheduling.`, `${cancelledSessions.length} حصص ملغاة تحتاج إعادة جدولة.`);
      ctaLabel = l3(language, 'Voir emploi du temps', 'Open timetable', 'فتح الجدول');
      onCtaClick = () => setScreenAction('scheduler');
    } else if (state === 'attention') {
      headline = l3(language, 'À surveiller', 'Needs attention', 'يحتاج متابعة');
      if (dueEnrollments.length > 0) {
        summary = l3(language, `${formatMoney(outstandingTuition, currency)} restant à percevoir sur ${dueEnrollments.length} dossier(s).`, `${formatMoney(outstandingTuition, currency)} due across ${dueEnrollments.length} enrollment(s).`, `${formatMoney(outstandingTuition, currency)} متبقية عبر ${dueEnrollments.length} ملفات.`);
        ctaLabel = l3(language, 'Voir scolarité', 'Review tuition', 'مراجعة الرسوم');
        onCtaClick = () => setScreenAction(canAccessFinance ? 'finance' : 'members');
      } else {
        summary = l3(language, `${pendingAdmissions.length} candidature(s) attendent une décision.`, `${pendingAdmissions.length} admission(s) waiting for review.`, `${pendingAdmissions.length} طلبات قبول منتظرة.`);
        ctaLabel = l3(language, 'Voir admissions', 'Open admissions', 'فتح القبول');
        onCtaClick = () => openWebsiteInboxAction('admissions');
      }
    }

    const tuitionItems: HomeHealthDropdownItem[] = dueEnrollments.map((en) => ({
      id: en.id,
      primary: en.studentName,
      secondary: en.cohortName,
      trailing: formatMoney(en.balanceDue, currency),
      state: en.paymentStatus === 'Overdue' ? 'unhealthy' : 'attention',
      onClick: () => setScreenAction(canAccessFinance ? 'finance' : 'members'),
    }));

    const admissionItems: HomeHealthDropdownItem[] = pendingAdmissions.map((ad) => ({
      id: ad.id,
      primary: ad.studentName,
      secondary: ad.desiredCourseTitle,
      trailing: ad.stage,
      state: pendingAdmissions.length >= 5 ? 'unhealthy' : 'attention',
      onClick: () => openWebsiteInboxAction('admissions'),
    }));

    return {
      state,
      headline,
      summary,
      appStatusLabel: sync.appStatusLabel,
      ctaLabel,
      onCtaClick,
      checks,
      tuitionItems,
      admissionItems,
      activeStudentsCount,
    };
  }, [enrollments, admissions, sessions, students, cohorts, outstandingTuition, currency, networkMode, isSyncing, language, canAccessFinance, canAccessWebsite, canAccessScheduler, canAccessMembers, canAccessShop, canAccessDashboard]);

  const workspaceStatusHints = useMemo(() => {
    const now = new Date();
    const sessionHint: HomeRowStatusHint = formatNextSlotHint(
      sessions.filter((s) => s.status !== 'Cancelled').map((s) => ({ date: s.date, startTime: s.startTime, endTime: s.endTime })),
      now,
      language,
      l3(language, 'séance', 'classes', 'حصة')
    );
    const activeStudents = students.filter((s) => s.status === 'Active').length;
    const studentsHint: HomeRowStatusHint = {
      value: String(activeStudents),
      label: l3(language, 'actif', 'active', 'نشط'),
    };
    const liveCohorts = cohorts.filter((c) => c.status === 'InProgress').length;
    const cohortsHint: HomeRowStatusHint = {
      value: String(liveCohorts),
      label: l3(language, 'en cours', 'live', 'جارية'),
    };
    const admissionsHint: HomeRowStatusHint = {
      value: String(admissions.length),
      label: l3(language, 'candidat', 'leads', 'مترشح'),
    };
    const financeHint: HomeRowStatusHint =
      outstandingTuition > 0
        ? { value: formatMoney(outstandingTuition, currency), label: l3(language, 'dû', 'due', 'متبقي') }
        : { value: '0', label: l3(language, 'retard', 'overdue', 'متأخر') };
    return { sessionHint, studentsHint, cohortsHint, admissionsHint, financeHint };
  }, [sessions, students, cohorts, admissions, outstandingTuition, currency, language]);

  if (role === 'staff' || role === 'instructor') {
    return (
      <HomeShell
        roleKey={role}
        quickActions={quickActions}
        dashboardTarget="analytics"
        dashboardLabel={l3(language, 'Kiosque Appel', 'Roll Call Kiosk', 'نداء الحضور')}
        dashboardIcon={<Award size={18} strokeWidth={1.75} aria-hidden="true" />}
        testId="home-education-staff"
      >
        <HomeHeroRow
          ratio={CATEGORY_HOME_RATIO.education_cohort}
          priorityTitle={l3(language, 'Emploi du Temps', 'Today Sessions', 'جدول الحصص')}
          heroChildren={
            <HomeAnchorCard
              eyebrow={l3(language, 'Académie · Enseignant', 'Academy · Instructor', 'الأكاديمية · الأستاذ')}
              headline={
                sessions.length > 0
                  ? l3(language, `${sessions.length} séance${sessions.length > 1 ? 's' : ''}`, `${sessions.length} session${sessions.length > 1 ? 's' : ''}`, `${sessions.length} حصص`)
                  : cohorts.length > 0
                  ? l3(language, `${cohorts.length} cohorte${cohorts.length > 1 ? 's' : ''}`, `${cohorts.length} cohort${cohorts.length > 1 ? 's' : ''}`, `${cohorts.length} أفواج`)
                  : students.length > 0
                  ? l3(language, `${students.length} apprenant${students.length > 1 ? 's' : ''}`, `${students.length} student${students.length > 1 ? 's' : ''}`, `${students.length} طلبة`)
                  : l3(language, 'Classe prête', 'Class ready', 'القاعة جاهزة')
              }
              summary={
                sessions.length > 0
                  ? l3(
                      language,
                      `${sessions.length} séance(s) programmée(s) pour ${cohorts.length} cohorte(s) et ${students.length} apprenant(s).`,
                      `${sessions.length} scheduled session(s) across ${cohorts.length} cohort(s) and ${students.length} learner(s).`,
                      `${sessions.length} حصص مبرمجة عبر ${cohorts.length} أفواج و${students.length} طلبة.`
                    )
                  : l3(
                      language,
                      `Emploi du temps calme. ${students.filter((s) => s.status === 'Active').length} apprenant(s) actif(s) dans ${cohorts.length} cohorte(s).`,
                      `Timetable clear. ${students.filter((s) => s.status === 'Active').length} active student(s) in ${cohorts.length} cohort(s).`,
                      `الجدول هادئ. ${students.filter((s) => s.status === 'Active').length} طالب نشط في ${cohorts.length} أفواج.`
                    )
              }
              stats={[
                { value: sessions.length, label: l3(language, 'Séances', 'Sessions', 'الحصص') },
                { value: students.length, label: l3(language, 'Apprenants', 'Students', 'الطلبة') },
                { value: cohorts.length, label: l3(language, 'Cohortes', 'Cohorts', 'الأفواج') },
              ]}
              targetScreen="analytics"
            />
          }
          priorityChildren={
            <HomePreviewCard
              config={{
                id: 'edu-sessions-staff',
                tone: 'terracotta',
                title: l3(language, 'Emploi du Temps', 'Timetable', 'جدول الحصص'),
                icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
                statusHint: workspaceStatusHints.sessionHint,
                items: sessionRows,
                targetScreen: 'scheduler',
                emptyTitle: l3(language, 'Aucune séance planifiée.', 'No sessions scheduled.', 'لا توجد حصص.'),
                emptyCtaLabel: l3(language, 'Voir planning', 'View schedule', 'عرض الجدول'),
              }}
            />
          }
        />

        <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

        <HomeOperationalRow title={l3(language, 'Classes & Apprenants', 'Classes & Learners', 'الأفواج والطلبة')}>
          <HomeKioskCard
            config={{
              id: 'edu-rollcall-kiosk',
              eyebrow: l3(language, 'Feuille de présence', 'Roll call live', 'كشف الحضور'),
              title: l3(language, 'Appel & Pointage de Classe', 'Class Roll Call Kiosk', 'تسجيل حضور الطلبة'),
              ctaLabel: l3(language, 'Faire l’appel', 'Launch Roll Call', 'فتح نداء الحضور'),
              icon: <Award size={20} strokeWidth={1.8} aria-hidden="true" />,
              metricValue: sessions.length,
              metricLabel: l3(language, 'Séances', 'Sessions', 'حصص'),
              statusHint: workspaceStatusHints.sessionHint,
              items: sessionRows.slice(0, 3),
              targetScreen: 'analytics',
            }}
          />
          <HomePreviewCard
            config={{
              id: 'edu-students-staff',
              tone: 'lavender',
              title: l3(language, 'Apprenants', 'Students', 'الطلبة'),
              icon: <Users size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.studentsHint,
              items: studentRows,
              targetScreen: 'members',
              emptyTitle: l3(language, 'Aucun étudiant inscrit.', 'No students enrolled.', 'لا يوجد طلبة.'),
              emptyCtaLabel: l3(language, 'Voir liste', 'View students', 'عرض الطلبة'),
            }}
          />
          <HomePreviewCard
            config={{
              id: 'edu-cohorts-staff',
              tone: 'brown',
              title: l3(language, 'Cohortes & Programmes', 'Cohorts & Batches', 'الأفواج والبرامج'),
              icon: <GraduationCap size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.cohortsHint,
              items: cohortRows,
              targetScreen: 'shop',
              emptyTitle: l3(language, 'Aucune cohorte active.', 'No cohorts created.', 'لا توجد أفواج بعد.'),
              emptyCtaLabel: l3(language, 'Voir cohortes', 'Open cohorts', 'عرض الأفواج'),
            }}
          />
        </HomeOperationalRow>
      </HomeShell>
    );
  }

  const ownerPriorityCard = canAccessScheduler ? (
    <HomePreviewCard
      config={{
        id: 'edu-sessions',
        tone: 'brown',
        title: l3(language, 'Emploi du Temps', 'Timetable & Rooms', 'جدول الحصص والقاعات'),
        icon: <Calendar size={20} strokeWidth={1.8} aria-hidden="true" />,
        statusHint: workspaceStatusHints.sessionHint,
        items: sessionRows,
        targetScreen: 'scheduler',
        emptyTitle: l3(language, 'Aucune séance planifiée.', 'No sessions yet.', 'لا توجد حصص بعد.'),
        emptyCtaLabel: !isReadOnlyAuditor
          ? l3(language, 'Planifier', 'Open timetable', 'فتح الجدول')
          : l3(language, 'Voir planning', 'Open timetable', 'عرض الجدول'),
      }}
    />
  ) : null;

  return (
    <HomeShell
      roleKey="owner"
      quickActions={isReadOnlyAuditor ? quickActions.filter((q) => q.id !== 'edu-admissions') : quickActions}
      dashboardTarget="dashboard"
      dashboardIcon={<BarChart3 size={18} strokeWidth={1.75} aria-hidden="true" />}
      testId="home-education-owner"
    >
      <HomeHeroRow
        ratio={CATEGORY_HOME_RATIO.education_cohort}
        heroChildren={
          <HomeHealthCard
            state={educationHealth.state}
            headline={educationHealth.headline}
            summary={educationHealth.summary}
            appStatusLabel={educationHealth.appStatusLabel}
            ctaLabel={educationHealth.ctaLabel}
            onCtaClick={educationHealth.onCtaClick}
            checks={educationHealth.checks}
            stats={[
              {
                id: 'students',
                value: educationHealth.activeStudentsCount,
                label: l3(language, 'Apprenants', 'Students', 'الطلبة'),
                onClick: canAccessMembers ? () => setScreenAction('members') : undefined,
              },
              {
                id: 'tuition-due',
                value: educationHealth.tuitionItems.length,
                label: l3(language, 'Impayés', 'Tuition due', 'أقساط متبقية'),
                dropdownTitle: l3(language, 'Soldes de scolarité dus', 'Pending tuition balances', 'الأقساط المستحقة'),
                dropdownItems: educationHealth.tuitionItems,
                dropdownEmptyLabel: l3(language, 'Tous les paiements sont à jour.', 'All tuition paid.', 'جميع الرسوم مسددة.'),
                dropdownFooterLabel: canAccessFinance ? l3(language, 'Ouvrir finance', 'Open finance', 'فتح المالية') : undefined,
                onDropdownFooterClick: canAccessFinance ? () => setScreenAction('finance') : undefined,
              },
              {
                id: 'admissions',
                value: educationHealth.admissionItems.length,
                label: l3(language, 'Admissions', 'Admissions', 'القبول'),
                dropdownTitle: l3(language, 'Candidatures en attente', 'Pending admissions', 'طلبات القبول المنتظرة'),
                dropdownItems: educationHealth.admissionItems,
                dropdownEmptyLabel: l3(language, 'Aucune candidature en attente.', 'No pending admissions.', 'لا توجد طلبات قبول.'),
                dropdownFooterLabel: canAccessWebsite ? l3(language, 'Ouvrir admissions', 'Open admissions', 'فتح القبول') : undefined,
                onDropdownFooterClick: canAccessWebsite ? () => openWebsiteInboxAction('admissions') : undefined,
              },
            ]}
          />
        }
        priorityTitle={l3(language, 'Emploi du Temps & Salles', 'Today Class Schedule', 'جدول الحصص اليوم')}
        priorityChildren={ownerPriorityCard}
      />

      <HomeLiveHistoryPod events={historique.events} filters={historique.filters} />

      <HomeOperationalRow
        title={l3(language, 'Espaces Académie', 'Academy Workspaces', 'أقسام الأكاديمية')}
        displacedPriorityCard={ownerPriorityCard}
      >
        {canAccessMembers && (
          <HomePreviewCard
            config={{
              id: 'edu-students',
              tone: 'terracotta',
              title: l3(language, 'Étudiants & Dossiers', 'Students Roster', 'سجل الطلبة'),
              icon: <Users size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.studentsHint,
              items: studentRows,
              targetScreen: 'members',
              emptyTitle: l3(language, 'Aucun apprenant enregistré.', 'No students yet.', 'لا يوجد طلبة مسجلون.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Inscrire un élève', 'Add student', 'إضافة طالب') : undefined,
            }}
          />
        )}

        {canAccessShop && (
          <HomePreviewCard
            config={{
              id: 'edu-cohorts',
              tone: 'lavender',
              title: l3(language, 'Cohortes & Programmes', 'Cohorts & Batches', 'الأفواج والبرامج'),
              icon: <GraduationCap size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.cohortsHint,
              items: cohortRows,
              targetScreen: 'shop',
              emptyTitle: l3(language, 'Aucune cohorte active.', 'No cohorts created.', 'لا توجد أفواج بعد.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Créer cohorte', 'Create cohort', 'إنشاء فوج') : undefined,
            }}
          />
        )}

        {canAccessWebsite && (
          <HomePreviewCard
            config={{
              id: 'edu-admissions',
              tone: 'brown',
              title: l3(language, 'Admissions & Tests', 'Admissions Pipeline', 'طلبات التسجيل'),
              icon: <ClipboardList size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.admissionsHint,
              items: admissionRows,
              targetScreen: 'website',
              onNavigate: () => openWebsiteInboxAction('admissions'),
              emptyTitle: l3(language, 'Aucune demande d’admission.', 'No admission leads.', 'لا توجد طلبات قبول.'),
              emptyCtaLabel: !isReadOnlyAuditor ? l3(language, 'Nouvelle candidature', 'Add applicant', 'إضافة مترشح') : undefined,
            }}
          />
        )}

        {canAccessFinance && (
          <HomePreviewCard
            config={{
              id: 'edu-finance',
              tone: 'lavender',
              title: l3(language, 'Scolarité & Échéances', 'Tuition & Finance', 'الرسوم والأقساط'),
              icon: <Wallet size={20} strokeWidth={1.8} aria-hidden="true" />,
              statusHint: workspaceStatusHints.financeHint,
              items: enrollments.slice(0, 3).map((en) => ({
                id: en.id,
                primary: en.studentName,
                secondary: en.cohortName,
                trailing: formatMoney(en.balanceDue, currency),
                statusTone: en.paymentStatus === 'Paid' ? 'positive' : en.paymentStatus === 'Overdue' ? 'danger' : 'warning',
              })),
              targetScreen: 'finance',
              emptyTitle: l3(language, 'Aucune échéance scolaire.', 'No tuition records.', 'لا توجد سجلات رسوم.'),
              emptyCtaLabel: l3(language, 'Ouvrir finance', 'Open finance', 'فتح المالية'),
            }}
          />
        )}
      </HomeOperationalRow>
    </HomeShell>
  );
};
