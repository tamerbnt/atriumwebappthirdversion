import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';
import { AtriumButton } from '../AtriumButton';
import { ActionTooltip } from '../shortcuts';
import { LivePopoverPanel } from '../live/LivePopoverPanel';
import type { ScreenKpiBannerProps } from './ScreenKpiBanner';

export type ScreenKpiTone = 'ok' | 'warn' | 'info' | 'danger' | 'brand' | 'neutral';

export interface ScreenKpiRowItem {
  id: string;
  label: string;
  value: React.ReactNode;
  tone?: ScreenKpiTone;
  isActive?: boolean;
  onClick?: () => void;
  title?: string;
  filteredLabel?: string;
  caption?: string;
}

export interface ScreenKpiFooterItem {
  label: string;
  value: React.ReactNode;
  caption?: string;
  tone?: ScreenKpiTone;
}

export interface ScreenKpisDropdownProps {
  language?: string;
  buttonLabel?: string;
  headerTitle: string;
  primaryRows: ScreenKpiRowItem[];
  splitRows?: ScreenKpiRowItem[];
  footerRow?: ScreenKpiFooterItem;
  warningBadgeCount?: number;
  hasActiveFilter?: boolean;
  onReset?: () => void;
  testId?: string;
}

const TONE_COLOR_CLASS: Record<ScreenKpiTone, string> = {
  ok: 'text-[var(--ok-fg)]',
  warn: 'text-[var(--warn-fg)]',
  info: 'text-[var(--info-fg)]',
  danger: 'text-[var(--danger-fg)]',
  brand: 'text-[var(--brand-text)] dark:text-[var(--brand-on-dark)]',
  neutral: 'text-[var(--muted)]',
};

/**
 * Portal contexts hosted by ScreenHeaderBar so nested multi-tab panels
 * (e.g. MembershipStaffView, CatalogueStockTab, FournisseursTab, PosStockMovementsPanel,
 * RealEstateSalesPipelinePanel) can mount their active tab's KPI dropdown and primary
 * action button directly into ScreenHeaderBar instead of inside the rows toolbar.
 */
export const ScreenHeaderKpisSlotContext = createContext<HTMLDivElement | null>(null);
export const ScreenHeaderKpisSlotSetterContext = createContext<
  React.Dispatch<React.SetStateAction<HTMLDivElement | null>> | null
>(null);

export const ScreenHeaderPrimaryActionSlotContext = createContext<HTMLDivElement | null>(null);
export const ScreenHeaderPrimaryActionSlotSetterContext = createContext<
  React.Dispatch<React.SetStateAction<HTMLDivElement | null>> | null
>(null);

export const ScreenHeaderKpisScope: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [primarySlot, setPrimarySlot] = useState<HTMLDivElement | null>(null);
  return (
    <ScreenHeaderKpisSlotContext.Provider value={slot}>
      <ScreenHeaderKpisSlotSetterContext.Provider value={setSlot}>
        <ScreenHeaderPrimaryActionSlotContext.Provider value={primarySlot}>
          <ScreenHeaderPrimaryActionSlotSetterContext.Provider value={setPrimarySlot}>
            {children}
          </ScreenHeaderPrimaryActionSlotSetterContext.Provider>
        </ScreenHeaderPrimaryActionSlotContext.Provider>
      </ScreenHeaderKpisSlotSetterContext.Provider>
    </ScreenHeaderKpisSlotContext.Provider>
  );
};

export const ScreenHeaderKpisPortal: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const slot = useContext(ScreenHeaderKpisSlotContext);
  if (!slot) return null;
  return createPortal(children, slot);
};

export const ScreenHeaderPrimaryActionPortal: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const slot = useContext(ScreenHeaderPrimaryActionSlotContext);
  if (!slot) return null;
  return createPortal(children, slot);
};

export interface ScreenHeaderPrimaryActionButtonProps {
  label: string;
  onClick: (originEl?: HTMLElement | null) => void;
  icon?: React.ReactNode;
  dataAction?: string;
  disabled?: boolean;
  tooltip?: string;
}

