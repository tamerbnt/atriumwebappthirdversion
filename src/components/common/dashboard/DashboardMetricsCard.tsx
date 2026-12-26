import React from 'react';

export interface DashboardSummaryMetric {
  id?: string;
  label: string;
  value: React.ReactNode;
  meta?: React.ReactNode;
  valueClassName?: string;
}

export interface DashboardMetricsCardProps {
  items: DashboardSummaryMetric[];
  /** Override responsive grid columns if needed. */
  columnsClassName?: string;
  /** Optional slightly smaller value size override (uses t-kpi-m instead of t-kpi). */
  compact?: boolean;
  className?: string;
  'data-testid'?: string;
}

function getDefaultGridLayout(count: number): {
  gridClass: string;
  getDividerClass: (idx: number) => string;
} {
  if (count <= 2) {
    return {
      gridClass: 'grid-cols-1 sm:grid-cols-2',
      getDividerClass: (idx) =>
        idx % 2 !== 0 ? 'sm:border-s sm:ps-[var(--s6,24px)] lg:ps-[var(--s7,32px)]' : '',
    };
  }
  if (count === 4) {
    return {
      gridClass: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
      getDividerClass: (idx) =>
        [
          idx % 2 !== 0 ? 'sm:border-s sm:ps-[var(--s6,24px)]' : '',
          idx % 4 !== 0
            ? 'lg:border-s lg:ps-[var(--s6,24px)] xl:ps-[var(--s7,32px)]'
            : 'lg:border-s-0 lg:ps-0',
        ]
          .filter(Boolean)
          .join(' '),
    };
  }
  // 3, 5, 6+ items: spacious 3-column rhythm on desktop (e.g. 2 balanced rows for 6 metrics)
  return {
    gridClass: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
    getDividerClass: (idx) =>
      [
        idx % 2 !== 0 ? 'sm:border-s sm:ps-[var(--s6,24px)]' : '',
        idx % 3 !== 0
          ? 'lg:border-s lg:ps-[var(--s6,24px)] xl:ps-[var(--s7,32px)]'
          : 'lg:border-s-0 lg:ps-0',
      ]
        .filter(Boolean)
        .join(' '),
  };
}

/**
 * Single unified summary card displaying key metrics with bold Atrium KPI
 * typography, generous breathing room, balanced desktop rows, and row-aware
 * logical hairline dividers.
 */
export const DashboardMetricsCard: React.FC<DashboardMetricsCardProps> = ({
  items,
  columnsClassName,
  compact = false,
  className = '',
  'data-testid': testId,
}) => {
  if (items.length === 0) return null;

  const { gridClass, getDividerClass } = getDefaultGridLayout(items.length);

  return (
    <div
      data-testid={testId}
      data-sq="card"
      data-sq-border="solid"
      className={`sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-[var(--s6,24px)] sm:p-[var(--s7,32px)] ${className}`.trim()}
    >
      <div
        className={`grid ${
          columnsClassName || gridClass
        } gap-x-[var(--s6,24px)] lg:gap-x-[var(--s7,32px)] gap-y-[var(--s6,24px)] lg:gap-y-[var(--s7,32px)] items-start`}
      >
        {items.map((metric, idx) => (
          <div
            key={metric.id || metric.label || idx}
            className={`min-w-0 flex flex-col gap-[var(--s2,8px)] border-[var(--atr-divider,var(--line))] ${
              columnsClassName ? '' : getDividerClass(idx)
            }`}
          >
            <span className="t-cap text-[var(--muted)]">{metric.label}</span>
            <span
              className={`${
                compact ? 't-kpi-m' : 't-kpi'
              } tabular-nums leading-[1.1] ${metric.valueClassName || 'text-[var(--ink)]'}`}
            >
              {metric.value}
            </span>
            {metric.meta && (
              <span className="t-cap text-[var(--muted)] tabular-nums mt-[var(--s1,4px)]">
                {metric.meta}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
