import React from 'react';
import { setScreenAction, setActivePmSubScreenAction } from '../../../services/store';
import type { ActiveScreen } from '../../../services/store';
import { useTranslation } from '../../../utils/useTranslation';
import { formatHomeHeroDate, l3 } from './homeLocalization';
import type { HomeAnchorStat } from './homeTypes';
import { useHomeAccess } from './HomeShell';

export interface HomeAnchorCardProps {
  eyebrow?: string;
  dateLabel?: string;
  headline?: string;
  summary?: string;
  stats?: HomeAnchorStat[];
  title?: string;
  value?: string | number;
  unit?: string;
  badgeText?: string;
  badgeVariant?: 'amber' | 'orange' | 'green' | 'red' | 'neutral' | 'success' | 'warning';
  sublabel?: string;
  targetScreen?: ActiveScreen;
  targetPmSubScreen?: string;
  onNavigate?: () => void;
  className?: string;
}

export const HomeAnchorCard: React.FC<HomeAnchorCardProps> = ({
  eyebrow,
  dateLabel,
  headline,
  summary,
  stats,
  title,
  value,
  unit,
  badgeText,
  sublabel,
  targetScreen,
  targetPmSubScreen,
  onNavigate,
  className = '',
}) => {
  const { language } = useTranslation();
  const { canAccessScreen } = useHomeAccess();

  const canNavigateTarget = targetScreen ? canAccessScreen(targetScreen) : false;
  const isInteractive = Boolean(onNavigate || canNavigateTarget);

  const handleClick = () => {
    if (!isInteractive) return;
    if (onNavigate) {
      onNavigate();
      return;
    }
    if (targetScreen && canNavigateTarget) {
      setScreenAction(targetScreen);
      if (targetPmSubScreen) {
        setActivePmSubScreenAction(targetPmSubScreen);
      }
    }
  };
  const resolvedEyebrow = eyebrow || l3(language, "Vue d'ensemble", 'Overview', 'نظرة عامة');
  const resolvedDate =
    dateLabel ||
    (() => {
      const locale = language === 'ar' ? 'ar-DZ' : language === 'fr' ? 'fr-FR' : 'en-US';
      try {
        return new Intl.DateTimeFormat(locale, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }).format(new Date());
      } catch {
        return formatHomeHeroDate(language);
      }
    })();
  const resolvedHeadline =
    headline ||
    (value !== undefined && value !== ''
      ? `${value}${unit ? ` ${unit}` : ''}`
      : title || '');
  const resolvedSummary = summary || sublabel || '';
  const resolvedStats: HomeAnchorStat[] =
    stats && stats.length > 0
      ? stats.slice(0, 3)
      : [
          ...(title && value !== undefined
            ? [{ value, label: title }]
            : []),
          ...(badgeText ? [{ value: badgeText, label: l3(language, 'Statut', 'Status', 'الحالة') }] : []),
        ];

  const cardBody = (
    <div
      data-sq="panel"
      data-sq-border="solid"
      className={`h-full min-h-[220px] flex-1 rounded-[var(--r-panel,24px)] sq-elev-card ${
        isInteractive ? 'sq-elev-card-hover hover:bg-[var(--hover)]' : ''
      } bg-[var(--card)] p-4 sm:p-5 card-opt border-0 [--sq-stroke:var(--sq-stroke-card)] text-[var(--ink)] text-start flex flex-col justify-between gap-3 relative overflow-hidden transition-all duration-150`}
    >
      {/* Top metadata row: Eyebrow + Short Date */}
      <div className="relative z-10 flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium tracking-normal normal-case text-[var(--muted)] truncate">
          {resolvedEyebrow}
        </span>
        <span className="text-[13px] font-normal tracking-normal normal-case text-[var(--muted)] whitespace-nowrap shrink-0 tabular-nums">
          {resolvedDate}
        </span>
      </div>

      {/* Main Condensed Headline + Narrative Summary */}
      <div className="relative z-10 flex flex-col items-start gap-1.5 my-auto py-1">
        <h2 className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] font-semibold text-[clamp(1.375rem,1.9vw,1.625rem)] leading-[1.18] rtl:leading-[1.28] tracking-[-0.02em] normal-case text-[var(--ink)] break-words">
          {resolvedHeadline}
        </h2>
        {resolvedSummary && (
          <p className="text-[14px] leading-[1.48] text-[var(--muted)] max-w-[44ch] line-clamp-2">
            {resolvedSummary}
          </p>
        )}
      </div>

      {/* Bottom Hairline Divider + 3-Stat Strip */}
      {resolvedStats.length > 0 && (
        <div className="relative z-10 pt-2.5 border-t border-[var(--line)] grid grid-cols-3 gap-2 items-end">
          {resolvedStats.map((stat, idx) => (
            <div key={idx} className="min-w-0 flex flex-col items-start gap-[2px]">
              <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] font-semibold text-[22px] sm:text-[24px] leading-[1.15] tracking-[-0.02em] tabular-nums truncate text-[var(--ink)]">
                {stat.value}
              </span>
              <span className="text-[13px] leading-[1.3] text-[var(--muted)] truncate">
                {stat.label}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  if (!isInteractive) {
    return (
      <div className={`h-full flex flex-col rounded-[var(--r-panel,24px)] ${className}`}>
        {cardBody}
      </div>
    );
  }

  return (
    <button
      type="button"
      data-no-liquid="true"
      onClick={handleClick}
      className={`h-full w-full flex flex-col text-start cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2 rounded-[var(--r-panel,24px)] ${className}`}
    >
      {cardBody}
    </button>
  );
};
