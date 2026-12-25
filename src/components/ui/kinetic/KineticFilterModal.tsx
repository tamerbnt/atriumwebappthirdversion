import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button as BrandedAtriumButton } from '@/atrium/core';
import { LiveSegmentedControl, SegmentedOption } from '../live/LiveSegmentedControl';
import { LiveSelect } from '../live/LiveSelect';
import { LivePopoverPanel } from '../live/LivePopoverPanel';

export interface KineticFilterTileOption {
  value: string;
  label: string;
  sublabel?: string;
  count?: number | string;
  tooltip?: string;
  group?: string;
}

export interface KineticFilterSection {
  id: string;
  label: string;
  value: string;
  onChange: (val: string) => void;
  resetValue?: string;
  resetLabel?: string;
  kind: 'segmented' | 'tiles' | 'select';
  columns?: 2 | 3;
  options: KineticFilterTileOption[];
}

export interface KineticSavedFilterItem {
  id: string;
  name: string;
  count?: number | string;
  tooltip?: string;
  isActive?: boolean;
}

export interface KineticSavedFiltersConfig {
  items: KineticSavedFilterItem[];
  maxItems: number;
  maxNameLength?: number;
  canSave: boolean;
  isCurrentAlreadySaved?: boolean;
  isLimitReached?: boolean;
  suggestedName?: string;
  onSave: (name: string) => { ok: boolean; error?: string };
  onApply: (id: string) => void;
  onDelete: (id: string) => void;
}

export interface KineticFilterModalProps {
  isOpen: boolean;
  onClose: () => void;
  triggerRef?: React.RefObject<HTMLElement | null>;
  placement?: 'bottom-start' | 'bottom-end';
  language?: string;
  displayCount: number;
  entityPluralLabel: string;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  sections: KineticFilterSection[];
  savedFilters?: KineticSavedFiltersConfig;
}

