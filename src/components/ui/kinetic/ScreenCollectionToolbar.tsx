import React, { useCallback, useContext, useLayoutEffect, useMemo, useRef } from 'react';
import {
  SlidersHorizontal,
  List,
  LayoutGrid,
  Calendar,
  X,
} from 'lucide-react';
import { Seek } from '../Seek';
import { LiveSegmentedControl, SegmentedOption } from '../live/LiveSegmentedControl';
import { LiveIconButton } from '../live/LiveIconButton';
import { ScreenPodBridgeContext } from './ScreenPod';
import { ListAdvancedMenuButton } from './ListAdvancedMenuButton';
import { ExportIconButton } from './ExportIconButton';
import { ActionTooltip } from '../shortcuts';

export interface ActiveFilterChip {
  key: string;
  label: string;
  title?: string;
  onRemove: () => void;
}

export interface ScreenCollectionToolbarProps {
  title?: string;
  ariaLabel?: string;
  liveRegionText?: string;
  language?: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchPlaceholder?: string;
  statusOptions?: SegmentedOption[];
  statusValue?: string;
  onStatusChange?: (val: string) => void;
  statusAriaLabel?: string;
  hasActiveAdvancedFilters?: boolean;
  activeFiltersCount?: number;
  isFilterModalOpen?: boolean;
  filterButtonRef?: React.Ref<HTMLButtonElement>;
  onToggleFilterModal?: () => void;
  viewMode: 'list' | 'grid' | 'calendar';
  onViewModeChange: (mode: 'list' | 'grid' | 'calendar') => void;
  onViewTransitionSettle?: (val: string) => void;
  showViewToggle?: boolean;
  customViewOptions?: SegmentedOption[];
  customViewValue?: string;
  onCustomViewChange?: (val: string) => void;
  showCalendarToggle?: boolean;
  showRowSizeToggle?: boolean;
  onExport?: () => void | Promise<void>;
  exportTooltip?: string;
  onPrint?: () => void;
  extraTrailingControls?: React.ReactNode;
  activeChips?: ActiveFilterChip[];
  onResetAllFilters?: () => void;
}

