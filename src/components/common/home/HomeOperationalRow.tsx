import React from 'react';
import type { ActiveScreen } from '../../../services/store';
import { useTranslation } from '../../../utils/useTranslation';
import { getHomeStrings } from './homeLocalization';
import { useHomeAccess } from './HomeShell';

export const HomeNavGroupContext = React.createContext<boolean>(false);

export function useHomeNavGroup(): boolean {
  return React.useContext(HomeNavGroupContext);
}

export interface HomeOperationalRowProps {
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  rightControls?: React.ReactNode;
  footer?: React.ReactNode;
  displacedPriorityCard?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const HomeOperationalRow: React.FC<HomeOperationalRowProps> = ({
  title,
  badge,
  rightControls,
  footer,
  displacedPriorityCard,
  children,
  className = '',
}) => {
  const { language } = useTranslation();
  const strings = getHomeStrings(language);
  const { canAccessScreen } = useHomeAccess();

  const baseChildren = React.Children.toArray(children);
  const combinedChildren = displacedPriorityCard
    ? [displacedPriorityCard, ...baseChildren]
    : baseChildren;

  const validChildren = combinedChildren
    .filter(Boolean)
    .filter((child) => {
      if (
        React.isValidElement<{
          config?: { targetScreen?: ActiveScreen };
          targetScreen?: ActiveScreen;
        }>(child)
      ) {
        const target = child.props?.config?.targetScreen || child.props?.targetScreen;
        if (target && !canAccessScreen(target)) {
          return false;
        }
      }
      return true;
    });
  const total = validChildren.length;

  if (total === 0) {
    return null;
  }

  return (
    <section
      data-sq="panel"
      data-sq-border="solid"
      className={`h-full min-h-[220px] flex flex-col rounded-[var(--r-panel,24px)] sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] text-[var(--ink)] text-start overflow-hidden min-w-0 ${className}`}
    >
      <div className="px-4 sm:px-5 pt-5 pb-2 flex items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h2 className="text-[16px] font-semibold tracking-[-0.02em] leading-[1.25] normal-case text-[var(--ink)] truncate">
            {title || strings.operationalModulesTitle}
          </h2>
          {badge}
        </div>
        {rightControls ? (
          <div className="flex items-center gap-2 shrink-0">{rightControls}</div>
        ) : null}
      </div>

      <HomeNavGroupContext.Provider value={true}>
        <div
          data-testid="home-row-operations"
          className="flex-1 divide-y divide-[var(--line)] pb-1.5 min-w-0"
        >
          {validChildren.map((child, idx) =>
            React.isValidElement(child) ? (
              React.cloneElement(child, {
                key: child.key || `op-card-${idx}`,
              })
            ) : (
              <React.Fragment key={`op-wrap-${idx}`}>{child}</React.Fragment>
            )
          )}
        </div>
      </HomeNavGroupContext.Provider>

      {footer ? (
        <div className="px-[var(--card-pad,20px)] sm:px-6 py-4 border-t border-[var(--line)]">
          {footer}
        </div>
      ) : null}
    </section>
  );
};

(HomeOperationalRow as React.FC<HomeOperationalRowProps> & { __homeSlot?: string }).__homeSlot = 'operational';

