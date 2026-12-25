import React, { useEffect, useMemo, useState } from 'react';
import { Play, RotateCcw, Search, X } from 'lucide-react';
import { Toggle } from '@/atrium/core';
import {
  selectCurrentBusinessFromState,
  selectCurrentBusinessConfigFromState,
  shallowEqualObjects,
  useAtriumActions,
  useAtriumSelector,
} from '../../../services/store';
import type { BusinessCategory } from '../../../types/index';
import {
  getScreenAccessMode,
  type RolePermissionState,
} from '../../../utils/routePermissions';
import { resolveCategoryCapabilities } from '../../../utils/categoryCapabilities';
import { getEffectiveUserRole, normalizeBusinessCategory } from '../../../utils/staffRules';
import {
  filterMissionsForRole,
  getVisibleTourSteps,
  guideController,
  useGuideSnapshot,
} from '../../../guide/guideStore';
import { loadCategoryGuidePack } from '../../../guide/categories';
import type { CategoryGuidePack } from '../../../guide/guideTypes';
import { SHARED_TOUR_STEPS } from '../../../guide/tour/sharedTour';
import {
  SettingsAccordionRow,
  useSettingsExpandGroup,
} from './SettingsAccordionRow';
import {
  filterShortcutsByQuery,
  getPermittedShortcutsForContext,
  getShortcutLocalizedText,
  isMacPlatform,
  type ShortcutScope,
} from '../../../utils/shortcuts';
import { ShortcutKbd } from '../../ui/shortcuts';

const DOC_CARDS = {
  fr: [
    {
      id: 'quickstart',
      title: 'Démarrage rapide',
      summary:
        'Configurez votre entité fiscale, votre devise et vos rôles avant d’ouvrir votre activité quotidienne.',
      detail: 'Paramètres → Entreprise & Fiscalité, puis Sites & Terminaux.',
    },
    {
      id: 'shortcuts',
      title: 'Raccourcis clavier',
      summary:
        'Recherchez et filtrez les combinaisons de touches autorisées pour votre espace et votre rôle.',
      detail: 'Disponible dans la section Raccourcis & Clavier ci-dessus.',
    },
    {
      id: 'offline',
      title: 'Mode hors-ligne et synchronisation',
      summary:
        'Enregistre vos saisies localement en cas de coupure réseau et les synchronise dès le retour de la connexion.',
      detail: 'Accessible depuis l’indicateur de synchronisation dans la barre supérieure.',
    },
    {
      id: 'governance',
      title: 'Rôles et accès',
      summary:
        'Définit les écrans visibles et les actions autorisées pour chaque membre de l’équipe.',
      detail: 'Paramètres → Rôles & Accès.',
    },
  ],
  en: [
    {
      id: 'quickstart',
      title: 'Quick start',
      summary:
        'Set up your tax entity, currency, and team roles before starting daily operations.',
      detail: 'Settings → Business & Fiscal, then Branches & Terminals.',
    },
    {
      id: 'shortcuts',
      title: 'Keyboard shortcuts',
      summary:
        'Search and filter the key combinations available for your workspace and role.',
      detail: 'Available in the Shortcuts & Keyboard section above.',
    },
    {
      id: 'offline',
      title: 'Offline mode and sync',
      summary:
        'Saves entries locally during network drops and syncs them automatically once back online.',
      detail: 'Shown in the sync indicator in the top header.',
    },
    {
      id: 'governance',
      title: 'Roles and access',
      summary:
        'Controls which screens and actions each team member can open.',
      detail: 'Settings → Roles & Access.',
    },
  ],
  ar: [
    {
      id: 'quickstart',
      title: 'البدء السريع',
      summary:
        'اضبطوا بيانات المنشأة الضريبية والعملة والأدوار قبل بدء العمل اليومي.',
      detail: 'الإعدادات ← المنشأة والضرائب، ثم الفروع والأجهزة.',
    },
    {
      id: 'shortcuts',
      title: 'اختصارات لوحة المفاتيح',
      summary:
        'ابحثوا عن اختصارات لوحة المفاتيح المتاحة لمساحة عملكم ودوركم.',
      detail: 'متوفرة في قسم الاختصارات ولوحة المفاتيح أعلاه.',
    },
    {
      id: 'offline',
      title: 'العمل دون إنترنت والمزامنة',
      summary:
        'يحفظ العمليات محلياً عند انقطاع الشبكة ويزامنها تلقائياً عند عودة الاتصال.',
      detail: 'متاح عبر مؤشر المزامنة في الشريط العلوي.',
    },
    {
      id: 'governance',
      title: 'الأدوار والصلاحيات',
      summary:
        'يحدد الشاشات والإجراءات المسموح بها لكل فرد في الفريق.',
      detail: 'الإعدادات ← الأدوار والصلاحيات.',
    },
  ],
} as const;