export const ScreenCollectionToolbar: React.FC<ScreenCollectionToolbarProps> = React.memo(({
  title,
  ariaLabel,
  liveRegionText,
  language = 'fr',
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  statusOptions,
  statusValue,
  onStatusChange,
  statusAriaLabel,
  hasActiveAdvancedFilters = false,
  activeFiltersCount = 0,
  isFilterModalOpen = false,
  filterButtonRef,
  onToggleFilterModal,
  viewMode,
  onViewModeChange,
  onViewTransitionSettle,
  showViewToggle = true,
  customViewOptions,
  customViewValue,
  onCustomViewChange,
  showCalendarToggle = false,
  showRowSizeToggle = true,
  onExport,
  exportTooltip,
  onPrint,
  extraTrailingControls,
  activeChips = [],
  onResetAllFilters,
}) => {
  const viewSwitcherOptions = useMemo(() => {
    const listLabel =
      language === 'ar' ? 'عرض القائمة' : language === 'fr' ? 'Vue liste' : 'List View';
    const gridLabel =
      language === 'ar' ? 'عرض الشبكة' : language === 'fr' ? 'Vue grille' : 'Grid View';
    const calLabel =
      language === 'ar' ? 'عرض التقويم' : language === 'fr' ? 'Vue calendrier' : 'Calendar View';
    const opts: SegmentedOption[] = [
      { value: 'list', icon: <List size={16} strokeWidth={1.8} aria-hidden="true" />, tooltip: listLabel, 'aria-label': listLabel },
      { value: 'grid', icon: <LayoutGrid size={16} strokeWidth={1.8} aria-hidden="true" />, tooltip: gridLabel, 'aria-label': gridLabel },
    ];
    if (showCalendarToggle) {
      opts.push({
        value: 'calendar',
        icon: <Calendar size={16} strokeWidth={1.8} aria-hidden="true" />,
        tooltip: calLabel,
        'aria-label': calLabel,
      });
    }
    return opts;
  }, [showCalendarToggle, language]);

  const exportLabels = useMemo(
    () => ({
      idle: language === 'ar' ? 'تصدير' : language === 'fr' ? 'Exporter' : 'Export',
      busy:
        language === 'ar'
          ? 'جاري التصدير'
          : language === 'fr'
          ? 'Exportation...'
          : 'Exporting...',
      done: language === 'ar' ? 'تم التصدير' : language === 'fr' ? 'Exporté' : 'Exported',
      error: language === 'ar' ? 'فشل' : language === 'fr' ? 'Échec' : 'Failed',
    }),
    [language]
  );

  const handleExportPress = useMemo(() => {
    if (!onExport) return undefined;
    return async () => {
      await new Promise((resolve) => setTimeout(resolve, 450));
      await onExport();
    };
  }, [onExport]);

  const podBridge = useContext(ScreenPodBridgeContext);
  const ownerIdRef = useRef<symbol | null>(null);
  if (ownerIdRef.current === null) {
    ownerIdRef.current = Symbol('ScreenCollectionToolbar');
  }

  const inferredTotalCount = useMemo(() => {
    const firstOpt = statusOptions?.[0];
    if (
      firstOpt &&
      typeof firstOpt.count === 'number' &&
      /^(all|tous|tout|everything|overview)$/i.test(String(firstOpt.value))
    ) {
      return firstOpt.count;
    }
    return undefined;
  }, [statusOptions]);

  const activeFilterLabels = useMemo(
    () => activeChips.map((c) => c.label).filter(Boolean),
    [activeChips]
  );
  const chipKey = activeFilterLabels.join('\u0001');

  useLayoutEffect(() => {
    if (!podBridge) return;
    const ownerId = ownerIdRef.current!;
    podBridge.syncToolbar(
      ownerId,
      {
        searchQuery,
        hasSearchSetter: Boolean(onSearchChange),
        statusValue,
        hasActiveAdvancedFilters,
        activeFilterLabels,
        chipKey,
        hasReset: Boolean(onResetAllFilters),
        totalCount: inferredTotalCount,
      },
      {
        onSearchChange,
        onResetAllFilters,
      }
    );
  }, [
    podBridge,
    searchQuery,
    onSearchChange,
    statusValue,
    hasActiveAdvancedFilters,
    activeFilterLabels,
    chipKey,
    onResetAllFilters,
    inferredTotalCount,
  ]);

  useLayoutEffect(() => {
    if (!podBridge) return;
    const ownerId = ownerIdRef.current!;
    return () => {
      podBridge.clearToolbar(ownerId);
    };
  }, [podBridge]);

  const defaultStatusValue =
    statusOptions && statusOptions.length > 0 && statusOptions[0].value !== undefined
      ? String(statusOptions[0].value)
      : undefined;

  const isStatusFiltered = Boolean(
    statusValue !== undefined &&
      defaultStatusValue !== undefined &&
      statusValue !== defaultStatusValue
  );

  const canResetFilters =
    Boolean(searchQuery?.trim()) ||
    isStatusFiltered ||
    hasActiveAdvancedFilters ||
    activeChips.length > 0;

  const handleResetAllFilters = useCallback(() => {
    onSearchChange?.('');
    if (defaultStatusValue !== undefined && onStatusChange) {
      onStatusChange(defaultStatusValue);
    }
    onResetAllFilters?.();
  }, [onSearchChange, defaultStatusValue, onStatusChange, onResetAllFilters]);

  const defaultSearchPlaceholder =
    searchPlaceholder ||
    (language === 'ar' ? 'بحث...' : language === 'fr' ? 'Rechercher...' : 'Search...');

  const searchControl = (
    <div data-guide-target="toolbar-search" className="inline-flex items-center shrink-0 max-w-full">
      <ActionTooltip label={defaultSearchPlaceholder} shortcutId="toolbar.local_search" side="bottom">
        <div className="inline-flex items-center shrink-0 max-w-full">
          <Seek
            value={searchQuery}
            onChange={onSearchChange}
            placeholder={defaultSearchPlaceholder}
            shutSize={36}
            openWidth={220}
            shape="squircle"
            variant="ghost"
            className="shrink-0 max-w-full"
          />
        </div>
      </ActionTooltip>
    </div>
  );

  const statusControl =
    statusOptions && statusOptions.length > 0 && onStatusChange ? (
      <div data-guide-target="toolbar-status" className="flex items-center max-w-full overflow-x-auto shrink min-w-0">
        <LiveSegmentedControl
          size="md"
          variant="neutral"
          options={statusOptions}
          value={statusValue ?? String(statusOptions[0]?.value ?? '')}
          onValueChange={onStatusChange}
          aria-label={statusAriaLabel || ariaLabel || title}
        />
      </div>
    ) : null;

  const filterControl = onToggleFilterModal ? (
    <div data-guide-target="toolbar-filters" className="relative inline-flex items-center shrink-0">
      <ActionTooltip
        label={
          language === 'ar'
            ? 'مرشحات متقدمة'
            : language === 'fr'
            ? 'Filtres avancés'
            : 'Advanced Filters'
        }
        shortcutId="toolbar.advanced_filters"
        side="bottom"
      >
        <LiveIconButton
          ref={filterButtonRef}
          type="button"
          data-filter-trigger="true"
          data-active={hasActiveAdvancedFilters || isFilterModalOpen ? 'true' : undefined}
          size={36}
          shape="squircle"
          tone="ghost"
          onClick={onToggleFilterModal}
          badge={activeFiltersCount > 0 ? activeFiltersCount : null}
          aria-label={
            activeFiltersCount > 0
              ? `${
                  language === 'ar'
                    ? 'مرشحات متقدمة'
                    : language === 'fr'
                    ? 'Filtres avancés'
                    : 'Advanced Filters'
                } (${activeFiltersCount})`
              : language === 'ar'
              ? 'مرشحات متقدمة'
              : language === 'fr'
              ? 'Filtres avancés'
              : 'Advanced Filters'
          }
          aria-expanded={isFilterModalOpen}
          aria-haspopup="dialog"
          icon={<SlidersHorizontal size={16} strokeWidth={2} aria-hidden="true" />}
        />
      </ActionTooltip>
    </div>
  ) : null;

  const trailingTools = (
    <div data-toolbar-tools="true" className="flex items-center gap-2 shrink-0">
      {showViewToggle && (
        <div data-guide-target="toolbar-views" className="inline-flex items-center shrink-0">
          <ActionTooltip
            label={
              language === 'ar'
                ? 'تبديل طريقة العرض'
                : language === 'fr'
                ? 'Changer de vue'
                : 'Switch view'
            }
            shortcutId="toolbar.cycle_view"
            side="bottom"
          >
            <div className="inline-flex shrink-0">
              <LiveSegmentedControl
                size="md"
                variant="neutral"
                options={customViewOptions || viewSwitcherOptions}
                value={customViewOptions ? customViewValue ?? '' : viewMode}
                onValueChange={(val) => {
                  if (customViewOptions && onCustomViewChange) {
                    onCustomViewChange(val);
                  } else {
                    onViewModeChange(val as 'list' | 'grid' | 'calendar');
                  }
                }}
                onTransitionSettle={onViewTransitionSettle}
                aria-label="View Switcher"
              />
            </div>
          </ActionTooltip>
        </div>
      )}
      {extraTrailingControls}
      {handleExportPress && (
        <div data-guide-target="toolbar-export" className="inline-flex items-center shrink-0">
          <ActionTooltip
            label={exportTooltip || exportLabels.idle}
            shortcutId="toolbar.export"
            side="bottom"
          >
            <ExportIconButton
              size={36}
              language={language}
              onPress={handleExportPress}
              aria-label={exportTooltip || exportLabels.idle}
            />
          </ActionTooltip>
        </div>
      )}
      <ListAdvancedMenuButton
        language={language}
        podId={podBridge?.podId ?? null}
        canResetFilters={canResetFilters}
        onResetAllFilters={handleResetAllFilters}
        onPrint={onPrint}
        showRowDensity={showRowSizeToggle}
      />
    </div>
  );

  const isSplitLayout = !title;

  return (
    <div data-guide-target="toolbar-root" className="flex flex-col gap-[var(--s3,12px)]">
      {isSplitLayout ? (
        <div className="flex flex-wrap items-center justify-between gap-x-[var(--s4,16px)] gap-y-[var(--s2,8px)] w-full">
          {liveRegionText && (
            <div aria-live="polite" className="sr-only">
              {liveRegionText}
            </div>
          )}

          {/* Start: Primary filter & find controls anchored flush left under the header; Seek expands rightward into open space */}
          <div className="flex flex-wrap md:flex-nowrap items-center justify-start gap-[var(--s2,8px)] min-w-0 max-w-full">
            {statusControl}
            {filterControl}
            {searchControl}
          </div>

          {/* End: Secondary view & utility controls anchored flush right */}
          <div className="flex items-center justify-end gap-2 shrink-0 ms-auto">
            {trailingTools}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-[var(--s4,16px)] gap-y-[var(--s2,8px)] w-full px-1 pb-1">
          {/* Left: Home-matched 16px semibold sentence-case heading + Polite aria-live count */}
          <div className="flex items-center gap-[var(--s2,8px)] min-w-[160px] flex-1">
            <h2 className="t-pod font-semibold tracking-[-0.02em] leading-[1.25] normal-case text-[var(--ink)] truncate">
              {title}
            </h2>
            {liveRegionText && (
              <div aria-live="polite" className="sr-only">
                {liveRegionText}
              </div>
            )}
          </div>

          {/* Right: Exact Control Order & 40px Height */}
          <div className="flex flex-wrap md:flex-nowrap items-center justify-end gap-[var(--s2,8px)] min-w-0 max-w-full ms-auto">
            {searchControl}
            {statusControl}
            {filterControl}
            {trailingTools}
          </div>
        </div>
      )}

      {/* Removable Active Filter Chips Row */}
      {activeChips.length > 0 && (
        <div
          className={`flex items-center gap-[var(--s2,8px)] flex-wrap ${
 isSplitLayout ? '' : 'px-1'
 } t-label leading-[1.35]`}
        >
          <span className="text-[var(--muted)] t-label">
            {language === 'ar'
              ? 'المرشحات النشطة:'
              : language === 'fr'
              ? 'Filtres actifs :'
              : 'Active filters:'}
          </span>
          {activeChips.map((chip) => (
            <span
              key={chip.key}
              title={chip.title || chip.label}
              className="inline-flex items-center gap-[var(--pill-gap,6px)] h-[26px] px-[10px] rounded-full bg-[var(--atr-hl)] text-[var(--brand-text)] t-label font-medium"
            >
              <span>{chip.label}</span>
              <button
                type="button"
                data-no-liquid="true"
                onClick={chip.onRemove}
                className="hover:text-[var(--ink)] transition-colors cursor-pointer"
                title={
                  language === 'ar'
                    ? 'إزالة المرشح'
                    : language === 'fr'
                    ? 'Supprimer filtre'
                    : 'Remove filter'
                }
                aria-label={`Remove ${chip.label} filter`}
              >
                <X size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            </span>
          ))}
          {onResetAllFilters && (
            <button
              type="button"
              data-no-liquid="true"
              onClick={onResetAllFilters}
              title={
                language === 'ar'
                  ? 'إعادة تعيين كافة المرشحات'
                  : language === 'fr'
                  ? 'Réinitialiser tous les filtres'
                  : 'Reset all filters'
              }
              className="t-label font-medium text-[var(--muted)] hover:text-[var(--ink)] underline cursor-pointer px-[var(--s1,4px)]"
            >
              {language === 'ar' ? 'إعادة' : language === 'fr' ? 'Effacer' : 'Reset'}
            </button>
          )}
        </div>
      )}
    </div>
  );
});

ScreenCollectionToolbar.displayName = 'ScreenCollectionToolbar';
