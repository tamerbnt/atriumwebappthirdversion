import React from 'react';
import { setScreenAction } from '../../../services/store';
import { ScreenLinkRow } from '../ScreenLink';
import type { HomeKioskConfig } from './homeTypes';
import { useHomeAccess } from './HomeShell';
import { useHomeNavGroup } from './HomeOperationalRow';

export interface HomeKioskCardProps {
  config: HomeKioskConfig;
  className?: string;
}

export const HomeKioskCard: React.FC<HomeKioskCardProps> = ({
  config,
  className = '',
}) => {
  const { canAccessScreen } = useHomeAccess();
  const inNavGroup = useHomeNavGroup();

  if (!canAccessScreen(config.targetScreen)) {
    return null;
  }

  const handleLaunch = () => {
    if (config.onNavigate) {
      config.onNavigate();
    } else {
      setScreenAction(config.targetScreen);
    }
  };

  if (inNavGroup) {
    return (
      <ScreenLinkRow
        title={config.title}
        hint={config.statusHint}
        alignHintMinWidth
        onClick={handleLaunch}
        testId={`home-kiosk-${config.id}`}
        ariaLabel={config.ctaLabel || config.title}
        className={className}
      />
    );
  }

  return (
    <div
      data-sq="panel"
      data-sq-border="solid"
      className={`flex-1 rounded-[var(--r-panel,24px)] sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-[var(--card-pad,20px)] card-opt transition-colors duration-200 text-[var(--ink)] text-start relative overflow-hidden flex flex-col justify-between gap-[var(--s4,16px)] ${className}`}
      data-testid={`home-kiosk-${config.id}`}
    >
      <div className="relative z-10 flex flex-col gap-[var(--s4,16px)]">
        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0 flex-1 flex flex-col items-start text-start gap-1">
            <span className="t-label font-medium tracking-normal normal-case text-[var(--muted)] block truncate">
              {config.eyebrow}
            </span>
            <h3 className="t-kpi-m font-semibold normal-case text-[var(--ink)] truncate">
              {config.title}
            </h3>
          </div>

          <div className="text-end shrink-0 flex flex-col gap-[2px]">
            <span className="t-kpi-m font-semibold text-[var(--ink)] tabular-nums block">
              {config.metricValue}
            </span>
            <span className="t-label text-[var(--muted)] block whitespace-nowrap">
              {config.metricLabel}
            </span>
          </div>
        </div>

        {config.items.length > 0 && (
          <ul className="divide-y divide-[var(--line)] border-t border-[var(--line)]">
            {config.items.slice(0, 3).map((item) => (
              <li
                key={item.id}
                className="py-[var(--s2,8px)] flex items-baseline justify-between gap-3"
              >
                <div className="min-w-0 flex-1 flex flex-col gap-[2px]">
                  <span className="t-label font-medium text-[var(--ink)] truncate block">
                    {item.primary}
                  </span>
                  {item.secondary && (
                    <span className="t-label text-[var(--text-3)] truncate block tabular-nums">
                      {item.secondary}
                    </span>
                  )}
                </div>
                {item.trailing && (
                  <span className="t-label font-semibold text-[var(--ink)] tabular-nums whitespace-nowrap shrink-0">
                    {item.trailing}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="relative z-10 pt-[var(--s3,12px)] border-t border-[var(--line)] flex items-center justify-start">
        <button
          type="button"
          data-no-liquid="true"
          onClick={handleLaunch}
          className="atr-setup-cta min-h-[40px] px-6 py-2 rounded-full t-label font-semibold inline-flex items-center justify-center cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
        >
          {config.ctaLabel}
        </button>
      </div>
    </div>
  );
};