export const KineticFilterModal: React.FC<KineticFilterModalProps> = React.memo(({
  isOpen,
  onClose,
  triggerRef,
  placement,
  language = 'fr',
  displayCount,
  entityPluralLabel,
  hasActiveFilters,
  onResetFilters,
  sections,
  savedFilters,
}) => {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useLayoutEffect(() => {
    if (!isOpen) {
      setIsSaving(false);
      setDraftName('');
      setSaveError(null);
      return;
    }
    const resolved =
      (triggerRef?.current && triggerRef.current.isConnected ? triggerRef.current : null) ||
      (typeof document !== 'undefined'
        ? document.querySelector<HTMLElement>('[data-filter-trigger="true"][aria-expanded="true"]')
        : null);
    setAnchorEl(resolved);
  }, [isOpen, triggerRef]);

  const resolvedAnchor =
    (triggerRef?.current && triggerRef.current.isConnected ? triggerRef.current : null) ||
    (anchorEl && anchorEl.isConnected ? anchorEl : null);

  useEffect(() => {
    if (isSaving && isOpen) {
      const raf = requestAnimationFrame(() => {
        nameInputRef.current?.focus();
        nameInputRef.current?.select();
      });
      return () => cancelAnimationFrame(raf);
    }
    return undefined;
  }, [isSaving, isOpen]);

  const dialogTitle =
    language === 'ar'
      ? 'مرشحات متقدمة'
      : language === 'fr'
      ? 'Filtres avancés'
      : 'Advanced Filters';

  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const resolvedPlacement = placement ?? (isAr ? 'bottom-start' : 'bottom-end');
  const resetLabel = isAr ? 'إعادة' : isFr ? 'Effacer' : 'Reset';
  const saveLabel = isAr ? 'حفظ' : isFr ? 'Enregistrer' : 'Save';
  const savedLabel = isAr ? 'محفوظ' : isFr ? 'Enregistré' : 'Saved';
  const cancelLabel = isAr ? 'إلغاء' : isFr ? 'Annuler' : 'Cancel';
  const savedHeading = isAr ? 'الفلاتر المحفوظة' : isFr ? 'Vues enregistrées' : 'Saved views';
  const namePlaceholder = isAr ? 'اسم الفلتر...' : isFr ? 'Nom de la vue...' : 'View name...';
  const deleteAria = isAr ? 'حذف الفلتر المحفوظ' : isFr ? 'Supprimer la vue' : 'Delete saved view';
  const maxNameLen = savedFilters?.maxNameLength ?? 24;

  const startSave = () => {
    if (!savedFilters || !savedFilters.canSave) return;
    setSaveError(null);
    setDraftName((savedFilters.suggestedName || '').slice(0, maxNameLen));
    setIsSaving(true);
  };

  const cancelSave = () => {
    setIsSaving(false);
    setDraftName('');
    setSaveError(null);
  };

  const submitSave = () => {
    if (!savedFilters) return;
    const res = savedFilters.onSave(draftName);
    if (!res.ok) {
      setSaveError(
        res.error ||
          (isAr ? 'تعذر حفظ الفلتر' : isFr ? 'Impossible d’enregistrer' : 'Could not save view')
      );
      nameInputRef.current?.focus();
      return;
    }
    setIsSaving(false);
    setDraftName('');
    setSaveError(null);
  };

  const saveDisabledTooltip = savedFilters
    ? savedFilters.isCurrentAlreadySaved
      ? isAr
        ? 'هذا الفلتر محفوظ بالفعل'
        : isFr
        ? 'Ce filtre est déjà enregistré'
        : 'Already saved'
      : savedFilters.isLimitReached
      ? isAr
        ? `الحد الأقصى ${savedFilters.maxItems} فلاتر محفوظة`
        : isFr
        ? `Limite atteinte (${savedFilters.maxItems} max)`
        : `Limit reached (${savedFilters.maxItems} max)`
      : !savedFilters.canSave
      ? isAr
        ? 'اختر فلترًا أولًا لحفظه'
        : isFr
        ? 'Appliquez un filtre avant d’enregistrer'
        : 'Select a filter to save'
      : undefined
    : undefined;

  return (
    <LivePopoverPanel
      anchor={resolvedAnchor}
      open={isOpen}
      role="dialog"
      aria-label={dialogTitle}
      placement={resolvedPlacement}
      width={348}
      focus={null}
      onRequestClose={onClose}
      className="!p-0 max-w-[calc(100vw-24px)]"
      style={{
        overflow: 'visible',
        maxHeight: 'none',
        borderRadius: '20px',
      }}
    >
      <div
        data-sq="panel"
        data-sq-border="solid"
        className="relative w-full max-h-[min(620px,calc(100dvh-24px))] bg-[var(--atr-pop)] [--sq-stroke:var(--sq-stroke-pop)] rounded-[20px] p-5 flex flex-col gap-5 text-[var(--ink)] overflow-hidden select-none"
        style={{
          boxShadow:
            '0 18px 42px -12px rgba(23, 19, 15, 0.16), 0 4px 12px -4px rgba(23, 19, 15, 0.08)',
        }}
      >
        {/* Borderless Header — visual separation via typography and whitespace */}
        <div className="flex items-baseline justify-between gap-3 px-0.5 pt-0.5 shrink-0">
          <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[16px] font-semibold tracking-[-0.02em] leading-[1.25] normal-case text-[var(--ink)] truncate">
            {dialogTitle}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              data-no-liquid="true"
              onClick={onResetFilters}
              className="text-[13px] font-medium leading-[1.3] text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--ink)] rounded-[6px] px-1 shrink-0"
            >
              {resetLabel}
            </button>
          )}
        </div>

        <div className="min-h-0 flex-1 flex flex-col gap-4 overflow-y-auto overscroll-contain pe-0.5">
          {/* Saved Views list (shown only when at least one preset exists) */}
          {savedFilters && savedFilters.items.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2 px-0.5">
                <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13px] font-medium leading-[1.3] text-[var(--muted)]">
                  {savedHeading}
                </span>
                <span className="text-[13px] font-normal leading-[1.3] text-[var(--muted)] tabular-nums">
                  {savedFilters.items.length}/{savedFilters.maxItems}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {savedFilters.items.map((item) => (
                  <div
                    key={item.id}
                    className={`inline-flex items-center gap-1 rounded-[10px] pl-2.5 pr-1 rtl:pl-1 rtl:pr-2.5 h-[32px] max-w-full transition-colors ${
                      item.isActive
                        ? 'bg-[var(--ink)] text-[var(--card)]'
                        : 'bg-[var(--hover)] text-[var(--ink)] hover:opacity-85'
                    }`}
                  >
                    <button
                      type="button"
                      data-no-liquid="true"
                      title={item.tooltip || item.name}
                      onClick={() => savedFilters.onApply(item.id)}
                      className="inline-flex items-center gap-1.5 min-w-0 cursor-pointer [font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13px] font-medium leading-[1.2]"
                    >
                      <span className="truncate max-w-[140px]">{item.name}</span>
                      {item.count !== undefined && (
                        <span
                          className={`tabular-nums shrink-0 ${
                            item.isActive ? 'opacity-75' : 'text-[var(--muted)]'
                          }`}
                        >
                          {item.count}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      data-no-liquid="true"
                      aria-label={`${deleteAria}: ${item.name}`}
                      title={`${deleteAria}: ${item.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        savedFilters.onDelete(item.id);
                      }}
                      className={`w-[22px] h-[22px] rounded-[7px] inline-flex items-center justify-center shrink-0 cursor-pointer transition-opacity opacity-65 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-[var(--ink)] ${
                        item.isActive ? 'text-[var(--card)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      <X size={13} strokeWidth={2} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {sections.map((section) => {
            const resetVal = section.resetValue ?? 'All';
            const resetText =
              section.resetLabel ||
              (isAr ? 'الكل' : isFr ? 'Tous' : 'All');
            const useSegmented = section.kind !== 'select' && section.options.length <= 4;
            return (
              <div key={section.id} className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2 px-0.5">
                  <label className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13px] font-medium leading-[1.3] text-[var(--muted)]">
                    {section.label}
                  </label>
                  {section.value !== resetVal && (
                    <button
                      type="button"
                      data-no-liquid="true"
                      onClick={() => section.onChange(resetVal)}
                      className="text-[13px] font-normal leading-[1.3] text-[var(--muted)] hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {resetText}
                    </button>
                  )}
                </div>

                {useSegmented ? (
                  <LiveSegmentedControl
                    size="md"
                    variant="neutral"
                    fullWidth
                    className="min-w-0 [&>button]:min-w-0 [&>button]:px-2"
                    options={section.options as SegmentedOption[]}
                    value={section.value}
                    onValueChange={(val) => section.onChange(val)}
                    aria-label={section.label}
                  />
                ) : (
                  <LiveSelect
                    size="md"
                    tone="soft"
                    className="w-full justify-between"
                    aria-label={section.label}
                    value={section.value}
                    onValueChange={(val) => section.onChange(val)}
                    options={section.options.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                      tooltip: opt.tooltip,
                      group: opt.group,
                      description:
                        opt.count !== undefined
                          ? `${opt.sublabel ? `${opt.sublabel} · ` : ''}${opt.count}`
                          : opt.sublabel,
                    }))}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Borderless Footer — Save preset inline or apply */}
        <div className="pt-1 flex flex-col gap-2 shrink-0">
          {savedFilters && isSaving ? (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                submitSave();
              }}
            >
              <input
                ref={nameInputRef}
                type="text"
                value={draftName}
                maxLength={maxNameLen}
                placeholder={namePlaceholder}
                aria-label={namePlaceholder}
                aria-invalid={Boolean(saveError)}
                data-testid="filter-save-name-input"
                data-atr-esc-local="true"
                onChange={(e) => {
                  setDraftName(e.target.value);
                  if (saveError) setSaveError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    cancelSave();
                  }
                }}
                className="w-full h-[38px] px-3 rounded-[12px] bg-[var(--hover)] text-[var(--ink)] placeholder:text-[var(--muted)] [font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13.5px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/30"
              />
              {saveError && (
                <p
                  role="alert"
                  className="text-[13px] font-medium leading-[1.3] text-[var(--danger-fg)] px-0.5"
                >
                  {saveError}
                </p>
              )}
              <div className="flex items-center gap-2">
                <BrandedAtriumButton
                  type="button"
                  tone="soft"
                  size={38}
                  onClick={cancelSave}
                  className="px-3.5 rounded-[12px] [--r:12px] [font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13.5px] font-medium"
                >
                  <span>{cancelLabel}</span>
                </BrandedAtriumButton>
                <BrandedAtriumButton
                  type="submit"
                  tone="accent"
                  size={38}
                  data-testid="filter-save-confirm-btn"
                  className="flex-1 justify-center rounded-[12px] [--r:12px] [--pri:var(--ink)] [--pri-h:color-mix(in_srgb,var(--ink)_86%,var(--atr-pop))] [--on-pri:var(--atr-pop)] [font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[14px] font-semibold tracking-[-0.005em]"
                >
                  <span>{saveLabel}</span>
                </BrandedAtriumButton>
              </div>
            </form>
          ) : (
            <div className="flex items-center gap-2">
              {savedFilters && (
                <BrandedAtriumButton
                  type="button"
                  tone="soft"
                  size={38}
                  disabled={!savedFilters.canSave}
                  onClick={startSave}
                  title={saveDisabledTooltip}
                  data-testid="filter-save-trigger-btn"
                  className="px-3.5 shrink-0 rounded-[12px] [--r:12px] [font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13.5px] font-medium"
                >
                  <span>{savedFilters.isCurrentAlreadySaved ? savedLabel : saveLabel}</span>
                </BrandedAtriumButton>
              )}
              <BrandedAtriumButton
                tone="accent"
                size={38}
                onClick={onClose}
                className="flex-1 justify-center rounded-[12px] [--r:12px] [--pri:var(--ink)] [--pri-h:color-mix(in_srgb,var(--ink)_86%,var(--atr-pop))] [--on-pri:var(--atr-pop)] [font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[14px] font-semibold tracking-[-0.005em] tabular-nums"
              >
                <span>
                  {isAr
                    ? `عرض ${displayCount} من ${entityPluralLabel}`
                    : isFr
                    ? `Afficher ${displayCount} ${entityPluralLabel}`
                    : `Show ${displayCount} ${entityPluralLabel}`}
                </span>
              </BrandedAtriumButton>
            </div>
          )}
        </div>
      </div>
    </LivePopoverPanel>
  );
});

KineticFilterModal.displayName = 'KineticFilterModal';
