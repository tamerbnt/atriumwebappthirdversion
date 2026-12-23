import React, { createContext, useCallback, useContext, useMemo } from 'react';
import { CheckSquare, Plus } from 'lucide-react';
import { Menu, MenuEntry } from '@/atrium/core';
import {
  ActiveScreen,
  useDashboardShellState,
  selectCurrentBusinessFromState,
  selectCurrentBusinessConfigFromState,
  selectCurrentBranchFromState,
  selectHomeSetupProgressFromState,
  useAtriumSelector,
  shallowEqualObjects,
  setScreenAction,
  openQuickTaskModalAction,
} from '../../../services/store';
import { isTasksModuleEnabled } from '../../../config/featureFlags';
import { isExecutiveRole, type SetupEvaluationContext } from '../../../utils/businessConfig';
import { canAccessRoute } from '../../../utils/routePermissions';
import { normalizeBusinessCategory } from '../../../utils/staffRules';
import type { BusinessCategory, HomeSetupProgress } from '../../../types/index';
import { useTranslation } from '../../../utils/useTranslation';
import { DashboardBentoFrame } from '../dashboard';
import { AtriumButton } from '../../ui/AtriumButton';
import type { HomeColumnRatio, HomeQuickAction } from './homeTypes';
import { HomeHeroSetupCard } from './HomeHeroSetupCard';
import {
  extractFirstName,
  getHomeStrings,
  getTimeGreeting,
} from './homeLocalization';

const HomeRoleContext = createContext<string>('owner');
const HomeAccessContext = createContext<{
  canAccessScreen: (screen: ActiveScreen) => boolean;
}>({
  canAccessScreen: () => true,
});

export interface HomeSetupContextValue {
  isHeroSetupActive: boolean;
  canManageSetup: boolean;
  category: BusinessCategory;
  progress: HomeSetupProgress;
  onStepAction?: (stepId: string) => boolean | void;
}

const DEFAULT_HOME_SETUP_PROGRESS: HomeSetupProgress = {
  completedCount: 0,
  totalCount: 5,
  percent: 0,
  isComplete: false,
  isDismissed: false,
  steps: [],
};

const HomeSetupContext = createContext<HomeSetupContextValue>({
  isHeroSetupActive: false,
  canManageSetup: false,
  category: 'membership_session',
  progress: DEFAULT_HOME_SETUP_PROGRESS,
});

export function useHomeRole(): string {
  return useContext(HomeRoleContext);
}

export function useHomeAccess(): { canAccessScreen: (screen: ActiveScreen) => boolean } {
  return useContext(HomeAccessContext);
}

const HomeRefinedTypographyContext = createContext<boolean>(true);

export function useHomeRefinedTypography(): boolean {
  return useContext(HomeRefinedTypographyContext);
}

export function useHomeSetupState(): HomeSetupContextValue {
  return useContext(HomeSetupContext);
}

/** Tokenized Pod surface for Hero Pulse column */
export const HOME_POD_PULSE_CLASS =
  '!bg-[var(--pod)] [&>div:first-child]:!px-[var(--s2,8px)] [&>div:first-child>div:first-child>h2]:!text-[var(--ink)]';

/** Tokenized Pod surface for Priority & Modules Pods */
export const HOME_POD_DIRECTORY_CLASS =
  '!bg-[var(--pod)] [&>div:first-child]:!px-[var(--s2,8px)] [&>div:first-child>div:first-child>h2]:!text-[var(--ink)]';

/** Tokenized Pod surface for Live Daily Historique */
export const HOME_POD_HISTORIQUE_CLASS =
  '!bg-[var(--pod)] [&>div:first-child]:!px-[var(--s2,8px)] [&>div:first-child>div:first-child>h2]:!text-[var(--ink)]';

export interface HomeShellProps {
  roleKey?: string;
  titleOverride?: string;
  subtitleOverride?: string;
  quickActions?: HomeQuickAction[];
  dashboardTarget?: ActiveScreen | null;
  dashboardLabel?: string;
  onNavigateDashboard?: () => void;
  extraHeaderActions?: React.ReactNode;
  refinedHeaderButtons?: boolean;
  quickActionsIcon?: React.ReactNode;
  showQuickActionsChevron?: boolean;
  dashboardIcon?: React.ReactNode;
  refinedTypography?: boolean;
  setupOverrides?: Partial<SetupEvaluationContext>;
  onSetupStepAction?: (stepId: string) => boolean | void;
  testId?: string;
  children: React.ReactNode;
}