export interface SettingsGuideDocsTabProps {
  focusSection?: string | null;
  onClearFocus?: () => void;
}

export const SettingsGuideDocsTab: React.FC<SettingsGuideDocsTabProps> = ({
  focusSection,
  onClearFocus,
}) => {
  const snap = useGuideSnapshot();
  const { isCurrentSessionOwner } = useAtriumActions();
  const isOwnerSession = isCurrentSessionOwner();

  const { highlightedId, isExpanded, toggle } = useSettingsExpandGroup({
    defaultExpandedId: null,
    focusSection,
    onClearFocus,
    allowMultiple: true,
  });

  const {
    accountId,
    currentBusiness,
    currentUser,
    language,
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
      accountId: s.account?.id || null,
      currentBusiness: selectCurrentBusinessFromState(s),
      currentUser: s.currentUser,
      language: s.language || 'fr',
      activePmRole: s.activePmRole || 'direction',
      activeGarageRole: s.activeGarageRole || 'gerant',
      activeRealEstateRole: s.activeRealEstateRole || 'direction',
      activeManufacturingRole: s.activeManufacturingRole || 'gerant',
      activeLegalRole: s.activeLegalRole || 'avocat_associe',
      activeLogisticsRole: s.activeLogisticsRole || 'gerant',
      activeContractorRole: s.activeContractorRole || 'gerant',
      activeAgriRole: s.activeAgriRole || 'gerant',
      activeMembershipRole: s.activeMembershipRole || 'owner',
      activeAppointmentRole: s.activeAppointmentRole || 'owner',
      activePosRole: s.activePosRole || 'owner',
      activeEducationRole: s.activeEducationRole || 'owner',
      activeTradingRole: s.activeTradingRole || 'gerant',
      activeMedicalRole: s.activeMedicalRole || 'medecin_chef',
      activeRentalRole: s.activeRentalRole || 'owner',
      activeFreelanceRole: s.activeFreelanceRole || 'owner',
      businessConfig: selectCurrentBusinessConfigFromState(s),
    }),
    shallowEqualObjects
  );

  const canonicalCategory = normalizeBusinessCategory(
    currentBusiness?.category
  ) as BusinessCategory;
  const permState: RolePermissionState = useMemo(
    () => ({
      currentUser,
      accountId,
      businessId: currentBusiness?.id,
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
      accountId,
      currentBusiness?.id,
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

  const effectiveRole = getEffectiveUserRole(canonicalCategory, permState);
  const [pack, setPack] = useState<CategoryGuidePack | null>(null);

  useEffect(() => {
    let alive = true;
    loadCategoryGuidePack(canonicalCategory).then((p) => {
      if (alive) setPack(p);
    });
    return () => {
      alive = false;
    };
  }, [canonicalCategory]);

  const roleMissions = useMemo(() => {
    if (!pack) return [];
    return filterMissionsForRole(pack.missions, canonicalCategory, permState);
  }, [pack, canonicalCategory, permState]);

  const categoryCapabilities = useMemo(
    () => resolveCategoryCapabilities(canonicalCategory, effectiveRole, businessConfig),
    [canonicalCategory, effectiveRole, businessConfig]
  );

  const visibleTourSteps = useMemo(
    () =>
      getVisibleTourSteps(canonicalCategory, permState, {
        accountId,
        businessSize: businessConfig?.businessSize ?? null,
        isOwner: isOwnerSession,
        preferencesOnly:
          getScreenAccessMode(canonicalCategory, permState, 'settings') === 'none',
        capabilities: categoryCapabilities,
      }),
    [canonicalCategory, permState, accountId, businessConfig?.businessSize, isOwnerSession, categoryCapabilities]
  );

  const doneCount = useMemo(
    () => roleMissions.filter((m) => Boolean(snap.completedModules[m.moduleId])).length,
    [roleMissions, snap.completedModules]
  );

  const overallRatio = useMemo(() => {
    const tourWeight = snap.hasCompletedTour ? 0.5 : 0;
    const missionWeight =
      roleMissions.length > 0 ? (doneCount / roleMissions.length) * 0.5 : 0.5;
    return tourWeight + missionWeight;
  }, [snap.hasCompletedTour, doneCount, roleMissions.length]);

  const docs = DOC_CARDS[language] || DOC_CARDS.fr;

  // ── Permission-filtered & category-isolated Shortcuts & Keyboard state ──
  const isMac = useMemo(() => isMacPlatform(), []);
  const [shortcutQuery, setShortcutQuery] = useState('');
  const [shortcutScope, setShortcutScope] = useState<'all' | ShortcutScope>('all');

  useEffect(() => {
    setShortcutQuery('');
    setShortcutScope('all');
  }, [canonicalCategory, effectiveRole]);

  const permittedShortcuts = useMemo(
    () =>
      getPermittedShortcutsForContext({
        category: canonicalCategory,
        activeScreen: 'settings',
        resolvedScreen: 'settings',
        activeScreenAccessMode: getScreenAccessMode(canonicalCategory, permState, 'settings'),
        permissionState: permState,
        capabilities: categoryCapabilities,
        isOwner: isOwnerSession,
      }),
    [canonicalCategory, permState, accountId, categoryCapabilities, isOwnerSession]
  );

  const visibleShortcuts = useMemo(() => {
    const scoped =
      shortcutScope === 'all'
        ? permittedShortcuts
        : shortcutScope === 'category'
        ? permittedShortcuts.filter((s) => s.scope === 'category' || s.scope === 'shared_module')
        : permittedShortcuts.filter((s) => s.scope === shortcutScope);
    return filterShortcutsByQuery(scoped, shortcutQuery, language, isMac);
  }, [permittedShortcuts, shortcutScope, shortcutQuery, language, isMac]);

  const shortcutCopy = useMemo(() => {
    if (language === 'ar') {
      return {
        title: 'الاختصارات ولوحة المفاتيح',
        sub: 'يعرض اختصارات لوحة المفاتيح المتاحة لمساحة عملك الحالية.',
        placeholder: 'ابحث عن إجراء أو مفتاح...',
        clear: 'مسح البحث',
        empty: 'لا توجد اختصارات مطابقة لبحثك.',
        scopes: [
          { id: 'all' as const, label: 'الكل' },
          { id: 'global' as const, label: 'عام' },
          { id: 'toolbar' as const, label: 'شريط الأدوات' },
          { id: 'category' as const, label: 'هذه الفئة' },
          { id: 'navigation' as const, label: 'التنقل' },
        ],
        scopeBadge: {
          global: 'عام',
          toolbar: 'الأدوات',
          navigation: 'تنقل',
          category: 'الفئة',
          shared_module: 'وحدة',
        } as Record<ShortcutScope, string>,
      };
    }
    if (language === 'en') {
      return {
        title: 'Shortcuts & Keyboard',
        sub: 'Lists keyboard combinations available for your current workspace.',
        placeholder: 'Search action or key...',
        clear: 'Clear search',
        empty: 'No matching shortcuts for this query.',
        scopes: [
          { id: 'all' as const, label: 'All' },
          { id: 'global' as const, label: 'Global' },
          { id: 'toolbar' as const, label: 'Toolbar' },
          { id: 'category' as const, label: 'This category' },
          { id: 'navigation' as const, label: 'Navigation' },
        ],
        scopeBadge: {
          global: 'Global',
          toolbar: 'Toolbar',
          navigation: 'Nav',
          category: 'Category',
          shared_module: 'Module',
        } as Record<ShortcutScope, string>,
      };
    }
    return {
      title: 'Raccourcis & Clavier',
      sub: 'Affiche les combinaisons de touches disponibles pour votre espace actuel.',
      placeholder: 'Rechercher une action ou touche...',
      clear: 'Effacer',
      empty: 'Aucun raccourci ne correspond à votre recherche.',
      scopes: [
        { id: 'all' as const, label: 'Tous' },
        { id: 'global' as const, label: 'Global' },
        { id: 'toolbar' as const, label: 'Outils' },
        { id: 'category' as const, label: 'Catégorie' },
        { id: 'navigation' as const, label: 'Navigation' },
      ],
      scopeBadge: {
        global: 'Global',
        toolbar: 'Outils',
        navigation: 'Nav',
        category: 'Catégorie',
        shared_module: 'Module',
      } as Record<ShortcutScope, string>,
    };
  }, [language, isMac, permittedShortcuts.length]);

  const headingCopy =
    language === 'ar'
      ? {
          title: 'الدليل والوثائق',
          subtitle: 'يشرح خطوات استخدام الواجهة والوحدات واختصارات لوحة المفاتيح.',
          replay: 'إعادة الجولة',
          resume: 'بدء الجولة',
          dotsLabel: 'مؤشرات الأقسام غير المكتملة',
          dotsDesc: 'يعرض نقطة بجانب الأقسام التي ما زالت تحتوي على خطوة إرشادية.',
          missionsTitle: 'خطوات البدء',
          missionsSub: 'خطوات تفاعلية لتجربة كل وحدة في مساحة عملك.',
          startMission: 'ابدأ',
          completedBadge: 'مكتمل',
          pendingBadge: 'جاهز',
          docsTitle: 'الوثائق المرجعية',
          docsSub: 'يجمع الأدلة القصيرة للعمليات اليومية ومسار الجولة.',
          tourStepsTitle: 'خطوات الجولة التفاعلية',
        }
      : language === 'en'
      ? {
          title: 'Guide & Documentation',
          subtitle: 'Explains how to navigate your workspace, complete key tasks, and use shortcuts.',
          replay: 'Replay tour',
          resume: 'Start tour',
          dotsLabel: 'Pending step dots',
          dotsDesc: 'Shows a dot beside sidebar items that still have a guided step.',
          missionsTitle: 'Getting started steps',
          missionsSub: 'Interactive walkthroughs to learn each module in your workspace.',
          startMission: 'Start',
          completedBadge: 'Done',
          pendingBadge: 'Ready',
          docsTitle: 'Reference documentation',
          docsSub: 'Short guides covering daily operations and every tour step.',
          tourStepsTitle: 'Guided tour steps',
        }
      : {
          title: 'Guide & Documentation',
          subtitle: 'Explique comment utiliser l’interface, les modules et les raccourcis clavier.',
          replay: 'Rejouer la visite',
          resume: 'Lancer la visite',
          dotsLabel: 'Points sur les sections à découvrir',
          dotsDesc: 'Affiche un point près des sections disposant encore d’une étape guidée.',
          missionsTitle: 'Étapes de prise en main',
          missionsSub: 'Parcours interactifs pour apprendre chaque module de votre espace.',
          startMission: 'Commencer',
          completedBadge: 'Terminé',
          pendingBadge: 'À faire',
          docsTitle: 'Documentation de référence',
          docsSub: 'Regroupe les guides courts pour les opérations quotidiennes et les étapes de visite.',
          tourStepsTitle: 'Étapes de la visite guidée',
        };

  return (
    <div
      data-guide-target="settings-guide-docs"
      className="flex flex-col gap-[var(--pod-gap,24px)] [font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)]"
    >
      {/* Header — Home screen typography, spacing, and monochrome surface rules */}
      <div className="flex flex-col gap-[var(--card-gap,12px)]">
        <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-[var(--s4,16px)] min-w-0">
          <div className="flex flex-col gap-[var(--s2,8px)] min-w-0 text-start">
            <h2 className="text-[clamp(1.375rem,1.9vw,1.625rem)] font-semibold leading-[1.18] rtl:leading-[1.28] tracking-[-0.02em] normal-case text-[var(--ink)] truncate">
              {pack?.overviewTitle[language] || headingCopy.title}
            </h2>
            <p className="text-[14px] font-normal leading-[1.52] text-[var(--muted)] max-w-[60ch]">
              {headingCopy.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-[10px] sm:gap-[12px] shrink-0">
            <span className="text-[13px] font-medium tabular-nums text-[var(--muted)] px-2">
              {Math.round(overallRatio * 100)}%
            </span>

            <button
              type="button"
              data-no-liquid="true"
              onClick={() => guideController.replayTourFull()}
              className="whitespace-nowrap shrink-0 min-h-[40px] h-[40px] rounded-[12px] px-[18px] bg-[var(--ink)] text-[var(--card)] inline-flex items-center justify-center gap-2 text-[14px] font-semibold tracking-[-0.005em] cursor-pointer transition-opacity duration-150 hover:opacity-88 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
            >
              <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />
              <span>{snap.hasCompletedTour ? headingCopy.replay : headingCopy.resume}</span>
            </button>
          </div>
        </header>

        <div
          data-sq="card"
          data-sq-border="none"
          data-sq-mask="css"
          className="rounded-[var(--r-panel,24px)] bg-[var(--card)] border border-[var(--line)] px-4 sm:px-5 py-4 flex items-center justify-between gap-[var(--s3,12px)]"
        >
          <div className="flex flex-col gap-1.5 min-w-0 text-start">
            <div className="text-[14.5px] font-medium leading-[1.35] tracking-[-0.01em] text-[var(--ink)] truncate">
              {headingCopy.dotsLabel}
            </div>
            <div className="text-[14px] font-normal leading-[1.48] text-[var(--muted)] truncate">
              {headingCopy.dotsDesc}
            </div>
          </div>
          <Toggle
            checked={snap.missionDotsEnabled}
            onCheckedChange={(checked) => guideController.setMissionDotsEnabled(checked)}
            aria-label={headingCopy.dotsLabel}
          />
        </div>
      </div>

      {/* Row 1: Role-Permitted Category Walkthroughs */}
      <SettingsAccordionRow
        id="guide_missions"
        tone="neutral"
        title={headingCopy.missionsTitle}
        summary={headingCopy.missionsSub}
        meta={`${doneCount}/${roleMissions.length}`}
        isExpanded={isExpanded('guide_missions')}
        onToggle={toggle}
        isHighlighted={highlightedId === 'guide_missions'}
        keepMounted
      >
        <div className="divide-y divide-[var(--line)] -my-2">
          {roleMissions.map((mission) => {
            const isDone = Boolean(snap.completedModules[mission.moduleId]);
            return (
              <div
                key={mission.moduleId}
                className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex flex-col gap-2 min-w-0 text-start">
                  <div className="flex items-baseline gap-2.5 min-w-0">
                    <span className="text-[14.5px] font-semibold leading-[1.35] tracking-[-0.01em] text-[var(--ink)] truncate">
                      {mission.title[language] || mission.title.fr}
                    </span>
                    <span className="text-[12px] font-medium text-[var(--muted)] shrink-0">
                      {mission.moduleLabel[language] || mission.moduleLabel.fr}
                    </span>
                  </div>
                  <p className="text-[14px] font-normal leading-[1.52] text-[var(--muted)] max-w-[65ch]">
                    {mission.body[language] || mission.body.fr}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`text-[13px] font-medium ${
                      isDone ? 'text-[var(--ink)]' : 'text-[var(--muted)]'
                    }`}
                  >
                    {isDone ? headingCopy.completedBadge : headingCopy.pendingBadge}
                  </span>
                  <button
                    type="button"
                    data-no-liquid="true"
                    onClick={() => guideController.startMission(mission.moduleId)}
                    className="h-[34px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--hover)] text-[13px] font-medium text-[var(--ink)] inline-flex items-center gap-1.5 cursor-pointer transition-colors duration-140 focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
                  >
                    <Play size={13} strokeWidth={2} aria-hidden="true" />
                    <span>{headingCopy.startMission}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </SettingsAccordionRow>

      {/* Row 2: Permission-filtered & Category-isolated Shortcuts & Keyboard */}
      <SettingsAccordionRow
        id="guide_shortcuts"
        tone="neutral"
        title={shortcutCopy.title}
        summary={shortcutCopy.sub}
        meta={`${visibleShortcuts.length}`}
        isExpanded={isExpanded('guide_shortcuts')}
        onToggle={toggle}
        isHighlighted={highlightedId === 'guide_shortcuts'}
        keepMounted
      >
        <div className="flex flex-col gap-[var(--s3,12px)]">
          {/* Search + Monochrome Scope Segmented Filter */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-[var(--s2,8px)]">
            <div className="relative flex items-center flex-1 max-w-md">
              <Search
                size={15}
                strokeWidth={2}
                aria-hidden="true"
                className="pointer-events-none absolute start-3 text-[var(--muted)]"
              />
              <input
                type="text"
                value={shortcutQuery}
                onChange={(e) => setShortcutQuery(e.target.value)}
                placeholder={shortcutCopy.placeholder}
                aria-label={shortcutCopy.placeholder}
                className="w-full h-[36px] ps-9 pe-8 rounded-[10px] bg-[var(--card)] border border-[var(--line)] text-[var(--ink)] placeholder:text-[var(--muted)] text-[13.5px] focus:outline-none focus:border-[var(--ink)] transition-colors"
              />
              {shortcutQuery && (
                <button
                  type="button"
                  onClick={() => setShortcutQuery('')}
                  aria-label={shortcutCopy.clear}
                  className="absolute end-2 w-6 h-6 inline-flex items-center justify-center rounded-[6px] text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--hover)] cursor-pointer"
                >
                  <X size={14} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
            </div>

            <div
              role="tablist"
              aria-label={shortcutCopy.title}
              className="flex flex-wrap items-center gap-0.5 p-[3px] rounded-[10px] bg-[rgba(118,118,128,0.11)] dark:bg-[rgba(118,118,128,0.24)]"
            >
              {shortcutCopy.scopes.map((sc) => {
                const active = shortcutScope === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setShortcutScope(sc.id)}
                    className={`px-3 h-[30px] rounded-[8px] text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                      active
                        ? 'bg-white dark:bg-[#3A3A3C] text-[var(--ink)] font-semibold shadow-[0_2px_5px_rgba(0,0,0,0.08),0_0.5px_1px_rgba(0,0,0,0.06)]'
                        : 'text-[rgba(23,19,15,0.62)] dark:text-[rgba(255,255,255,0.62)] font-medium hover:text-[var(--ink)]'
                    }`}
                  >
                    {sc.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hairline-separated shortcut rows */}
          {visibleShortcuts.length === 0 ? (
            <div className="py-8 px-4 flex flex-col items-center justify-center gap-2 text-center border-t border-[var(--line)]">
              <p className="text-[14px] text-[var(--muted)]">{shortcutCopy.empty}</p>
              {shortcutQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setShortcutQuery('');
                    setShortcutScope('all');
                  }}
                  className="h-[34px] px-3.5 rounded-[10px] border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--hover)] text-[13px] font-medium text-[var(--ink)] cursor-pointer"
                >
                  {shortcutCopy.clear}
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
              {visibleShortcuts.map((shortcut) => (
                <div
                  key={shortcut.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex flex-col gap-1.5 text-start">
                    <div className="flex items-baseline gap-2 min-w-0">
                      <span className="text-[14.5px] font-medium leading-[1.35] text-[var(--ink)] truncate">
                        {getShortcutLocalizedText(shortcut.label, language)}
                      </span>
                      <span className="text-[12px] text-[var(--muted)] shrink-0">
                        {shortcutCopy.scopeBadge[shortcut.scope]}
                      </span>
                    </div>
                    <span className="text-[13.5px] leading-[1.5] text-[var(--muted)]">
                      {getShortcutLocalizedText(shortcut.description, language)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {shortcut.combos.map((combo, idx) => (
                      <React.Fragment key={`${shortcut.id}-${idx}`}>
                        {idx > 0 && (
                          <span className="text-[12px] text-[var(--muted)] px-0.5">/</span>
                        )}
                        <ShortcutKbd combo={combo} variant="surface" mac={isMac} />
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </SettingsAccordionRow>

      {/* Row 3: Workspace Documentation & Tour Steps Reference */}
      <SettingsAccordionRow
        id="guide_docs"
        tone="neutral"
        title={headingCopy.docsTitle}
        summary={headingCopy.docsSub}
        meta={`${docs.length}`}
        isExpanded={isExpanded('guide_docs')}
        onToggle={toggle}
        isHighlighted={highlightedId === 'guide_docs'}
        keepMounted
      >
        <div className="flex flex-col gap-[var(--s4,16px)]">
          <div className="divide-y divide-[var(--line)] -mt-2">
            {docs.map((doc) => (
              <div
                key={doc.id}
                className="py-5 flex flex-col gap-2 min-w-0 text-start"
              >
                <div className="text-[14.5px] font-semibold leading-[1.35] tracking-[-0.01em] text-[var(--ink)]">
                  {doc.title}
                </div>
                <p className="text-[14px] font-normal leading-[1.52] text-[var(--muted)] max-w-[65ch]">
                  {doc.summary}
                </p>
                <p className="text-[13px] font-normal leading-[1.45] text-[var(--muted)] pt-0.5">
                  {doc.detail}
                </p>
              </div>
            ))}
          </div>

          <div className="pt-5 border-t border-[var(--line)] flex flex-col gap-3 text-start">
            <div className="text-[14.5px] font-semibold leading-[1.35] tracking-[-0.01em] text-[var(--ink)]">
              {headingCopy.tourStepsTitle}
            </div>
            <div className="flex flex-wrap gap-2">
              {visibleTourSteps.map((st, idx) => {
                const rawIdx = SHARED_TOUR_STEPS.findIndex((s) => s.id === st.id);
                return (
                  <button
                    key={st.id}
                    type="button"
                    data-no-liquid="true"
                    onClick={() => guideController.startTour(rawIdx >= 0 ? rawIdx : 0)}
                    className="px-3 py-1.5 rounded-[8px] border border-[var(--line)] bg-[var(--card)] hover:bg-[var(--hover)] text-[13px] font-medium text-[var(--ink)] tabular-nums cursor-pointer transition-colors"
                  >
                    {idx + 1}. {st.title[language] || st.title.fr}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </SettingsAccordionRow>
    </div>
  );
};
