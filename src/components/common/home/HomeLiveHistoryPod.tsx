import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, History } from 'lucide-react';
import { Menu, type MenuEntry } from '@/atrium/core';
import { EmptyState } from '../../../atrium/components/EmptyState';
import { KineticEmptyStateMotion } from '../../ui/kinetic/KineticEmptyStateMotion';
import { useTranslation } from '../../../utils/useTranslation';
import { LiveSegmentedControl, type SegmentedOption } from '../../ui/live/LiveSegmentedControl';
import { useHomeAccess } from './HomeShell';
import { HomeKineticEventRow } from './HomeKineticEventRow';
import { getHomeStrings, l3 } from './homeLocalization';
import type { HomeDailyEvent, HomeHistoriqueFilterOption } from './homeTypes';

export interface HomeLiveHistoryPodProps {
  title?: string;
  subtitle?: string;
  events: HomeDailyEvent[];
  filters?: HomeHistoriqueFilterOption[];
  initialLimit?: number;
  inHeroSlot?: boolean;
  className?: string;
}

const INCREMENT_STEP = 16;
const MAX_INLINE_CATEGORY_TABS = 3;

export const HomeLiveHistoryPod: React.FC<HomeLiveHistoryPodProps> = ({
  title,
  events,
  filters = [],
  initialLimit = 12,
  inHeroSlot = false,
  className = '',
}) => {
  const { language, isRtl } = useTranslation();
  const strings = getHomeStrings(language);
  const { canAccessScreen } = useHomeAccess();
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(initialLimit);

  useEffect(() => {
    setVisibleCount(initialLimit);
  }, [initialLimit, activeFilter]);

  const accessibleEvents = useMemo(
    () =>
      events.filter((ev) =>
        ev.targetScreen ? canAccessScreen(ev.targetScreen) : true
      ),
    [events, canAccessScreen]
  );

  const { inlineOptions, overflowMenuItems } = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of accessibleEvents) {
      counts.set(ev.categoryKey, (counts.get(ev.categoryKey) || 0) + 1);
    }

    const activeCategories = filters
      .map((f, orderIdx) => ({
        id: f.id,
        label: f.label,
        count: counts.get(f.id) || 0,
        orderIdx,
      }))
      .filter((f) => f.count > 0 || f.id === activeFilter)
      .sort((a, b) => (b.count - a.count) || (a.orderIdx - b.orderIdx));

    let inlineCats = activeCategories.slice(0, MAX_INLINE_CATEGORY_TABS);
    let overflowCats = activeCategories.slice(MAX_INLINE_CATEGORY_TABS);

    // Keep the white spring thumb honestly on the active filter if selected from More
    if (
      activeFilter !== 'all' &&
      overflowCats.some((c) => c.id === activeFilter)
    ) {
      const selectedCat = overflowCats.find((c) => c.id === activeFilter)!;
      const bumpedCat = inlineCats[MAX_INLINE_CATEGORY_TABS - 1];
      inlineCats = [...inlineCats.slice(0, MAX_INLINE_CATEGORY_TABS - 1), selectedCat];
      overflowCats = [
        bumpedCat,
        ...overflowCats.filter((c) => c.id !== activeFilter),
      ].sort((a, b) => (b.count - a.count) || (a.orderIdx - b.orderIdx));
    }

    const options: SegmentedOption[] = [
      { value: 'all', label: strings.historiqueAllFilter },
      ...inlineCats.map((chip) => ({
        value: chip.id,
        label: chip.label,
      })),
    ];

    const overflowItems: MenuEntry[] = overflowCats.map((chip) => ({
      id: chip.id,
      label: chip.label,
      onSelect: () => setActiveFilter(chip.id),
    }));

    return { inlineOptions: options, overflowMenuItems: overflowItems };
  }, [accessibleEvents, filters, strings.historiqueAllFilter, activeFilter]);

  const filteredEvents = useMemo(
    () =>
      accessibleEvents.filter((ev) =>
        activeFilter === 'all' ? true : ev.categoryKey === activeFilter
      ),
    [accessibleEvents, activeFilter]
  );

  const visibleEvents = useMemo(
    () => filteredEvents.slice(0, visibleCount),
    [filteredEvents, visibleCount]
  );
  const isShowingAll = visibleCount >= filteredEvents.length;

  const hasFilters = activeFilter !== 'all';

  const resetFilters = () => {
    setActiveFilter('all');
  };

  return (
    <section
      data-testid="home-row-historique"
      data-sq="panel"
      data-sq-border="solid"
      className={`rounded-[var(--r-panel,24px)] sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-[var(--card-pad,20px)] text-[var(--ink)] text-start flex flex-col justify-between gap-[var(--s4,16px)] min-w-0 ${
        inHeroSlot ? 'h-full min-h-[260px]' : ''
      } ${className}`.trim()}
    >
      {/* Top metadata row matching hero cards */}
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 pb-1 min-w-0">
        <h2 className="text-[16px] font-semibold tracking-[-0.02em] leading-[1.25] normal-case text-[var(--ink)] truncate min-w-0">
          {title || strings.historiqueTitle}
        </h2>

        {(hasFilters || inlineOptions.length > 1 || overflowMenuItems.length > 0) && (
          <div className="flex items-center gap-2 ms-auto shrink-0 max-w-full">
            {hasFilters && (
              <button
                type="button"
                data-no-liquid="true"
                onClick={resetFilters}
                className="atr-setup-ghost rounded-full font-medium whitespace-nowrap cursor-pointer shrink-0 h-[32px] px-3.5 text-[13px] focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
              >
                {strings.historiqueReset}
              </button>
            )}
            {inlineOptions.length > 1 && (
              <div className="max-w-full overflow-x-auto flex items-center shrink-0 py-1.5 -my-1.5 px-1 -mx-1">
                <LiveSegmentedControl
                  size="md"
                  variant="neutral"
                  aria-label={title || strings.historiqueTitle}
                  options={inlineOptions}
                  value={activeFilter}
                  onValueChange={setActiveFilter}
                />
              </div>
            )}
            {overflowMenuItems.length > 0 && (
              <Menu
                aria-label={l3(language, 'Plus de filtres', 'More filters', 'المزيد من الفلاتر')}
                placement={isRtl ? 'bottom-start' : 'bottom-end'}
                items={overflowMenuItems}
                trigger={(triggerProps, { open }) => (
                  <button
                    {...triggerProps}
                    type="button"
                    data-no-liquid="true"
                    className={`h-[36px] px-3 rounded-[10px] inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap cursor-pointer shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2 ${
                      open
                        ? 'bg-[var(--hover)] text-[var(--ink)]'
                        : 'bg-[rgba(118,118,128,0.11)] dark:bg-[rgba(118,118,128,0.24)] text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    <span>{l3(language, 'Plus', 'More', 'المزيد')}</span>
                    <ChevronDown
                      size={14}
                      strokeWidth={1.8}
                      aria-hidden="true"
                      className={`transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
                    />
                  </button>
                )}
              />
            )}
          </div>
        )}
      </div>

      {/* Content area separated by whitespace */}
      {visibleEvents.length > 0 ? (
        <div
          role="list"
          className={`divide-y divide-[var(--line)] min-w-0 ${
            inHeroSlot ? 'flex-1 max-h-[240px] overflow-y-auto -mx-2 px-2' : ''
          }`}
        >
          {visibleEvents.map((event, idx) => (
            <HomeKineticEventRow
              key={event.id}
              event={event}
              index={idx}
              isExpanded={expandedId === event.id}
              onToggleExpand={(id) => setExpandedId((prev) => (prev === id ? null : id))}
              openLabel={strings.openModule}
            />
          ))}
        </div>
      ) : (
        <div
          className={`pt-2 min-h-[260px] flex flex-col ${
            inHeroSlot ? 'flex-1 justify-center' : ''
          }`}
        >
          <KineticEmptyStateMotion motionKey={`history-empty-${activeFilter}-${language}`}>
            <EmptyState
              variant="island"
              tone="neutral"
              width={420}
              ghostRows={3}
              icon={<History size={20} strokeWidth={1.8} aria-hidden="true" />}
              title={
                hasFilters
                  ? strings.historiqueEmptyTitle
                  : strings.historiqueNoEventsTitle
              }
              description={
                hasFilters
                  ? strings.historiqueEmptyDesc
                  : strings.historiqueNoEventsDesc
              }
              primaryAction={
                hasFilters
                  ? {
                      label: strings.historiqueEmptyCta,
                      onClick: resetFilters,
                    }
                  : undefined
              }
            />
          </KineticEmptyStateMotion>
        </div>
      )}

      {/* Footer pagination bar */}
      {visibleEvents.length > 0 && filteredEvents.length > initialLimit && (
        <div className="pt-[var(--s3,12px)] border-t border-[var(--line)] flex items-baseline justify-end gap-3 shrink-0">
          <button
            type="button"
            data-no-liquid="true"
            onClick={() =>
              setVisibleCount((prev) =>
                prev >= filteredEvents.length
                  ? initialLimit
                  : Math.min(filteredEvents.length, prev + INCREMENT_STEP)
              )
            }
            className="atr-setup-ghost rounded-full font-medium whitespace-nowrap cursor-pointer shrink-0 h-[32px] px-3.5 text-[13px] focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
          >
            {isShowingAll
              ? strings.historiqueShowLess
              : strings.historiqueShowAll}
          </button>
        </div>
      )}
    </section>
  );
};

(HomeLiveHistoryPod as React.FC<HomeLiveHistoryPodProps> & { __homeSlot?: string }).__homeSlot = 'history';
