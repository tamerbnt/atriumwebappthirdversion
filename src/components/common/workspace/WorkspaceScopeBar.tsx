import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Check,
  ChevronDown,
  Plus,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  BiDateRangePreset,
  Branch,
  Business,
  SupportedLanguage,
  WorkspaceAccountingBasis,
} from '../../../types/index';
import { t } from '../../../utils/i18n';
import { AtriumButton } from '../../ui/AtriumButton';
import { LivePopoverPanel } from '../../ui/live/LivePopoverPanel';
import { LiveSegmentedControl } from '../../ui/live/LiveSegmentedControl';
import { LiveSelect } from '../../ui/live/LiveSelect';
import { CalendarPopover, formatDisplayDate } from '../../ui/CalendarPopover';
import { playSelectionSound } from '../../../utils/soundEngine';

function wtxt(lang: SupportedLanguage, en: string, fr: string, ar: string): string {
  return lang === 'ar' ? ar : lang === 'fr' ? fr : en;
}

const PERIOD_PRESETS: Array<{ id: BiDateRangePreset; key: string }> = [
  { id: 'today', key: 'phase2_bi_period_today' },
  { id: '7d', key: 'phase2_bi_period_7d' },
  { id: '30d', key: 'phase2_bi_period_30d' },
  { id: '90d', key: 'phase2_bi_period_90d' },
  { id: 'ytd', key: 'phase2_bi_period_ytd' },
  { id: 'custom', key: 'phase2_bi_period_custom' },
];

const CURRENCY_OPTIONS = ['DZD', 'EUR', 'USD'] as const;

export interface WorkspaceScopeBarProps {
  language: SupportedLanguage;
  authorizedBusinesses: Business[];
  authorizedBranches: Branch[];
  activeBusinessId: string;
  activeBranchId?: string | null;
  selectedBusinessFilter: string;
  selectedBranchFilter: string;
  onSelectScope: (businessId: string, branchId: string) => void;
  preset: BiDateRangePreset;
  onPresetChange: (preset: BiDateRangePreset) => void;
  customStart: string;
  customEnd: string;
  onCustomStartChange: (isoDate: string) => void;
  onCustomEndChange: (isoDate: string) => void;
  basis: WorkspaceAccountingBasis;
  onBasisChange: (basis: WorkspaceAccountingBasis) => void;
  displayCurrency: string;
  onDisplayCurrencyChange: (currency: string) => void;
  isOwnerOrExecutive: boolean;
  archivedCount: number;
  onRequestSwitch: (businessId: string, branchId: string | undefined, screen: string, contextTitle?: string) => void;
  onOpenCreateBranch: (businessId?: string) => void;
  onOpenRestoreArchived: () => void;
}