export const HomeShell: React.FC<HomeShellProps> = ({
  roleKey = 'owner',
  quickActions = [],
  dashboardTarget = 'dashboard',
  dashboardLabel,
  onNavigateDashboard,
  extraHeaderActions,
  refinedHeaderButtons: _refinedHeaderButtons = true,
  quickActionsIcon,
  showQuickActionsChevron: _showQuickActionsChevron = false,
  dashboardIcon,
  refinedTypography: _refinedTypography = true,
  setupOverrides,
  onSetupStepAction,
  testId = 'category-home-view',
  children,
}) => {
  const { language, isRtl } = useTranslation();
  const {
    theme,
    isSyncing,
    networkMode,
    retryCloudSync,
    lastSyncedAt,
  } = useDashboardShellState();

  const currentBusiness = useAtriumSelector(selectCurrentBusinessFromState);
  const currentBusinessConfig = useAtriumSelector(selectCurrentBusinessConfigFromState);
  const currentBranch = useAtriumSelector(selectCurrentBranchFromState);
  const {
    currentUser,
    accountId,
    regionalBranchAssignments,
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
  } = useAtriumSelector(
    (s) => ({
      currentUser: s.currentUser,
      accountId: s.account?.id || null,
      regionalBranchAssignments: s.regionalBranchAssignments,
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
    }),
    shallowEqualObjects
  );

  const strings = getHomeStrings(language);
  const firstName = extractFirstName(currentUser?.fullName);
  const greeting = getTimeGreeting(language);

  const homeCategory = normalizeBusinessCategory(currentBusiness?.category) as BusinessCategory;
  const homePermState = useMemo(
    () => ({
      currentUser,
      accountId,
      businessId: currentBusiness?.id,
      branchId: currentBranch?.id,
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
      regionalBranchAssignments,
      businessConfig: currentBusinessConfig,
    }),
    [
      currentUser,
      accountId,
      currentBusiness?.id,
      currentBranch?.id,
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
      regionalBranchAssignments,
      currentBusinessConfig,
    ]
  );

  const canAccessScreen = useCallback(
    (screen: ActiveScreen) => canAccessRoute(homeCategory, homePermState, screen),
    [homeCategory, homePermState]
  );

  const homeAccessValue = useMemo(() => ({ canAccessScreen }), [canAccessScreen]);

  const setupProgress = useAtriumSelector((s) =>
    selectHomeSetupProgressFromState(s, setupOverrides)
  );
  const canManageSetup =
    isExecutiveRole(roleKey, undefined, homeCategory) &&
    (currentUser
      ? isExecutiveRole(currentUser.role, currentUser.roleRank, homeCategory)
      : true);
  const isHeroSetupActive =
    canManageSetup && !(setupProgress.isComplete && setupProgress.isDismissed);
  // DEV preview bypass so the Health Check card can be inspected directly without finishing all 5 setup steps.
  const effectiveHeroSetupActive = isHeroSetupActive && !import.meta.env.DEV;

  const homeSetupValue = useMemo<HomeSetupContextValue>(
    () => ({
      isHeroSetupActive: effectiveHeroSetupActive,
      canManageSetup,
      category: homeCategory,
      progress: setupProgress,
      onStepAction: onSetupStepAction,
    }),
    [effectiveHeroSetupActive, canManageSetup, homeCategory, setupProgress, onSetupStepAction]
  );

  const canQuickCreateTask =
    isTasksModuleEnabled(accountId) && canAccessScreen('tasks');

  const visibleQuickActions = useMemo(
    () =>
      quickActions.filter((action) =>
        action.targetScreen ? canAccessScreen(action.targetScreen) : true
      ),
    [quickActions, canAccessScreen]
  );

  const baseMenuItems: MenuEntry[] = visibleQuickActions.map((action) => ({
    id: action.id,
    label: action.label,
    icon: React.isValidElement<{ size?: number; strokeWidth?: number }>(action.icon)
      ? React.cloneElement(action.icon, { size: 16, strokeWidth: 1.75 })
      : action.icon,
    onSelect: action.onClick,
  }));

  const hasQuickTaskEntry = baseMenuItems.some((item) => item.id === 'quick-create-task');
  const menuItems: MenuEntry[] =
    canQuickCreateTask && !hasQuickTaskEntry
      ? [
          ...baseMenuItems,
          {
            id: 'quick-create-task',
            label:
              language === 'ar'
                ? 'مهمة جديدة'
                : language === 'fr'
                ? 'Nouvelle tâche'
                : 'New Task',
            icon: <CheckSquare size={16} strokeWidth={1.75} aria-hidden="true" />,
            onSelect: () => openQuickTaskModalAction(),
          },
        ]
      : baseMenuItems;

  const allowedDashboardTarget =
    dashboardTarget && canAccessScreen(dashboardTarget) ? dashboardTarget : null;

  const handleOpenDashboard = () => {
    if (!allowedDashboardTarget) return;
    if (onNavigateDashboard) {
      onNavigateDashboard();
    } else {
      setScreenAction(allowedDashboardTarget);
    }
  };

  return (
    <HomeRoleContext.Provider value={roleKey}>
      <HomeAccessContext.Provider value={homeAccessValue}>
        <HomeRefinedTypographyContext.Provider value={true}>
        <HomeSetupContext.Provider value={homeSetupValue}>
          <DashboardBentoFrame
          theme={theme}
          isRtl={isRtl}
          isOffline={networkMode === 'offline'}
          isTimedOut={false}
          isSyncing={isSyncing}
        lastSyncedAt={lastSyncedAt}
        onRetry={retryCloudSync}
        data-testid={testId}
        className="min-h-full flex flex-col"
      >
        {/* Reception Hall Welcome Header — Personalized Greeting */}
        <header className="flex flex-col xl:flex-row xl:items-center justify-between gap-[var(--s4,16px)] min-w-0 max-w-full shrink-0">
          <div className="min-w-0 flex-1 flex items-center text-start">
            <h1 className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[clamp(1.75rem,2.3vw,2rem)] font-semibold leading-[1.15] rtl:leading-[1.25] tracking-[-0.025em] normal-case text-[var(--ink)] truncate">
              {greeting}
              {firstName ? (
                <>
                  {language === 'ar' ? '، ' : ', '}
                  <span className="text-[var(--ink)]">
                    {firstName}
                  </span>
                </>
              ) : null}
            </h1>
          </div>

          {/* Navigation & Quick Action Controls */}
          <div
            data-guide-target="home-actions"
            className="flex items-center flex-wrap lg:flex-nowrap min-w-0 max-w-full gap-[10px] sm:gap-[12px]"
          >
            {extraHeaderActions}

            {allowedDashboardTarget ? (
              <AtriumButton
                variant="primary"
                size={44}
                icon={dashboardIcon}
                onClick={handleOpenDashboard}
                className="whitespace-nowrap shrink-0 min-h-[44px] h-[44px] [--r:12px] rounded-[12px] px-[20px] gap-[8px] text-[14px] font-semibold tracking-[-0.005em] [&_svg:not([data-sq-stroke])]:!w-[18px] [&_svg:not([data-sq-stroke])]:!h-[18px] [&_svg:not([data-sq-stroke])]:![stroke-width:1.75]"
                data-testid="home-open-dashboard-btn"
              >
                {dashboardLabel || strings.dashboardCta}
              </AtriumButton>
            ) : null}

            {menuItems.length > 0 ? (
              <Menu
                aria-label={strings.quickActions}
                placement={isRtl ? 'bottom-start' : 'bottom-end'}
                items={menuItems}
                trigger={(triggerProps, { open }) => (
                  <AtriumButton
                    {...triggerProps}
                    variant="primary"
                    size={44}
                    icon={quickActionsIcon || <Plus size={18} strokeWidth={1.75} aria-hidden="true" />}
                    className={`whitespace-nowrap shrink-0 min-h-[44px] h-[44px] [--r:12px] rounded-[12px] px-[20px] gap-[8px] text-[14px] font-semibold tracking-[-0.005em] transition-colors duration-150 [&_svg:not([data-sq-stroke])]:!w-[18px] [&_svg:not([data-sq-stroke])]:!h-[18px] [&_svg:not([data-sq-stroke])]:![stroke-width:1.75] ${
                      open ? '[--b:var(--hover)]' : ''
                    }`}
                  >
                    {strings.quickActions}
                  </AtriumButton>
                )}
              />
            ) : null}
          </div>
        </header>

        <div className="flex flex-col gap-[var(--pod-gap,24px)] min-w-0">
          {(() => {
            type HeroRowElement = React.ReactElement<{
              heroChildren?: React.ReactNode;
              priorityChildren?: React.ReactNode;
            }>;
            type HistoryElement = React.ReactElement<{
              inHeroSlot?: boolean;
              className?: string;
            }>;
            type OperationalElement = React.ReactElement<{
              className?: string;
            }>;

            const items = React.Children.toArray(children);
            let heroRowEl: HeroRowElement | null = null;
            let historyEl: HistoryElement | null = null;
            let operationalEl: OperationalElement | null = null;
            const otherItems: React.ReactNode[] = [];

            for (const item of items) {
              if (React.isValidElement(item)) {
                const slot = (item.type as { __homeSlot?: string })?.__homeSlot;
                if (slot === 'hero' && !heroRowEl) {
                  heroRowEl = item as HeroRowElement;
                  continue;
                }
                if (slot === 'history' && !historyEl) {
                  historyEl = item as HistoryElement;
                  continue;
                }
                if (slot === 'operational' && !operationalEl) {
                  operationalEl = item as OperationalElement;
                  continue;
                }
              }
              otherItems.push(item);
            }

            if (heroRowEl && historyEl && operationalEl) {
              const opHasPriority = Boolean(
                (operationalEl.props as { displacedPriorityCard?: React.ReactNode })
                  ?.displacedPriorityCard
              );
              const operationalNode =
                !opHasPriority && heroRowEl.props.priorityChildren
                  ? React.cloneElement(
                      operationalEl as React.ReactElement<{
                        displacedPriorityCard?: React.ReactNode;
                        className?: string;
                      }>,
                      { displacedPriorityCard: heroRowEl.props.priorityChildren }
                    )
                  : operationalEl;

              return (
                <>
                  <div
                    data-testid="home-bento-grid"
                    className="grid grid-cols-1 lg:grid-cols-2 gap-[var(--pod-gap,24px)] items-stretch min-w-0"
                  >
                    {/* Top Left: Configuration first, then Business Health Check in the exact same slot */}
                    <div
                      data-testid="home-row-hero"
                      className="flex flex-col min-w-0 h-full"
                    >
                      {effectiveHeroSetupActive ? (
                        <HomeHeroSetupCard
                          category={homeCategory}
                          progress={setupProgress}
                          onStepAction={onSetupStepAction}
                        />
                      ) : (
                        heroRowEl.props.heroChildren
                      )}
                    </div>

                    {/* Top Right: Single Grouped Navigation Card sized beside the Hero card */}
                    <div className="flex flex-col min-w-0 h-full">
                      {operationalNode}
                    </div>
                  </div>

                  {/* Bottom Full Width: Live History */}
                  <div className="w-full min-w-0">
                    {React.cloneElement(historyEl, {
                      inHeroSlot: false,
                    })}
                  </div>
                  {otherItems}
                </>
              );
            }

            return children;
          })()}
        </div>
        </DashboardBentoFrame>
        </HomeSetupContext.Provider>
        </HomeRefinedTypographyContext.Provider>
      </HomeAccessContext.Provider>
    </HomeRoleContext.Provider>
  );
};

