import React from 'react';
import {
  atriumActions,
  openSettingsTabAction,
  selectHomeSetupProgressFromState,
  useAtriumSelector,
} from '../../../services/store';
import { isExecutiveRole, type SetupEvaluationContext } from '../../../utils/businessConfig';
import { useTranslation } from '../../../utils/useTranslation';
import { useHomeRole } from './HomeShell';
import { getHomeStrings } from './homeLocalization';

export interface HomeSetupPodProps {
  roleKey?: string;
  setupOverrides?: Partial<SetupEvaluationContext>;
  onStepAction?: (stepId: string) => boolean | void;
  className?: string;
}

export const HomeSetupPod: React.FC<HomeSetupPodProps> = ({
  roleKey,
  setupOverrides,
  onStepAction,
  className = '',
}) => {
  const { language } = useTranslation();
  const strings = getHomeStrings(language);
  const contextRole = useHomeRole();
  const effectiveRole = roleKey || contextRole;

  const currentUser = useAtriumSelector((s) => s.currentUser);
  const progress = useAtriumSelector((s) =>
    selectHomeSetupProgressFromState(s, setupOverrides)
  );

  const canManageSetup =
    isExecutiveRole(effectiveRole) &&
    (currentUser ? isExecutiveRole(currentUser.role, currentUser.roleRank) : true);

  if (!canManageSetup) {
    return null;
  }

  if (progress.isComplete && progress.isDismissed) {
    return null;
  }

  if (progress.isComplete) {
    return (
      <section
        data-sq="panel"
        data-sq-border="solid"
        data-testid="home-setup-banner-complete"
        data-guide-target="home-setup-pod"
        className={`relative rounded-[var(--r-panel,24px)] sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-[var(--card-pad,20px)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${className}`}
      >
        <div className="min-w-0 text-[13.5px] font-semibold text-[var(--ink)] truncate text-start">
          {strings.setupBannerCompleteTitle(progress.completedCount, progress.totalCount)}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-no-liquid="true"
            onClick={() => openSettingsTabAction('business_fiscal')}
            className="atr-setup-cta h-[34px] px-4 rounded-full text-[12.5px] font-semibold whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
          >
            {strings.setupEditInSettings}
          </button>
          <button
            type="button"
            data-no-liquid="true"
            onClick={() => atriumActions.dismissSetupBanner()}
            className="atr-setup-ghost h-[34px] px-3.5 rounded-full text-[12.5px] font-medium whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
          >
            {strings.setupDismiss}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      data-guide-target="home-setup-pod"
      className={`w-full flex flex-col gap-[var(--s3,12px)] ${className}`}
    >
      <div className="flex items-baseline justify-between gap-3 px-0.5">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h2 className="text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--muted)] truncate">
            {strings.setupPodTitle}
          </h2>
          <span className="text-[11px] font-medium tabular-nums text-[var(--text-3)] shrink-0">
            {progress.completedCount}/{progress.totalCount} ({progress.percent}%)
          </span>
        </div>
        <button
          type="button"
          data-no-liquid="true"
          onClick={() => openSettingsTabAction('business_fiscal')}
          className="atr-setup-ghost h-[30px] px-3 rounded-full text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
        >
          {strings.setupEditInSettings}
        </button>
      </div>

      <div data-testid="home-row-setup" className="flex flex-col gap-[var(--s3,12px)] min-w-0">
        {/* Linear Setup Completion Bar */}
        <div className="w-full h-1 rounded-full bg-[var(--line)] overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--ink)] transition-all duration-300"
            style={{ width: `${progress.percent}%` }}
          />
        </div>

        {/* 5 Category-Tailored Setup Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-[var(--card-gap,12px)]">
          {progress.steps.map((step, idx) => (
            <button
              key={step.id}
              type="button"
              data-no-liquid="true"
              data-sq="panel"
              data-sq-border="solid"
              data-testid={`home-setup-step-${step.id}`}
              onClick={() => {
                if (onStepAction && onStepAction(step.id) === true) {
                  return;
                }
                openSettingsTabAction(step.targetTab, step.targetSection ?? null);
              }}
              className="group/step relative rounded-[var(--r-panel,24px)] sq-elev-card sq-elev-card-hover text-start p-[var(--card-pad,20px)] flex flex-col justify-between gap-3 transition-colors duration-150 cursor-pointer min-w-0 bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] hover:bg-[var(--hover)]"
            >
              <div className="flex flex-col gap-1.5">
                <span className="inline-flex items-baseline gap-1.5 text-[11px] font-semibold tracking-[0.08em] uppercase text-[var(--muted)]">
                  <span className="tabular-nums text-[var(--text-3)]">{idx + 1}.</span>
                  <span>
                    {step.completed
                      ? strings.setupConfiguredBadge
                      : strings.setupActionNeededBadge}
                  </span>
                </span>

                <div className="text-[13.5px] font-semibold text-[var(--ink)] line-clamp-1">
                  {step.title}
                </div>
                <p className="text-[12px] leading-[1.45] text-[var(--text-3)] line-clamp-2">
                  {step.description}
                </p>
              </div>

              <div className="pt-2 border-t border-[var(--line)] text-start text-[var(--ink)] text-[12px] font-semibold truncate">
                {step.actionLabel}
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
