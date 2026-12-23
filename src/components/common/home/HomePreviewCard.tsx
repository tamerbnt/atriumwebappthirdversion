import React from 'react';
import { ArrowUpRight } from 'lucide-react';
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
      <button
        type="button"
        data-no-liquid="true"
        data-sq="row"
        data-sq-border="none"
        onClick={navigate}
        data-testid={`home-preview-${config.id}`}
        aria-label={`${strings.openModule} ${config.title}`}
        className={`group/row w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-start hover:bg-[var(--hover)] active:bg-[var(--hover)] transition-colors duration-150 cursor-pointer min-w-0 text-[var(--ink)] ${styles.ring} ${className}`}
      >
        <span className="text-[15px] font-medium leading-[1.3] tracking-[-0.01em] text-[var(--ink)] truncate flex-1 min-w-0">
          {config.title}
        </span>

        <span className="shrink-0 flex items-center gap-2 min-w-0 max-w-[55%] -me-1">
          {config.statusHint ? (
            typeof config.statusHint === 'string' ? (
              <span className="text-[13px] font-normal tabular-nums leading-none text-[var(--muted)] border-b border-transparent pb-[1px] group-hover/row:text-[var(--ink)] group-hover/row:border-[var(--ink)]/45 transition-colors duration-150 whitespace-nowrap truncate">
                {config.statusHint}
              </span>
            ) : (
              <span className="inline-flex items-baseline gap-1.5 leading-none border-b border-transparent pb-[1px] group-hover/row:border-[var(--ink)]/45 transition-colors duration-150 whitespace-nowrap">
                <span className="text-[13.5px] font-medium tabular-nums text-[var(--ink)]/75 group-hover/row:text-[var(--ink)] transition-colors duration-150 text-end">
                  {config.statusHint.value}
                </span>
                {config.statusHint.label ? (
                  <span className="min-w-[72px] sm:min-w-[76px] text-start text-[13px] font-normal text-[var(--muted)] group-hover/row:text-[var(--ink)] transition-colors duration-150">
                    {config.statusHint.label}
                  </span>
                ) : null}
              </span>
            )
          ) : null}
          <span
            aria-hidden="true"
            className="w-7 h-7 shrink-0 rounded-full inline-flex items-center justify-center text-[var(--text-3)] border border-transparent group-hover/row:text-[var(--ink)] group-hover/row:bg-[var(--card)] group-hover/row:border-[var(--line)] transition-all duration-200"
          >
            <ArrowUpRight
              size={15}
              strokeWidth={2}
              className="transition-transform duration-200 ease-out group-hover/row:translate-x-[1.5px] group-hover/row:-translate-y-[1.5px] rtl:scale-x-[-1] rtl:group-hover/row:-translate-x-[1.5px]"
            />
          </span>
        </span>
      </button>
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
            <span className="text-[16px] font-semibold tracking-[-0.02em] leading-[1.25] normal-case text-[var(--ink)] truncate">
              {config.title}
            </span>
          </button>

          <button
            type="button"
            data-no-liquid="true"
            onClick={navigate}
            aria-label={`${strings.openModule} ${config.title}`}
            className={`text-[13px] font-medium text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer whitespace-nowrap shrink-0 transition-colors ${styles.ring} rounded-[var(--r-check,6px)]`}
          >
            {strings.openModule}
          </button>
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
                    <div className="text-[13.5px] font-medium text-[var(--ink)] truncate">
                      {row.primary}
                    </div>
                    {row.secondary && (
                      <div className="text-[13px] text-[var(--text-3)] truncate tabular-nums">
                        {row.secondary}
                      </div>
                    )}
                  </div>

                  {row.trailing && (
                    <span className="text-[13px] font-semibold text-[var(--ink)] tabular-nums whitespace-nowrap shrink-0">
                      {row.trailing}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="pt-[var(--s4,16px)] border-t border-[var(--line)] flex-1 flex flex-col items-start justify-center gap-2.5">
            <p className="text-[13.5px] leading-[1.5] text-[var(--muted)]">
              {config.emptyTitle}
            </p>
            {config.emptyCtaLabel && (
              <button
                type="button"
                data-no-liquid="true"
                onClick={config.onEmptyAction || navigate}
                className="atr-setup-ghost h-[32px] px-3.5 rounded-full text-[13px] font-medium cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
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
          <button
            type="button"
            data-no-liquid="true"
            onClick={navigate}
            className={`inline-flex items-center text-[13px] font-semibold text-[var(--ink)] hover:underline cursor-pointer whitespace-nowrap shrink-0 ${styles.ring} rounded-[var(--r-check,6px)]`}
          >
            {config.viewAllLabel || strings.viewAll}
          </button>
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
      <button
        type="button"
        data-no-liquid="true"
        data-sq="row"
        data-sq-border="none"
        onClick={navigate}
        data-testid={`home-strip-${config.id}`}
        aria-label={`${strings.openModule} ${config.title}`}
        className={`group/row w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-start hover:bg-[var(--hover)] active:bg-[var(--hover)] transition-colors duration-150 cursor-pointer min-w-0 text-[var(--ink)] ${styles.ring} ${className}`}
      >
        <span className="text-[15px] font-medium leading-[1.3] tracking-[-0.01em] text-[var(--ink)] truncate flex-1 min-w-0">
          {config.title}
        </span>

        <span className="shrink-0 flex items-center gap-2 min-w-0 max-w-[55%] -me-1">
          {config.statusText ? (
            <span className="text-[13px] font-normal tabular-nums leading-none text-[var(--muted)] border-b border-transparent pb-[1px] group-hover/row:text-[var(--ink)] group-hover/row:border-[var(--ink)]/45 transition-colors duration-150 whitespace-nowrap truncate min-w-[72px] sm:min-w-[76px] text-end">
              {config.statusText}
            </span>
          ) : null}
          <span
            aria-hidden="true"
            className="w-7 h-7 shrink-0 rounded-full inline-flex items-center justify-center text-[var(--text-3)] border border-transparent group-hover/row:text-[var(--ink)] group-hover/row:bg-[var(--card)] group-hover/row:border-[var(--line)] transition-all duration-200"
          >
            <ArrowUpRight
              size={15}
              strokeWidth={2}
              className="transition-transform duration-200 ease-out group-hover/row:translate-x-[1.5px] group-hover/row:-translate-y-[1.5px] rtl:scale-x-[-1] rtl:group-hover/row:-translate-x-[1.5px]"
            />
          </span>
        </span>
      </button>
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
      className={`group/card rounded-[var(--r-panel,24px)] sq-elev-card sq-elev-card-hover relative overflow-hidden w-full text-start px-[var(--card-pad,20px)] py-[var(--s3,12px)] flex items-baseline justify-between gap-3 transition-colors duration-200 cursor-pointer shrink-0 text-[var(--ink)] ${styles.card} ${styles.ring} ${className}`}
    >
      <div className="flex items-baseline gap-2.5 min-w-0 flex-1">
        <span className="text-[15px] font-medium tracking-[-0.01em] normal-case text-[var(--ink)] truncate">
          {config.title}
        </span>
      </div>

      <div className="flex items-baseline gap-3 shrink-0">
        {config.statusText && (
          <span className="hidden sm:inline text-[13px] font-normal text-[var(--muted)] tabular-nums whitespace-nowrap border-b border-transparent pb-[1px] group-hover/card:text-[var(--ink)] group-hover/card:border-[var(--ink)]/45 transition-colors">
            {config.statusText}
          </span>
        )}
        <span className="text-[13px] font-medium text-[var(--muted)] group-hover/card:text-[var(--ink)] whitespace-nowrap transition-colors">
          {strings.openModule}
        </span>
      </div>
    </button>
  );
};
