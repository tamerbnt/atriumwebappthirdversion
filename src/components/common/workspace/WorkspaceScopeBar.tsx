import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Archive,
  Check,
  ChevronDown,
  Plus,
  Search,
} from 'lucide-react';
import type {
  BiDateRangePreset,
  Branch,
  Business,
  SupportedLanguage,
  WorkspaceAccountingBasis,
} from '../../../types/index';
import { t } from '../../../utils/i18n';
import { LivePopoverPanel } from '../../ui/live/LivePopoverPanel';
import { LiveSegmentedControl } from '../../ui/live/LiveSegmentedControl';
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
  const popPlacement = isRtl ? 'bottom-end' : 'bottom-start';

  const [openMenu, setOpenMenu] = useState<'scope' | 'period' | 'options' | null>(null);
  const [scopeQuery, setScopeQuery] = useState('');
  const [dateOpen, setDateOpen] = useState<'start' | 'end' | null>(null);

  const scopeBtnRef = useRef<HTMLButtonElement | null>(null);
  const periodBtnRef = useRef<HTMLButtonElement | null>(null);
  const optionsBtnRef = useRef<HTMLButtonElement | null>(null);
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

  const scopeSummaryLabel = useMemo(() => {
    const totalSites = authorizedBranches.length;
    if (selectedBranchFilter !== 'all') {
      const br = authorizedBranches.find((b) => b.id === selectedBranchFilter);
      if (br) return br.name;
    }
    if (selectedBusinessFilter !== 'all') {
      const biz = authorizedBusinesses.find((b) => b.id === selectedBusinessFilter);
      if (biz) {
        const count = (branchesByBusiness.get(biz.id) || []).length;
        const bizLabel = biz.displayName || biz.name;
        return count > 0
          ? `${bizLabel} · ${count} ${count === 1 ? wtxt(language, 'site', 'site', 'موقع') : wtxt(language, 'sites', 'sites', 'مواقع')}`
          : bizLabel;
      }
    }
    if (authorizedBusinesses.length === 1) {
      const solo = authorizedBusinesses[0];
      const soloLabel = solo.displayName || solo.name;
      return totalSites > 0
        ? `${soloLabel} · ${totalSites} ${totalSites === 1 ? wtxt(language, 'site', 'site', 'موقع') : wtxt(language, 'sites', 'sites', 'مواقع')}`
        : soloLabel;
    }
    return `${wtxt(language, 'All businesses', 'Tous les commerces', 'كل المنشآت')} · ${totalSites} ${
      totalSites === 1 ? wtxt(language, 'site', 'site', 'موقع') : wtxt(language, 'sites', 'sites', 'مواقع')
    }`;
  }, [
    authorizedBusinesses,
    authorizedBranches,
    branchesByBusiness,
    selectedBusinessFilter,
    selectedBranchFilter,
    language,
  ]);

  const periodSummaryLabel = useMemo(() => {
    const presetMeta = PERIOD_PRESETS.find((p) => p.id === preset);
    if (preset === 'custom') {
      return wtxt(language, 'Custom range', 'Période personnalisée', 'فترة مخصصة');
    }
    return presetMeta ? t(presetMeta.key, language) : t('phase2_bi_period_30d', language);
  }, [preset, language]);

  const basisLabel =
    basis === 'accrual'
      ? wtxt(language, 'Accrual', 'Engagement', 'استحقاق')
      : wtxt(language, 'Cash', 'Trésorerie', 'نقدي');

  const closeAll = () => {
    setOpenMenu(null);
    setScopeQuery('');
  };

  const triggerClass = (isOpen: boolean) =>
    `inline-flex items-center gap-1.5 h-8 px-2.5 -mx-1 rounded-lg t-small font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
      isOpen
        ? 'bg-[var(--hover)] text-[var(--ink)]'
        : 'text-[var(--text-2)] hover:text-[var(--ink)] hover:bg-[var(--hover)]'
    }`;

  return (
    <nav
      data-guide-target="workspace-filters"
      aria-label={wtxt(language, 'Workspace scope filters', 'Filtres de portée', 'فلاتر نطاق العمل')}
      className="flex flex-wrap items-center gap-x-1.5 gap-y-2 py-1 text-[var(--text-2)]"
    >
      {/* Scope Trigger */}
      <button
        ref={scopeBtnRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={openMenu === 'scope'}
        onClick={() => {
          playSelectionSound();
          setDateOpen(null);
          setOpenMenu((prev) => (prev === 'scope' ? null : 'scope'));
        }}
        className={triggerClass(openMenu === 'scope')}
      >
        <span className="text-[var(--ink)] tabular-nums truncate max-w-[260px]">{scopeSummaryLabel}</span>
        <ChevronDown
          size={14}
          strokeWidth={1.8}
          aria-hidden="true"
          className={`text-[var(--text-3)] transition-transform duration-200 ${openMenu === 'scope' ? 'rotate-180' : ''}`}
        />
      </button>

      <span aria-hidden="true" className="text-[var(--text-3)] select-none px-0.5 text-[13px]">
        /
      </span>

      {/* Period Trigger */}
      <button
        ref={periodBtnRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={openMenu === 'period'}
        onClick={() => {
          playSelectionSound();
          setDateOpen(null);
          setOpenMenu((prev) => (prev === 'period' ? null : 'period'));
        }}
        className={triggerClass(openMenu === 'period')}
      >
        <span className="text-[var(--ink)]">{periodSummaryLabel}</span>
        <ChevronDown
          size={14}
          strokeWidth={1.8}
          aria-hidden="true"
          className={`text-[var(--text-3)] transition-transform duration-200 ${openMenu === 'period' ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Inline Custom CalendarPopover Range Triggers */}
      {preset === 'custom' && (
        <div className="inline-flex items-center gap-1 ms-0.5">
          <button
            ref={startDateBtnRef}
            type="button"
            aria-label={wtxt(language, 'Custom period start', 'Date de début', 'تاريخ البداية')}
            aria-expanded={dateOpen === 'start'}
            onClick={() => {
              playSelectionSound();
              setOpenMenu(null);
              setDateOpen((prev) => (prev === 'start' ? null : 'start'));
            }}
            className="h-7 px-2 rounded-lg bg-[var(--hover)] hover:bg-[var(--chip)] text-[var(--ink)] t-cap tabular-nums transition-colors cursor-pointer whitespace-nowrap"
          >
            {formatDisplayDate(customStart, locale) || customStart}
          </button>
          <span aria-hidden="true" className="text-[var(--text-3)] text-[12px]">
            →
          </span>
          <button
            ref={endDateBtnRef}
            type="button"
            aria-label={wtxt(language, 'Custom period end', 'Date de fin', 'تاريخ النهاية')}
            aria-expanded={dateOpen === 'end'}
            onClick={() => {
              playSelectionSound();
              setOpenMenu(null);
              setDateOpen((prev) => (prev === 'end' ? null : 'end'));
            }}
            className="h-7 px-2 rounded-lg bg-[var(--hover)] hover:bg-[var(--chip)] text-[var(--ink)] t-cap tabular-nums transition-colors cursor-pointer whitespace-nowrap"
          >
            {formatDisplayDate(customEnd, locale) || customEnd}
          </button>
        </div>
      )}

      <span aria-hidden="true" className="text-[var(--text-3)] select-none px-0.5 text-[13px]">
        /
      </span>

      {/* Options Trigger (live Accrual/Cash · Currency summary) */}
      <button
        ref={optionsBtnRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={openMenu === 'options'}
        onClick={() => {
          playSelectionSound();
          setDateOpen(null);
          setOpenMenu((prev) => (prev === 'options' ? null : 'options'));
        }}
        className={triggerClass(openMenu === 'options')}
      >
        <span className="text-[var(--ink)] tabular-nums">
          {basisLabel} · {displayCurrency}
        </span>
        <ChevronDown
          size={14}
          strokeWidth={1.8}
          aria-hidden="true"
          className={`text-[var(--text-3)] transition-transform duration-200 ${openMenu === 'options' ? 'rotate-180' : ''}`}
        />
      </button>

      {/* SCOPE POPOVER: Nested Business → Branch Navigator */}
      <LivePopoverPanel
        anchor={scopeBtnRef.current}
        open={openMenu === 'scope'}
        role="menu"
        focus={null}
        placement={popPlacement}
        width={340}
        onRequestClose={closeAll}
        className="atr-ws-pop p-2"
        aria-label={wtxt(language, 'Select business or branch scope', 'Choisir un commerce ou un site', 'اختر المنشأة أو الفرع')}
      >
        {showScopeSearch && (
          <div className="relative px-1 pb-2">
            <Search
              size={14}
              strokeWidth={1.8}
              aria-hidden="true"
              className="absolute start-3.5 top-[9px] text-[var(--text-3)] pointer-events-none"
            />
            <input
              type="text"
              value={scopeQuery}
              onChange={(e) => setScopeQuery(e.target.value)}
              placeholder={wtxt(language, 'Find business or branch...', 'Trouver un commerce ou site...', 'ابحث عن منشأة أو فرع...')}
              className="w-full h-8 ps-8 pe-3 rounded-lg bg-[var(--hover)] text-[var(--ink)] placeholder:text-[var(--text-3)] t-small border-0 focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]"
            />
          </div>
        )}

        <div className="max-h-[320px] overflow-y-auto space-y-0.5 pe-0.5">
          {!scopeQuery.trim() && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                playSelectionSound();
                onSelectScope('all', 'all');
                closeAll();
              }}
              className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-start transition-colors cursor-pointer ${
                selectedBusinessFilter === 'all' && selectedBranchFilter === 'all'
                  ? 'bg-[var(--hover)] text-[var(--ink)] font-medium'
                  : 'text-[var(--ink)] hover:bg-[var(--hover)]'
              }`}
            >
              <span className="t-small truncate">
                {wtxt(language, 'All authorized sites', 'Tous les sites autorisés', 'جميع المواقع المصرح بها')}
              </span>
              <span className="inline-flex items-center gap-2 shrink-0">
                <span className="t-cap text-[var(--text-3)] tabular-nums">{authorizedBranches.length}</span>
                {selectedBusinessFilter === 'all' && selectedBranchFilter === 'all' && (
                  <Check size={14} strokeWidth={2} aria-hidden="true" className="text-[var(--ink)]" />
                )}
              </span>
            </button>
          )}

          {filteredTree.length === 0 ? (
            <div className="px-3 py-6 text-center t-small text-[var(--text-3)]">
              {wtxt(language, 'No matching sites', 'Aucun site trouvé', 'لا توجد مواقع مطابقة')}
            </div>
          ) : (
            filteredTree.map(({ business: biz, branches: bizBranches }) => {
              const bizSelected = selectedBusinessFilter === biz.id && selectedBranchFilter === 'all';
              const isCurrentBiz = activeBusinessId === biz.id && !activeBranchId;
              const bizTitle = biz.displayName || biz.name;
              return (
                <div key={biz.id} className="pt-1.5">
                  <div className="group flex items-center gap-1 rounded-xl hover:bg-[var(--hover)] transition-colors">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        playSelectionSound();
                        onSelectScope(biz.id, 'all');
                        closeAll();
                      }}
                      className={`flex-1 min-w-0 px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-start cursor-pointer ${
                        bizSelected ? 'bg-[var(--hover)] font-medium text-[var(--ink)]' : 'text-[var(--ink)]'
                      }`}
                    >
                      <span className="min-w-0 flex items-center gap-2">
                        <span className="t-small font-medium truncate">{bizTitle}</span>
                        {isCurrentBiz && (
                          <span className="t-cap text-[var(--text-3)] shrink-0">
                            {wtxt(language, 'Current', 'Actuel', 'الحالي')}
                          </span>
                        )}
                      </span>
                      <span className="inline-flex items-center gap-2 shrink-0">
                        <span className="t-cap text-[var(--text-3)] tabular-nums">
                          {bizBranches.length}
                        </span>
                        {bizSelected && (
                          <Check size={14} strokeWidth={2} aria-hidden="true" className="text-[var(--ink)]" />
                        )}
                      </span>
                    </button>
                    <button
                      type="button"
                      title={wtxt(language, 'Open business', 'Ouvrir l’activité', 'فتح المنشأة')}
                      aria-label={`${wtxt(language, 'Open', 'Ouvrir', 'فتح')} ${bizTitle}`}
                      onClick={() => {
                        closeAll();
                        onRequestSwitch(biz.id, undefined, 'home', bizTitle);
                      }}
                      className="w-7 h-7 me-1 rounded-lg inline-flex items-center justify-center text-[var(--text-3)] hover:text-[var(--ink)] hover:bg-[var(--chip)] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer shrink-0"
                    >
                      <ArrowUpRight size={14} strokeWidth={1.9} aria-hidden="true" />
                    </button>
                  </div>

                  {bizBranches.length > 0 && (
                    <div className="ms-3.5 ps-2 space-y-0.5 mt-0.5">
                      {bizBranches.map((br) => {
                        const brSelected = selectedBranchFilter === br.id;
                        const isCurrentBr = activeBranchId === br.id;
                        return (
                          <div
                            key={br.id}
                            className="group/br flex items-center gap-1 rounded-xl hover:bg-[var(--hover)] transition-colors"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                playSelectionSound();
                                onSelectScope(biz.id, br.id);
                                closeAll();
                              }}
                              className={`flex-1 min-w-0 px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-start cursor-pointer ${
                                brSelected
                                  ? 'bg-[var(--hover)] text-[var(--ink)] font-medium'
                                  : 'text-[var(--text-2)] hover:text-[var(--ink)]'
                              }`}
                            >
                              <span className="min-w-0 flex items-center gap-2">
                                <span className="t-small truncate">{br.name}</span>
                                {isCurrentBr && (
                                  <span className="t-cap text-[var(--text-3)] shrink-0">
                                    {wtxt(language, 'Current', 'Actuel', 'الحالي')}
                                  </span>
                                )}
                              </span>
                              <span className="inline-flex items-center gap-2 shrink-0">
                                {br.code && (
                                  <span className="t-cap text-[var(--text-3)] tabular-nums">{br.code}</span>
                                )}
                                {brSelected && (
                                  <Check size={14} strokeWidth={2} aria-hidden="true" className="text-[var(--ink)]" />
                                )}
                              </span>
                            </button>
                            <button
                              type="button"
                              title={wtxt(language, 'Switch to branch', 'Basculer vers ce site', 'الانتقال إلى الفرع')}
                              aria-label={`${wtxt(language, 'Switch to', 'Basculer vers', 'الانتقال إلى')} ${br.name}`}
                              onClick={() => {
                                closeAll();
                                onRequestSwitch(biz.id, br.id, 'home', `${bizTitle} · ${br.name}`);
                              }}
                              className="w-7 h-7 me-1 rounded-lg inline-flex items-center justify-center text-[var(--text-3)] hover:text-[var(--ink)] hover:bg-[var(--chip)] opacity-0 group-hover/br:opacity-100 focus:opacity-100 transition-all cursor-pointer shrink-0"
                            >
                              <ArrowUpRight size={14} strokeWidth={1.9} aria-hidden="true" />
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
          <div className="pt-2 mt-1.5 flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => {
                closeAll();
                onOpenCreateBranch(selectedBusinessFilter !== 'all' ? selectedBusinessFilter : activeBusinessId);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg t-cap font-medium text-[var(--text-2)] hover:text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer"
            >
              <Plus size={13} strokeWidth={2} aria-hidden="true" />
              {wtxt(language, 'New branch', 'Nouveau site', 'فرع جديد')}
            </button>
            {archivedCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  closeAll();
                  onOpenRestoreArchived();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg t-cap text-[var(--text-3)] hover:text-[var(--ink)] hover:bg-[var(--hover)] transition-colors cursor-pointer tabular-nums"
              >
                <Archive size={13} strokeWidth={1.8} aria-hidden="true" />
                {wtxt(language, 'Archived', 'Archives', 'الأرشيف')} ({archivedCount})
              </button>
            )}
          </div>
        )}
      </LivePopoverPanel>

      {/* PERIOD POPOVER */}
      <LivePopoverPanel
        anchor={periodBtnRef.current}
        open={openMenu === 'period'}
        role="menu"
        focus={null}
        placement={popPlacement}
        width={224}
        onRequestClose={() => setOpenMenu(null)}
        className="atr-ws-pop p-1.5"
        aria-label={wtxt(language, 'Reporting period', 'Période', 'الفترة')}
      >
        <div className="space-y-0.5">
          {PERIOD_PRESETS.map((p) => {
            const isActive = preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  playSelectionSound();
                  onPresetChange(p.id);
                  setOpenMenu(null);
                  if (p.id === 'custom') {
                    setTimeout(() => setDateOpen('start'), 60);
                  }
                }}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2 t-small text-start transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[var(--hover)] text-[var(--ink)] font-medium'
                    : 'text-[var(--text-2)] hover:text-[var(--ink)] hover:bg-[var(--hover)]'
                }`}
              >
                <span>{t(p.key, language)}</span>
                {isActive && <Check size={14} strokeWidth={2} aria-hidden="true" className="text-[var(--ink)]" />}
              </button>
            );
          })}
        </div>
      </LivePopoverPanel>

      {/* OPTIONS POPOVER (Accounting basis + Display currency) */}
      <LivePopoverPanel
        anchor={optionsBtnRef.current}
        open={openMenu === 'options'}
        role="dialog"
        focus={null}
        placement={popPlacement}
        width={272}
        onRequestClose={() => setOpenMenu(null)}
        className="atr-ws-pop p-4 space-y-4"
        aria-label={wtxt(language, 'Display options', 'Options d’affichage', 'خيارات العرض')}
      >
        <div className="space-y-2">
          <div className="t-cap font-medium text-[var(--text-3)]">
            {wtxt(language, 'Accounting basis', 'Base comptable', 'الأساس المحاسبي')}
          </div>
          <LiveSegmentedControl
            size="sm"
            variant="neutral"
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

        <div className="space-y-2">
          <div className="t-cap font-medium text-[var(--text-3)]">
            {wtxt(language, 'Display currency', 'Devise d’affichage', 'عملة العرض')}
          </div>
          <LiveSegmentedControl
            size="sm"
            variant="neutral"
            aria-label={wtxt(language, 'Display currency', 'Devise d’affichage', 'عملة العرض')}
            value={displayCurrency}
            onValueChange={(v) => {
              playSelectionSound();
              onDisplayCurrencyChange(v);
            }}
            options={CURRENCY_OPTIONS.map((cur) => ({ value: cur, label: cur }))}
          />
        </div>
      </LivePopoverPanel>

      {/* CUSTOM RANGE CALENDAR POPOVERS */}
      <CalendarPopover
        anchor={startDateBtnRef.current}
        open={preset === 'custom' && dateOpen === 'start'}
        value={customStart}
        max={customEnd || undefined}
        locale={locale}
        isRtl={isRtl}
        placement={popPlacement}
        onSelect={(iso) => {
          onCustomStartChange(iso);
          setDateOpen('end');
        }}
        onRequestClose={() => setDateOpen(null)}
      />
      <CalendarPopover
        anchor={endDateBtnRef.current}
        open={preset === 'custom' && dateOpen === 'end'}
        value={customEnd}
        min={customStart || undefined}
        locale={locale}
        isRtl={isRtl}
        placement={popPlacement}
        onSelect={(iso) => {
          onCustomEndChange(iso);
          setDateOpen(null);
        }}
        onRequestClose={() => setDateOpen(null)}
      />
    </nav>
  );
});

WorkspaceScopeBar.displayName = 'WorkspaceScopeBar';