export const ScreenHeaderPrimaryActionButton: React.FC<ScreenHeaderPrimaryActionButtonProps> = ({
  label,
  onClick,
  icon,
  dataAction = 'add-record',
  disabled,
  tooltip,
}) => (
  <ActionTooltip
    label={tooltip || label}
    shortcutId="toolbar.primary_action"
    side="bottom"
  >
    <AtriumButton
      variant="primary"
      size={44}
      disabled={disabled}
      data-action={dataAction}
      data-screen-primary-action="true"
      data-guide-target="header-primary-action"
      data-guide-action={dataAction}
      onClick={(e) => onClick(e.currentTarget)}
      icon={icon ?? <Plus size={18} strokeWidth={1.75} aria-hidden="true" />}
      className="whitespace-nowrap shrink-0 min-h-[44px] h-[44px] [--r:12px] rounded-[12px] px-[20px] gap-[8px] text-[14px] font-semibold tracking-[-0.005em] [&_svg:not([data-sq-stroke])]:!w-[18px] [&_svg:not([data-sq-stroke])]:!h-[18px] [&_svg:not([data-sq-stroke])]:![stroke-width:1.75]"
    >
      {label}
    </AtriumButton>
  </ActionTooltip>
);

export const ScreenKpisDropdown: React.FC<ScreenKpisDropdownProps> = React.memo(({
  language = 'en',
  buttonLabel: customButtonLabel,
  headerTitle,
  primaryRows,
  splitRows,
  footerRow,
  warningBadgeCount = 0,
  hasActiveFilter = false,
  onReset,
  testId = 'screen-kpis-dropdown-trigger',
}) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const isAr = language === 'ar';
  const isFr = language === 'fr';

  const buttonLabel =
    customButtonLabel || (isAr ? 'المؤشرات' : isFr ? 'Indicateurs' : 'KPIs');
  const filteredText = isAr ? 'مُصفّى' : isFr ? 'Filtré' : 'Filtered';
  const resetText = isAr ? 'إعادة' : isFr ? 'Effacer' : 'Reset';

  const hasWarning = !hasActiveFilter && warningBadgeCount > 0;

  const triggerActiveClasses = hasActiveFilter
    ? 'bg-[var(--hover)] border-[var(--ink)]/20 text-[var(--ink)]'
    : 'bg-[var(--card)] hover:bg-[var(--hover)] border-[var(--line)] text-[var(--ink)]';

  const handleClose = useCallback(() => setOpen(false), []);
  const handleToggleOpen = useCallback(() => setOpen((prev) => !prev), []);

  const handleRowClick = useCallback((row: ScreenKpiRowItem) => {
    if (!row.onClick) return;
    row.onClick();
    setOpen(false);
  }, []);

  const handleReset = useCallback(() => {
    onReset?.();
    setOpen(false);
  }, [onReset]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        data-no-liquid="true"
        data-testid={testId}
        data-screen-kpis-trigger="true"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={handleToggleOpen}
        className={`relative inline-flex items-center justify-center gap-2 h-[44px] min-h-[44px] px-4 rounded-[12px] border text-[14px] font-medium tracking-[-0.01em] whitespace-nowrap shrink-0 cursor-pointer select-none transition-all duration-150 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-[var(--pri)] focus-visible:outline-offset-2 ${triggerActiveClasses}`}
      >
        <span>{buttonLabel}</span>
        {hasWarning && (
          <span className="text-[13px] font-semibold leading-none text-[var(--warn-fg)] tabular-nums">
            {warningBadgeCount}
          </span>
        )}
        <span
          data-atr-chev=""
          aria-hidden="true"
          className={`inline-block w-[6px] h-[6px] border-e-[1.5px] border-b-[1.5px] border-current opacity-60 ms-0.5 transition-transform duration-150 ${
            open ? '-rotate-[135deg] translate-y-[1.5px]' : 'rotate-45 -translate-y-[1.5px]'
          }`}
        />
      </button>

      <LivePopoverPanel
        anchor={triggerRef.current}
        open={open}
        role="dialog"
        aria-label={headerTitle}
        placement={isAr ? 'bottom-start' : 'bottom-end'}
        width={348}
        focus={null}
        onRequestClose={handleClose}
        className="!p-0 max-w-[calc(100vw-24px)]"
        style={{
          overflow: 'visible',
          borderRadius: '20px',
        }}
      >
        <div
          data-sq="panel"
          data-sq-border="solid"
          className="relative w-full bg-[var(--atr-pop)] [--sq-stroke:var(--sq-stroke-pop)] rounded-[20px] p-3.5 flex flex-col gap-1.5 text-[var(--ink)] select-none"
          style={{
            boxShadow:
              '0 18px 42px -12px rgba(23, 19, 15, 0.16), 0 4px 12px -4px rgba(23, 19, 15, 0.08)',
          }}
        >
          {/* Borderless Header — exact calm reference scale */}
          <div className="flex items-baseline justify-between gap-3 px-2.5 pt-1 pb-2">
            <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[16px] font-semibold tracking-[-0.02em] leading-[1.25] normal-case text-[var(--ink)] truncate">
              {headerTitle}
            </span>
            {hasActiveFilter && onReset && (
              <button
                type="button"
                data-no-liquid="true"
                onClick={handleReset}
                className="text-[13px] font-medium leading-[1.3] text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[var(--pri)] rounded-[6px] px-1 shrink-0"
              >
                {resetText}
              </button>
            )}
          </div>

          <div className="flex flex-col gap-1">
            {primaryRows.map((row) => {
              const colorClass = TONE_COLOR_CLASS[row.tone || 'neutral'];
              const interactive = Boolean(row.onClick);
              const content = (
                <>
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[14.5px] font-medium tracking-[-0.01em] leading-[1.35] text-[var(--ink)] truncate">
                      {row.label}
                    </span>
                    {(row.isActive || row.caption) && (
                      <span className="text-[13px] font-normal leading-[1.3] text-[var(--muted)] truncate">
                        {row.isActive ? row.filteredLabel || filteredText : row.caption}
                      </span>
                    )}
                  </div>
                  <span
                    className={`[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[22px] sm:text-[24px] font-semibold tracking-[-0.02em] leading-[1.15] tabular-nums shrink-0 ${colorClass}`}
                  >
                    {row.value}
                  </span>
                </>
              );

              if (!interactive) {
                return (
                  <div
                    key={row.id}
                    title={row.title}
                    className="w-full text-start rounded-[12px] px-2.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    {content}
                  </div>
                );
              }

              return (
                <button
                  key={row.id}
                  type="button"
                  data-no-liquid="true"
                  title={row.title}
                  aria-pressed={Boolean(row.isActive)}
                  onClick={() => handleRowClick(row)}
                  className={`w-full text-start rounded-[12px] px-2.5 py-2.5 transition-colors duration-150 cursor-pointer flex items-center justify-between gap-3 focus-visible:outline-2 focus-visible:outline-[var(--pri)] ${
                    row.isActive ? 'bg-[var(--hover)]' : 'bg-transparent hover:bg-[var(--hover)]'
                  }`}
                >
                  {content}
                </button>
              );
            })}

            {splitRows && splitRows.length > 0 && (
              <div className="grid grid-cols-2 gap-1 pt-0.5">
                {splitRows.map((row) => {
                  const colorClass = TONE_COLOR_CLASS[row.tone || 'neutral'];
                  const interactive = Boolean(row.onClick);
                  const content = (
                    <>
                      <div className="min-w-0 flex flex-col gap-0.5">
                        <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13.5px] font-medium tracking-[-0.01em] leading-[1.35] text-[var(--ink)] truncate">
                          {row.label}
                        </span>
                        {row.isActive && (
                          <span className="text-[13px] font-normal leading-[1.3] text-[var(--muted)]">
                            {row.filteredLabel || filteredText}
                          </span>
                        )}
                      </div>
                      <span
                        className={`[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[22px] font-semibold tracking-[-0.02em] leading-[1.15] tabular-nums shrink-0 ${colorClass}`}
                      >
                        {row.value}
                      </span>
                    </>
                  );

                  if (!interactive) {
                    return (
                      <div
                        key={row.id}
                        title={row.title}
                        className="rounded-[12px] px-2.5 py-2 text-start flex items-center justify-between gap-2"
                      >
                        {content}
                      </div>
                    );
                  }

                  return (
                    <button
                      key={row.id}
                      type="button"
                      data-no-liquid="true"
                      title={row.title}
                      aria-pressed={Boolean(row.isActive)}
                      onClick={() => handleRowClick(row)}
                      className={`rounded-[12px] px-2.5 py-2 text-start transition-colors duration-150 cursor-pointer flex items-center justify-between gap-2 focus-visible:outline-2 focus-visible:outline-[var(--pri)] ${
                        row.isActive ? 'bg-[var(--hover)]' : 'bg-transparent hover:bg-[var(--hover)]'
                      }`}
                    >
                      {content}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {footerRow && (
            <div className="px-2.5 pt-2.5 pb-1 flex items-center justify-between gap-3">
              <div className="min-w-0 flex flex-col gap-0.5">
                <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[14px] font-semibold tracking-[-0.01em] leading-[1.3] text-[var(--ink)] truncate">
                  {footerRow.label}
                </span>
                {footerRow.caption && (
                  <span className="text-[12.5px] font-normal leading-[1.3] text-[var(--muted)] truncate">
                    {footerRow.caption}
                  </span>
                )}
              </div>
              <span
                className={`[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[22px] font-semibold tracking-[-0.02em] leading-[1.15] tabular-nums shrink-0 ${
                  TONE_COLOR_CLASS[footerRow.tone || 'brand']
                }`}
              >
                {footerRow.value}
              </span>
            </div>
          )}
        </div>
      </LivePopoverPanel>
    </>
  );
});

ScreenKpisDropdown.displayName = 'ScreenKpisDropdown';

export interface ScreenKpisDropdownFromBannerProps extends ScreenKpiBannerProps {
  buttonLabel?: string;
  testId?: string;
  onReset?: () => void;
}

/**
 * Clean drop-in adapter mapping legacy ScreenKpiBannerProps (primaryCard, secondaryCard, darkCard)
 * onto the calm number-only ScreenKpisDropdown popover.
 */
export const ScreenKpisDropdownFromBanner: React.FC<ScreenKpisDropdownFromBannerProps> = React.memo(({
  heading,
  language = 'en',
  primaryCard,
  secondaryCard,
  darkCard,
  buttonLabel,
  testId,
  onReset,
}) => {
  const fmtPrimary = primaryCard.formatValue
    ? primaryCard.formatValue(Math.round(primaryCard.count))
    : primaryCard.count;
  const fmtSecondary = secondaryCard.formatValue
    ? secondaryCard.formatValue(Math.round(secondaryCard.count))
    : secondaryCard.count;
  const fmtDarkVal = darkCard.formatValue
    ? darkCard.formatValue(Math.round(darkCard.valueCount))
    : darkCard.valueCount;
  const fmtDarkBadge = darkCard.formatBadgeValue
    ? darkCard.formatBadgeValue(Math.round(darkCard.badgeCount))
    : darkCard.badgeCount;

  const primaryTone: ScreenKpiTone =
    primaryCard.tone === 'terracotta'
      ? primaryCard.count > 0
        ? 'warn'
        : 'neutral'
      : primaryCard.count > 0
      ? 'ok'
      : 'neutral';

  const secondaryTone: ScreenKpiTone =
    secondaryCard.tone === 'terracotta'
      ? secondaryCard.count > 0
        ? 'warn'
        : 'neutral'
      : secondaryCard.count > 0
      ? 'info'
      : 'neutral';

  const warningBadgeCount =
    secondaryCard.tone === 'terracotta' && secondaryCard.count > 0
      ? Math.round(secondaryCard.count)
      : primaryCard.tone === 'terracotta' && primaryCard.count > 0
      ? Math.round(primaryCard.count)
      : 0;

  const hasActiveFilter = Boolean(primaryCard.isActive || secondaryCard.isActive);

  const handleReset =
    onReset ||
    (hasActiveFilter
      ? () => {
          if (primaryCard.isActive && primaryCard.onToggle) primaryCard.onToggle();
          if (secondaryCard.isActive && secondaryCard.onToggle) secondaryCard.onToggle();
        }
      : undefined);

  const darkBadgeSummary =
    darkCard.badgeCount !== undefined && darkCard.badgeCount !== 0
      ? `${darkCard.badgePrefix ?? ''}${fmtDarkBadge}${darkCard.badgeSuffix ?? ''}`
      : '';
  const footerCaption = [darkBadgeSummary, darkCard.caption].filter(Boolean).join(' · ') || undefined;

  return (
    <ScreenKpisDropdown
      language={language}
      buttonLabel={buttonLabel}
      headerTitle={heading}
      warningBadgeCount={warningBadgeCount}
      hasActiveFilter={hasActiveFilter}
      onReset={handleReset}
      testId={testId}
      primaryRows={[
        {
          id: 'primary',
          label: primaryCard.label,
          value: fmtPrimary,
          tone: primaryTone,
          isActive: primaryCard.isActive,
          onClick: primaryCard.onToggle,
          title: primaryCard.title,
          filteredLabel: primaryCard.filteredLabel,
        },
        {
          id: 'secondary',
          label: secondaryCard.label,
          value: fmtSecondary,
          tone: secondaryTone,
          isActive: secondaryCard.isActive,
          onClick: secondaryCard.onToggle,
          title: secondaryCard.title,
          filteredLabel: secondaryCard.filteredLabel,
        },
      ]}
      footerRow={{
        label: darkCard.label,
        value: `${darkCard.valuePrefix ?? ''}${fmtDarkVal}${darkCard.valueSuffix ?? ''}`,
        caption: footerCaption,
        tone: 'brand',
      }}
    />
  );
});

ScreenKpisDropdownFromBanner.displayName = 'ScreenKpisDropdownFromBanner';