export interface HomePodGridProps {
  ratio?: HomeColumnRatio;
  children: React.ReactNode;
  className?: string;
  'data-testid'?: string;
}

const RATIO_GRID_CLASS: Record<HomeColumnRatio, string> = {
  '36_64': 'lg:grid-cols-[36fr_64fr]',
  '38_62': 'lg:grid-cols-[38fr_62fr]',
  '40_60': 'lg:grid-cols-[40fr_60fr]',
  '42_58': 'lg:grid-cols-[42fr_58fr]',
  '44_56': 'lg:grid-cols-[44fr_56fr]',
  '45_55': 'lg:grid-cols-[45fr_55fr]',
  '58_42': 'lg:grid-cols-[58fr_42fr]',
};

export const HomePodGrid: React.FC<HomePodGridProps> = ({
  ratio = '40_60',
  children,
  className = '',
  'data-testid': dataTestId,
}) => {
  return (
    <div
      data-testid={dataTestId}
      className={`grid grid-cols-1 ${RATIO_GRID_CLASS[ratio]} gap-[var(--pod-gap,24px)] items-stretch ${className}`}
    >
      {children}
    </div>
  );
};

export interface HomeCardsGridProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Balanced workspace card grid that guarantees symmetric filling with zero
 * orphan quadrants for 1, 2, 3 (auto-spans 3rd card full width), or 4 cards.
 */
export const HomeCardsGrid: React.FC<HomeCardsGridProps> = ({
  children,
  className = '',
}) => {
  const { canAccessScreen } = useHomeAccess();
  const validChildren = React.Children.toArray(children)
    .filter(Boolean)
    .filter((child) => {
      if (React.isValidElement<{ config?: { targetScreen?: ActiveScreen }; targetScreen?: ActiveScreen }>(child)) {
        const target = child.props?.config?.targetScreen || child.props?.targetScreen;
        if (target && !canAccessScreen(target)) {
          return false;
        }
      }
      return true;
    });
  const count = validChildren.length;

  const colsClass = count <= 1 ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2';

  return (
    <div
      className={`grid ${colsClass} gap-[var(--card-gap,12px)] auto-rows-fr items-stretch ${className}`}
    >
      {validChildren.map((child, idx) => {
        if (
          count === 3 &&
          idx === 2 &&
          React.isValidElement<{ className?: string }>(child)
        ) {
          return React.cloneElement(child, {
            className: `${child.props.className || ''} md:col-span-2`.trim(),
          });
        }
        return child;
      })}
    </div>
  );
};
