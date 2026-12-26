import React from 'react';
import { ScreenLinkArrow, ScreenLinkInline, ScreenLinkRow } from '../ScreenLink';
import {
  setActivePmSubScreenAction,
  setScreenAction,
} from '../../../services/store';
import { useTranslation } from '../../../utils/useTranslation';
import type {
  HomeCompactStripConfig,
  HomePreviewCardConfig,
} from './homeTypes';
import { getHomeStrings } from './homeLocalization';
import { useHomeAccess } from './HomeShell';
import { useHomeNavGroup } from './HomeOperationalRow';

interface CardStyles {
  card: string;
  divider: string;
  rowHover: string;
  ring: string;
}

const NEUTRAL_CARD_STYLES: CardStyles = {
  card: 'bg-[var(--card)] hover:bg-[var(--hover)] [--sq-stroke:var(--sq-stroke-card)]',
  divider: 'divide-[var(--line)] border-[var(--line)]',
  rowHover: 'hover:bg-[var(--hover)]',
  ring: 'focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2',
};

export interface HomePreviewCardProps {
  config: HomePreviewCardConfig;
  className?: string;
}

export const HomePreviewCard: React.FC<HomePreviewCardProps> = React.memo(({
  config,
  className = '',
}) => {
  const { language } = useTranslation();
  const strings = getHomeStrings(language);
  const { canAccessScreen } = useHomeAccess();
  const inNavGroup = useHomeNavGroup();
  const styles = NEUTRAL_CARD_STYLES;

  if (!canAccessScreen(config.targetScreen)) {
    return null;
  }

  const navigate = () => {
    if (config.onNavigate) {
      config.onNavigate();
      return;
    }
    setScreenAction(config.targetScreen);
    if (config.targetPmSubScreen) {
      setActivePmSubScreenAction(config.targetPmSubScreen);
    }
  };

  if (inNavGroup) {
    return (
      <ScreenLinkRow
        title={config.title}
        hint={config.statusHint}
        alignHintMinWidth
        onClick={navigate}
        testId={`home-preview-${config.id}`}
        ariaLabel={`${strings.openModule} ${config.title}`}
        className={className}
      />
    );
  }

  return (
    <div
      data-sq="panel"
      data-sq-border="solid"
      className={`group/card rounded-[var(--r-panel,24px)] sq-elev-card sq-elev-card-hover relative overflow-hidden h-full p-[var(--card-pad,20px)] card-opt flex flex-col justify-between gap-[var(--s4,16px)] transition-colors duration-200 min-w-0 text-[var(--ink)] text-start ${styles.card} ${className}`}
      data-testid={`home-preview-${config.id}`}
    >
      <div className="flex-1 flex flex-col gap-[var(--s4,16px)] min-h-0">
        {/* Card Header matching hero cards */}
        <div className="flex items-baseline justify-between gap-3 shrink-0">
          <button
            type="button"
            data-no-liquid="true"
            data-sq="row"
            data-sq-border="none"
            onClick={navigate}
            className={`relative flex items-baseline gap-2.5 min-w-0 flex-1 text-start cursor-pointer ${styles.ring}`}
          >
            <span className="t-pod font-semibold tracking-[-0.02em] leading-[1.25] normal-case text-[var(--ink)] truncate">
              {config.title}
            </span>
          </button>

          <ScreenLinkInline
            label={strings.openModule}
            tone="muted"
            ariaLabel={`${strings.openModule} ${config.title}`}
            onClick={navigate}
          />
        </div>

        {/* Top 3 Live Rows or Flat Empty Text (Zero Nested Box) */}
        {config.items.length > 0 ? (
          <ul className={`border-t border-[var(--line)] divide-y ${styles.divider}`}>
            {config.items.slice(0, 3).map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  data-no-liquid="true"
                  data-sq="row"
                  data-sq-border="none"
                  onClick={() => {
                    if (row.onClick) {
                      row.onClick();
                    } else {
                      navigate();
                    }
                  }}
                  className={`relative w-full py-[var(--s2,8px)] flex items-baseline justify-between gap-[var(--s3,12px)] text-start transition-colors cursor-pointer ${styles.rowHover}`}
                >
                  <div className="min-w-0 flex-1 flex flex-col gap-[2px]">
                    <div className="t-label font-medium text-[var(--ink)] truncate">
                      {row.primary}
                    </div>
                    {row.secondary && (
                      <div className="t-label text-[var(--text-3)] truncate tabular-nums">
                        {row.secondary}
                      </div>
                    )}
                  </div>

                  {row.trailing && (
                    <span className="t-label font-semibold text-[var(--ink)] tabular-nums whitespace-nowrap shrink-0">
                      {row.trailing}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="pt-[var(--s4,16px)] border-t border-[var(--line)] flex-1 flex flex-col items-start justify-center gap-2.5">
            <p className="t-label leading-[1.5] text-[var(--muted)]">
              {config.emptyTitle}
            </p>
            {config.emptyCtaLabel && (
              <button
                type="button"
                data-no-liquid="true"
                onClick={config.onEmptyAction || navigate}
                className="atr-setup-ghost h-[32px] px-3.5 rounded-full t-label font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
              >
                {config.emptyCtaLabel}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Card Footer Navigation Link */}
      {config.items.length > 0 && (
        <div
          className={`pt-[var(--s3,12px)] border-t flex items-baseline justify-end gap-3 shrink-0 ${styles.divider}`}
        >
          <ScreenLinkInline
            label={config.viewAllLabel || strings.viewAll}
            onClick={navigate}
          />
        </div>
      )}
    </div>
  );
});

HomePreviewCard.displayName = 'HomePreviewCard';

export interface HomeCompactStripProps {
  config: HomeCompactStripConfig;
  className?: string;
}

/**
 * Compact horizontal shortcut strip used when the Pulse pod pairs Anchor + Preview + Team/Secondary route
 * while staying cleanly within the fixed desktop viewport budget.
 */
export const HomeCompactStrip: React.FC<HomeCompactStripProps> = ({
  config,
  className = '',
}) => {
  const { language } = useTranslation();
  const strings = getHomeStrings(language);
  const { canAccessScreen } = useHomeAccess();
  const inNavGroup = useHomeNavGroup();
  const styles = NEUTRAL_CARD_STYLES;

  if (!canAccessScreen(config.targetScreen)) {
    return null;
  }

  const navigate = () => {
    if (config.onNavigate) {
      config.onNavigate();
      return;
    }
    setScreenAction(config.targetScreen);
    if (config.targetPmSubScreen) {
      setActivePmSubScreenAction(config.targetPmSubScreen);
    }
  };

  if (inNavGroup) {
    return (
      <ScreenLinkRow
        title={config.title}
        hint={config.statusText}
        alignHintMinWidth
        onClick={navigate}
        testId={`home-strip-${config.id}`}
        ariaLabel={`${strings.openModule} ${config.title}`}
        className={className}
      />
    );
  }

  return (
    <button
      type="button"
      data-no-liquid="true"
      data-sq="panel"
      data-sq-border="solid"
      onClick={navigate}
      data-testid={`home-strip-${config.id}`}
      className={`group/row rounded-[var(--r-panel,24px)] sq-elev-card sq-elev-card-hover relative overflow-hidden w-full text-start px-[var(--card-pad,20px)] py-[var(--s3,12px)] flex items-center justify-between gap-3 transition-colors duration-200 cursor-pointer shrink-0 text-[var(--ink)] ${styles.card} ${styles.ring} ${className}`}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span className="t-card font-medium tracking-[-0.01em] normal-case text-[var(--ink)] truncate">
          {config.title}
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0 -me-1">
        {config.statusText && (
          <span className="hidden sm:inline t-label font-normal text-[var(--muted)] tabular-nums whitespace-nowrap border-b border-transparent pb-[1px] group-hover/row:text-[var(--ink)] group-hover/row:border-[var(--ink)]/45 transition-colors">
            {config.statusText}
          </span>
        )}
        <ScreenLinkArrow size="md" />
      </div>
    </button>
  );
};