export const WorkspaceScopeBar: React.FC<WorkspaceScopeBarProps> = React.memo(({
  language,
  authorizedBusinesses,
  authorizedBranches,
  activeBusinessId,
  activeBranchId,
  selectedBusinessFilter,
  selectedBranchFilter,
  onSelectScope,
  preset,
  onPresetChange,
  customStart,
  customEnd,
  onCustomStartChange,
  onCustomEndChange,
  basis,
  onBasisChange,
  displayCurrency,
  onDisplayCurrencyChange,
  isOwnerOrExecutive,
  archivedCount,
  onRequestSwitch,
  onOpenCreateBranch,
  onOpenRestoreArchived,
}) => {
  const isRtl = language === 'ar';
  const locale = (language === 'ar' ? 'ar' : language === 'en' ? 'en' : 'fr') as 'fr' | 'en' | 'ar';
  const popPlacement = isRtl ? 'bottom-start' : 'bottom-end';

  const [open, setOpen] = useState(false);
  const [scopeQuery, setScopeQuery] = useState('');
  const [dateOpen, setDateOpen] = useState<'start' | 'end' | null>(null);

  const triggerBtnRef = useRef<HTMLButtonElement | null>(null);
  const startDateBtnRef = useRef<HTMLButtonElement | null>(null);
  const endDateBtnRef = useRef<HTMLButtonElement | null>(null);

  const branchesByBusiness = useMemo(() => {
    const map = new Map<string, Branch[]>();
    for (const br of authorizedBranches) {
      const list = map.get(br.businessId);
      if (list) list.push(br);
      else map.set(br.businessId, [br]);
    }
    return map;
  }, [authorizedBranches]);

  const showScopeSearch = authorizedBranches.length >= 5;

  const filteredTree = useMemo(() => {
    const q = scopeQuery.trim().toLowerCase();
    return authorizedBusinesses
      .map((biz) => {
        const bizBranches = branchesByBusiness.get(biz.id) || [];
        if (!q) {
          return { business: biz, branches: bizBranches };
        }
        const bizName = (biz.displayName || biz.name || '').toLowerCase();
        const bizMatches = bizName.includes(q);
        const matchedBranches = bizBranches.filter((br) => {
          const hay = `${br.name} ${br.code || ''}`.toLowerCase();
          return hay.includes(q);
        });
        if (!bizMatches && matchedBranches.length === 0) return null;
        return {
          business: biz,
          branches: bizMatches ? bizBranches : matchedBranches,
        };
      })
      .filter((entry): entry is { business: Business; branches: Branch[] } => entry !== null);
  }, [authorizedBusinesses, branchesByBusiness, scopeQuery]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (selectedBusinessFilter !== 'all' || selectedBranchFilter !== 'all') count += 1;
    if (preset !== '30d') count += 1;
    if (basis !== 'accrual') count += 1;
    if (displayCurrency !== 'DZD') count += 1;
    return count;
  }, [selectedBusinessFilter, selectedBranchFilter, preset, basis, displayCurrency]);

  const periodOptions = useMemo(
    () =>
      PERIOD_PRESETS.map((p) => ({
        value: p.id,
        label: t(p.key, language),
      })),
    [language]
  );

  const handleReset = () => {
    playSelectionSound();
    onSelectScope('all', 'all');
    onPresetChange('30d');
    onBasisChange('accrual');
    onDisplayCurrencyChange('DZD');
    setDateOpen(null);
    setScopeQuery('');
  };

  const closeAll = () => {
    setOpen(false);
    setDateOpen(null);
    setScopeQuery('');
  };

  const filtersButtonLabel = wtxt(language, 'Filters', 'Filtres', 'تصفية');
  const resetLabel = wtxt(language, 'Reset', 'Effacer', 'إعادة');

  return (
    <div data-guide-target="workspace-filters" className="shrink-0">
      <AtriumButton
        ref={triggerBtnRef}
        variant="outline"
        size={44}
        icon={<SlidersHorizontal size={16} strokeWidth={1.8} aria-hidden="true" />}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-workspace-filters-trigger="true"
        onClick={() => {
          playSelectionSound();
          setDateOpen(null);
          setOpen((prev) => !prev);
        }}
        className={`whitespace-nowrap shrink-0 ${activeFilterCount > 0 ? 'bg-[var(--hover)]' : ''}`}
      >
        <span className="inline-flex items-center gap-1.5">
          <span>{filtersButtonLabel}</span>
          {activeFilterCount > 0 && (
            <span className="t-label font-semibold text-[var(--muted)] tabular-nums">
              {activeFilterCount}
            </span>
          )}
          <ChevronDown
            size={15}
            strokeWidth={1.8}
            aria-hidden="true"
            className={`opacity-65 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </AtriumButton>

      <LivePopoverPanel
        anchor={triggerBtnRef.current}
        open={open}
        role="dialog"
        focus={null}
        placement={popPlacement}
        width={348}
        onRequestClose={(reason) => {
          if (dateOpen && reason !== 'escape') return;
          closeAll();
        }}
        className="!p-0 max-w-[calc(100vw-24px)]"
        style={{
          overflow: 'visible',
          maxHeight: 'none',
          borderRadius: '20px',
        }}
        aria-label={filtersButtonLabel}
      >
        <div
          data-sq="panel"
          data-sq-border="solid"
          className="relative w-full max-h-[min(640px,calc(100dvh-24px))] bg-[var(--atr-pop)] [--sq-stroke:var(--sq-stroke-pop)] rounded-[20px] p-5 flex flex-col gap-5 text-[var(--ink)] overflow-hidden select-none"
          style={{
            boxShadow:
              '0 18px 42px -12px rgba(23, 19, 15, 0.16), 0 4px 12px -4px rgba(23, 19, 15, 0.08)',
          }}
        >
          {/* Borderless Header — matches KineticFilterModal (no subtitle) */}
          <div className="flex items-baseline justify-between gap-3 px-0.5 pt-0.5 shrink-0">
            <span className="t-pod font-semibold tracking-[-0.02em] leading-[1.25] normal-case text-[var(--ink)] truncate">
              {filtersButtonLabel}
            </span>
            {activeFilterCount > 0 && (
              <button
                type="button"
                data-no-liquid="true"
                onClick={handleReset}
                className="t-label font-medium leading-[1.3] text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ink)] rounded-[6px] px-1 shrink-0"
              >
                {resetLabel}
              </button>
            )}
          </div>

          <div className="min-h-0 flex-1 flex flex-col gap-5 overflow-y-auto overscroll-contain pe-0.5">
            {/* Period — LiveSelect matching KineticFilterModal */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <label className="t-label font-medium leading-[1.3] text-[var(--muted)]">
                  {wtxt(language, 'Reporting period', 'Période', 'الفترة')}
                </label>
                {preset !== '30d' && (
                  <button
                    type="button"
                    data-no-liquid="true"
                    onClick={() => {
                      playSelectionSound();
                      onPresetChange('30d');
                      setDateOpen(null);
                    }}
                    className="t-label font-normal leading-[1.3] text-[var(--muted)] hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {resetLabel}
                  </button>
                )}
              </div>
              <LiveSelect
                size="md"
                tone="soft"
                className="w-full justify-between"
                aria-label={wtxt(language, 'Reporting period', 'Période', 'الفترة')}
                placement={isRtl ? 'bottom-end' : 'bottom-start'}
                value={preset}
                onValueChange={(val) => {
                  playSelectionSound();
                  const nextPreset = val as BiDateRangePreset;
                  onPresetChange(nextPreset);
                  if (nextPreset === 'custom') {
                    setTimeout(() => setDateOpen('start'), 60);
                  } else {
                    setDateOpen(null);
                  }
                }}
                options={periodOptions}
              />

              {preset === 'custom' && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    ref={startDateBtnRef}
                    type="button"
                    data-no-liquid="true"
                    aria-label={wtxt(language, 'Custom period start', 'Date de début', 'تاريخ البداية')}
                    aria-expanded={dateOpen === 'start'}
                    onClick={() => {
                      playSelectionSound();
                      setDateOpen((prev) => (prev === 'start' ? null : 'start'));
                    }}
                    className="flex-1 h-9 px-3 rounded-[10px] bg-[var(--hover)] hover:bg-[var(--chip)] text-[var(--ink)] t-small tabular-nums transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {formatDisplayDate(customStart, locale) || customStart}
                  </button>
                  <span aria-hidden="true" className="text-[var(--muted)] t-small">
                    →
                  </span>
                  <button
                    ref={endDateBtnRef}
                    type="button"
                    data-no-liquid="true"
                    aria-label={wtxt(language, 'Custom period end', 'Date de fin', 'تاريخ النهاية')}
                    aria-expanded={dateOpen === 'end'}
                    onClick={() => {
                      playSelectionSound();
                      setDateOpen((prev) => (prev === 'end' ? null : 'end'));
                    }}
                    className="flex-1 h-9 px-3 rounded-[10px] bg-[var(--hover)] hover:bg-[var(--chip)] text-[var(--ink)] t-small tabular-nums transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {formatDisplayDate(customEnd, locale) || customEnd}
                  </button>
                </div>
              )}
            </div>

            {/* Accounting basis — full-width row so switchers never overlap */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <label className="t-label font-medium leading-[1.3] text-[var(--muted)]">
                  {wtxt(language, 'Accounting basis', 'Base comptable', 'الأساس المحاسبي')}
                </label>
              </div>
              <LiveSegmentedControl
                size="md"
                variant="neutral"
                fullWidth
                className="min-w-0 [&>button]:min-w-0 [&>button]:px-2"
                aria-label={wtxt(language, 'Accounting basis', 'Base comptable', 'الأساس المحاسبي')}
                value={basis}
                onValueChange={(v) => {
                  playSelectionSound();
                  onBasisChange(v as WorkspaceAccountingBasis);
                }}
                options={[
                  { value: 'accrual', label: wtxt(language, 'Accrual', 'Engagement', 'استحقاق') },
                  { value: 'cash', label: wtxt(language, 'Cash', 'Trésorerie', 'نقدي') },
                ]}
              />
            </div>

            {/* Display currency — full-width row so switchers never overlap */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <label className="t-label font-medium leading-[1.3] text-[var(--muted)]">
                  {wtxt(language, 'Display currency', 'Devise d’affichage', 'عملة العرض')}
                </label>
              </div>
              <LiveSegmentedControl
                size="md"
                variant="neutral"
                fullWidth
                className="min-w-0 [&>button]:min-w-0 [&>button]:px-2"
                aria-label={wtxt(language, 'Display currency', 'Devise d’affichage', 'عملة العرض')}
                value={displayCurrency}
                onValueChange={(v) => {
                  playSelectionSound();
                  onDisplayCurrencyChange(v);
                }}
                options={CURRENCY_OPTIONS.map((cur) => ({ value: cur, label: cur }))}
              />
            </div>

            {/* Business & branch scope tree */}
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <label className="t-label font-medium leading-[1.3] text-[var(--muted)]">
                  {wtxt(language, 'Business & branch', 'Commerce et succursale', 'المنشأة والفرع')}
                </label>
                {(selectedBusinessFilter !== 'all' || selectedBranchFilter !== 'all') && (
                  <button
                    type="button"
                    data-no-liquid="true"
                    onClick={() => {
                      playSelectionSound();
                      onSelectScope('all', 'all');
                    }}
                    className="t-label font-normal leading-[1.3] text-[var(--muted)] hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {wtxt(language, 'All', 'Tous', 'الكل')}
                  </button>
                )}
              </div>

              {showScopeSearch && (
                <div className="relative">
                  <Search
                    size={14}
                    strokeWidth={1.8}
                    aria-hidden="true"
                    className="absolute start-3 top-[10px] text-[var(--muted)] pointer-events-none"
                  />
                  <input
                    type="text"
                    value={scopeQuery}
                    onChange={(e) => setScopeQuery(e.target.value)}
                    placeholder={wtxt(language, 'Find business or branch...', 'Trouver un commerce ou site...', 'ابحث عن منشأة أو فرع...')}
                    className="w-full h-9 ps-8 pe-3 rounded-[10px] bg-[var(--hover)] text-[var(--ink)] placeholder:text-[var(--muted)] t-small border-0 focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
                  />
                </div>
              )}

              <div className="max-h-[220px] overflow-y-auto space-y-1 pe-0.5">
                {!scopeQuery.trim() && (
                  <button
                    type="button"
                    data-no-liquid="true"
                    onClick={() => {
                      playSelectionSound();
                      onSelectScope('all', 'all');
                    }}
                    className={`w-full px-3 py-2 rounded-[10px] flex items-center justify-between gap-2 text-start transition-colors cursor-pointer ${
                      selectedBusinessFilter === 'all' && selectedBranchFilter === 'all'
                        ? 'bg-[var(--hover)] text-[var(--ink)] font-medium'
                        : 'text-[var(--ink)] hover:bg-[var(--hover)]'
                    }`}
                  >
                    <span className="t-small truncate">
                      {wtxt(language, 'All authorized sites', 'Tous les sites autorisés', 'جميع المواقع المصرح بها')}
                    </span>
                    <span className="inline-flex items-center gap-2 shrink-0">
                      {authorizedBranches.length > 1 && (
                        <span className="t-cap text-[var(--muted)] tabular-nums">{authorizedBranches.length}</span>
                      )}
                      {selectedBusinessFilter === 'all' && selectedBranchFilter === 'all' && (
                        <Check size={14} strokeWidth={2} aria-hidden="true" className="text-[var(--ink)]" />
                      )}
                    </span>
                  </button>
                )}

                {filteredTree.length === 0 ? (
                  <div className="px-3 py-5 text-center t-small text-[var(--muted)]">
                    {wtxt(language, 'No matching sites', 'Aucun site trouvé', 'لا توجد مواقع مطابقة')}
                  </div>
                ) : (
                  filteredTree.map(({ business: biz, branches: bizBranches }) => {
                    const bizSelected = selectedBusinessFilter === biz.id && selectedBranchFilter === 'all';
                    const isCurrentBiz = activeBusinessId === biz.id && !activeBranchId;
                    const bizTitle = biz.displayName || biz.name;
                    return (
                      <div key={biz.id} className="pt-1 space-y-0.5">
                        <div className="group flex items-center gap-1 rounded-[10px] hover:bg-[var(--hover)] transition-colors">
                          <button
                            type="button"
                            data-no-liquid="true"
                            onClick={() => {
                              playSelectionSound();
                              onSelectScope(biz.id, 'all');
                            }}
                            className={`flex-1 min-w-0 px-3 py-2 rounded-[10px] flex items-center justify-between gap-2 text-start cursor-pointer ${
                              bizSelected ? 'bg-[var(--hover)] font-medium text-[var(--ink)]' : 'text-[var(--ink)]'
                            }`}
                          >
                            <span className="min-w-0 flex items-center gap-2">
                              <span className="t-small font-medium truncate">{bizTitle}</span>
                              {isCurrentBiz && authorizedBusinesses.length > 1 && (
                                <span className="t-cap text-[var(--muted)] shrink-0">
                                  {wtxt(language, 'Current', 'Actuel', 'الحالي')}
                                </span>
                              )}
                            </span>
                            <span className="inline-flex items-center gap-2 shrink-0">
                              {bizBranches.length > 1 && (
                                <span className="t-cap text-[var(--muted)] tabular-nums">
                                  {bizBranches.length}
                                </span>
                              )}
                              {bizSelected && (
                                <Check size={14} strokeWidth={2} aria-hidden="true" className="text-[var(--ink)]" />
                              )}
                            </span>
                          </button>
                          <button
                            type="button"
                            data-no-liquid="true"
                            title={wtxt(language, 'Open business', 'Ouvrir l’activité', 'فتح المنشأة')}
                            aria-label={`${wtxt(language, 'Open', 'Ouvrir', 'فتح')} ${bizTitle}`}
                            onClick={() => {
                              closeAll();
                              onRequestSwitch(biz.id, undefined, 'home', bizTitle);
                            }}
                            className="group/nav w-7 h-7 me-1 rounded-full inline-flex items-center justify-center text-[var(--muted)] border border-transparent hover:text-[var(--ink)] hover:bg-[var(--card)] hover:border-[var(--line)] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all duration-200 cursor-pointer shrink-0"
                          >
                            <ArrowUpRight
                              size={14}
                              strokeWidth={2}
                              aria-hidden="true"
                              className="transition-transform duration-200 ease-out group-hover/nav:translate-x-[1.5px] group-hover/nav:-translate-y-[1.5px] rtl:scale-x-[-1] rtl:group-hover/nav:-translate-x-[1.5px]"
                            />
                          </button>
                        </div>

                        {bizBranches.length > 0 && (
                          <div className="ms-3.5 ps-2 space-y-0.5">
                            {bizBranches.map((br) => {
                              const brSelected = selectedBranchFilter === br.id;
                              const isCurrentBr = activeBranchId === br.id;
                              return (
                                <div
                                  key={br.id}
                                  className="group/br flex items-center gap-1 rounded-[10px] hover:bg-[var(--hover)] transition-colors"
                                >
                                  <button
                                    type="button"
                                    data-no-liquid="true"
                                    onClick={() => {
                                      playSelectionSound();
                                      onSelectScope(biz.id, br.id);
                                    }}
                                    className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-[10px] flex items-center justify-between gap-2 text-start cursor-pointer ${
                                      brSelected
                                        ? 'bg-[var(--hover)] text-[var(--ink)] font-medium'
                                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                                    }`}
                                  >
                                    <span className="min-w-0 flex items-center gap-2">
                                      <span className="t-small truncate">{br.name}</span>
                                      {isCurrentBr && bizBranches.length > 1 && (
                                        <span className="t-cap text-[var(--muted)] shrink-0">
                                          {wtxt(language, 'Current', 'Actuel', 'الحالي')}
                                        </span>
                                      )}
                                    </span>
                                    <span className="inline-flex items-center gap-2 shrink-0">
                                      {br.code && (
                                        <span className="t-cap text-[var(--muted)] tabular-nums">{br.code}</span>
                                      )}
                                      {brSelected && (
                                        <Check size={14} strokeWidth={2} aria-hidden="true" className="text-[var(--ink)]" />
                                      )}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    data-no-liquid="true"
                                    title={wtxt(language, 'Switch to branch', 'Basculer vers ce site', 'الانتقال إلى الفرع')}
                                    aria-label={`${wtxt(language, 'Switch to', 'Basculer vers', 'الانتقال إلى')} ${br.name}`}
                                    onClick={() => {
                                      closeAll();
                                      onRequestSwitch(biz.id, br.id, 'home', `${bizTitle} · ${br.name}`);
                                    }}
                                    className="group/nav w-7 h-7 me-1 rounded-full inline-flex items-center justify-center text-[var(--muted)] border border-transparent hover:text-[var(--ink)] hover:bg-[var(--card)] hover:border-[var(--line)] opacity-0 group-hover/br:opacity-100 focus:opacity-100 transition-all duration-200 cursor-pointer shrink-0"
                                  >
                                    <ArrowUpRight
                                      size={14}
                                      strokeWidth={2}
                                      aria-hidden="true"
                                      className="transition-transform duration-200 ease-out group-hover/nav:translate-x-[1.5px] group-hover/nav:-translate-y-[1.5px] rtl:scale-x-[-1] rtl:group-hover/nav:-translate-x-[1.5px]"
                                    />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {isOwnerOrExecutive && (
                <div className="pt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    data-no-liquid="true"
                    onClick={() => {
                      closeAll();
                      onOpenCreateBranch(selectedBusinessFilter !== 'all' ? selectedBusinessFilter : activeBusinessId);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg t-cap font-medium text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer"
                  >
                    <Plus size={13} strokeWidth={2} aria-hidden="true" />
                    {wtxt(language, 'New branch', 'Nouveau site', 'فرع جديد')}
                  </button>
                  {archivedCount > 0 && (
                    <button
                      type="button"
                      data-no-liquid="true"
                      onClick={() => {
                        closeAll();
                        onOpenRestoreArchived();
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg t-cap text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer tabular-nums"
                    >
                      <Archive size={13} strokeWidth={1.8} aria-hidden="true" />
                      {wtxt(language, 'Archived', 'Archives', 'الأرشيف')} ({archivedCount})
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </LivePopoverPanel>

      {/* CUSTOM RANGE CALENDAR POPOVERS */}
      <CalendarPopover
        anchor={startDateBtnRef.current}
        open={open && preset === 'custom' && dateOpen === 'start'}
        value={customStart}
        max={customEnd || undefined}
        locale={locale}
        isRtl={isRtl}
        placement={isRtl ? 'bottom-end' : 'bottom-start'}
        onSelect={(iso) => {
          onCustomStartChange(iso);
          setDateOpen('end');
        }}
        onRequestClose={() => setDateOpen(null)}
      />
      <CalendarPopover
        anchor={endDateBtnRef.current}
        open={open && preset === 'custom' && dateOpen === 'end'}
        value={customEnd}
        min={customStart || undefined}
        locale={locale}
        isRtl={isRtl}
        placement={isRtl ? 'bottom-end' : 'bottom-start'}
        onSelect={(iso) => {
          onCustomEndChange(iso);
          setDateOpen(null);
        }}
        onRequestClose={() => setDateOpen(null)}
      />
    </div>
  );
});

WorkspaceScopeBar.displayName = 'WorkspaceScopeBar';
