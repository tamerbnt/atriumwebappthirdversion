import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SupportedLanguage } from '../../../types/index';
import { useTranslation } from '../../../utils/useTranslation';
import { l3 } from './homeLocalization';

export type HomeHealthState = 'healthy' | 'attention' | 'unhealthy' | 'setup';

export interface HomeHealthCheckItem {
  id: string;
  label: string;
  state: HomeHealthState;
  detail: string;
  onClick?: () => void;
}

export interface HomeHealthDropdownItem {
  id: string;
  primary: string;
  secondary?: string;
  trailing?: string;
  state: HomeHealthState;
  onClick: () => void;
}

export interface HomeHealthStat {
  id: string;
  value: string | number;
  label: string;
  onClick?: () => void;
  dropdownTitle?: string;
  dropdownItems?: HomeHealthDropdownItem[];
  dropdownEmptyLabel?: string;
  dropdownFooterLabel?: string;
  onDropdownFooterClick?: () => void;
}

export interface HomeHealthCardProps {
  state: HomeHealthState;
  headline: string;
  summary: string;
  appStatusLabel: string;
  ctaLabel: string;
  onCtaClick: () => void;
  checks: HomeHealthCheckItem[];
  stats: HomeHealthStat[];
  className?: string;
}

const STATE_DOT_CLASS: Record<HomeHealthState, string> = {
  healthy: 'bg-[#16a34a] dark:bg-[#22c55e]',
  attention: 'bg-[#d97706] dark:bg-[#f59e0b]',
  unhealthy: 'bg-[#dc2626] dark:bg-[#ef4444]',
  setup: 'bg-[var(--muted)]',
};

const STATE_RING_CLASS: Record<HomeHealthState, string> = {
  healthy: 'ring-[#16a34a]/20 dark:ring-[#22c55e]/25',
  attention: 'ring-[#d97706]/20 dark:ring-[#f59e0b]/25',
  unhealthy: 'ring-[#dc2626]/20 dark:ring-[#ef4444]/25',
  setup: 'ring-[var(--line)]',
};

function getStateTagLabel(state: HomeHealthState, language: SupportedLanguage): string {
  switch (state) {
    case 'healthy':
      return l3(language, 'Sain', 'Healthy', 'سليم');
    case 'attention':
      return l3(language, 'Attention', 'Attention', 'تنبيه');
    case 'unhealthy':
      return l3(language, 'Critique', 'Unhealthy', 'حرج');
    default:
      return l3(language, 'Préparation', 'Setup', 'إعداد');
  }
}

interface PopoverCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
}

function computePopoverCoords(
  trigger: HTMLElement | null,
  align: 'start' | 'center' | 'end',
  isRtl: boolean
): PopoverCoords | null {
  if (!trigger || typeof window === 'undefined') return null;
  const rect = trigger.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 12;
  const gap = 8;
  const width = Math.min(320, Math.max(240, vw - margin * 2));

  let left = rect.left;
  if (align === 'center') {
    left = rect.left + rect.width / 2 - width / 2;
  } else if ((align === 'end' && !isRtl) || (align === 'start' && isRtl)) {
    left = rect.right - width;
  }
  left = Math.max(margin, Math.min(left, vw - width - margin));

  const spaceBelow = vh - rect.bottom - margin;
  const spaceAbove = rect.top - margin;
  const openAbove = spaceBelow < 220 && spaceAbove > spaceBelow;

  if (openAbove) {
    return { bottom: vh - rect.top + gap, left, width };
  }
  return { top: rect.bottom + gap, left, width };
}

export const HomeHealthCard: React.FC<HomeHealthCardProps> = ({
  state,
  headline,
  summary,
  appStatusLabel,
  ctaLabel,
  onCtaClick,
  checks,
  stats,
  className = '',
}) => {
  const { language, isRtl } = useTranslation();
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [popoverCoords, setPopoverCoords] = useState<PopoverCoords | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const portalRef = useRef<HTMLDivElement | null>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const visibleStats = stats.slice(0, 3);
  const visibleStatsRef = useRef(visibleStats);
  visibleStatsRef.current = visibleStats;

  const updateCoords = useCallback(() => {
    if (!openMenu) {
      setPopoverCoords(null);
      return;
    }
    const trigger = triggerRefs.current[openMenu] || null;
    let align: 'start' | 'center' | 'end' = 'start';
    if (openMenu === '__checks__') {
      align = 'end';
    } else {
      const statIdx = visibleStatsRef.current.findIndex((s) => s.id === openMenu);
      align = statIdx === 2 ? 'end' : statIdx === 1 ? 'center' : 'start';
    }
    setPopoverCoords(computePopoverCoords(trigger, align, isRtl));
  }, [openMenu, isRtl]);

  useLayoutEffect(() => {
    updateCoords();
  }, [updateCoords]);

  useEffect(() => {
    if (!openMenu) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (portalRef.current?.contains(target)) return;
      if (triggerRefs.current[openMenu]?.contains(target)) return;
      setOpenMenu(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenu(null);
      }
    };
    const handleViewportChange = () => updateCoords();

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleViewportChange, true);
    window.addEventListener('resize', handleViewportChange);

    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleViewportChange, true);
      window.removeEventListener('resize', handleViewportChange);
    };
  }, [openMenu, updateCoords]);

  const passingCount = checks.filter((c) => c.state === 'healthy').length;
  const totalChecks = checks.length;
  const isChecksOpen = openMenu === '__checks__';
  const activeStat =
    openMenu && openMenu !== '__checks__'
      ? visibleStats.find((s) => s.id === openMenu) || null
      : null;

  const portalStyle: React.CSSProperties | undefined = popoverCoords
    ? {
        position: 'fixed',
        top: popoverCoords.top,
        bottom: popoverCoords.bottom,
        left: popoverCoords.left,
        width: popoverCoords.width,
        zIndex: 9990,
      }
    : undefined;

  return (
    <div
      ref={rootRef}
      role="region"
      aria-label={headline}
      data-sq="panel"
      data-sq-border="solid"
      data-testid="home-health-card"
      data-health-state={state}
      className={`atr-setup-card relative h-full min-h-[220px] rounded-[var(--r-panel,24px)] sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-4 sm:p-5 flex flex-col justify-between gap-3 text-[var(--ink)] text-start ${className}`}
    >
      {/* Top Metadata Row — mirrors HomeHeroSetupCard */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0 whitespace-nowrap text-[13px] font-medium tracking-normal normal-case text-[var(--muted)] tabular-nums">
          <span
            aria-hidden="true"
            className={`inline-block w-2 h-2 rounded-full ring-4 shrink-0 ${STATE_DOT_CLASS[state]} ${STATE_RING_CLASS[state]}`}
          />
          <span className="text-[var(--ink)]">{getStateTagLabel(state, language)}</span>
          <span aria-hidden="true" className="text-[var(--text-3)] opacity-60">
            ·
          </span>
          <span className="truncate">{appStatusLabel}</span>
          {totalChecks > 0 && (
            <>
              <span aria-hidden="true" className="text-[var(--text-3)] opacity-60">
                ·
              </span>
              <span className="text-[var(--muted)]">
                {passingCount}/{totalChecks}
              </span>
            </>
          )}
        </div>

        <button
          ref={(el) => {
            triggerRefs.current.__checks__ = el;
          }}
          type="button"
          data-no-liquid="true"
          aria-expanded={isChecksOpen}
          aria-haspopup="menu"
          data-testid="home-health-checks-btn"
          onClick={() => setOpenMenu((prev) => (prev === '__checks__' ? null : '__checks__'))}
          className="atr-setup-ghost rounded-full font-medium whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer shrink-0 h-[32px] px-3 text-[13px] focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
        >
          <span>{l3(language, 'Contrôles', 'Checks', 'الفحص')}</span>
          <span
            aria-hidden="true"
            className={`inline-block w-1.5 h-1.5 border-e border-b border-current transition-transform duration-150 ${
              isChecksOpen ? '-rotate-[135deg] translate-y-[1px]' : 'rotate-45 -translate-y-[1px]'
            }`}
          />
        </button>
      </div>

      {/* Main Verdict Stage — compact proportions matching HomeHeroSetupCard */}
      <div className="relative z-10 flex flex-col items-start justify-center text-start w-full gap-1.5 my-auto py-1">
        <h2
          style={{ textWrap: 'balance' }}
          className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[clamp(1.375rem,1.9vw,1.625rem)] font-semibold leading-[1.18] rtl:leading-[1.28] tracking-[-0.02em] normal-case text-[var(--ink)]"
        >
          {headline}
        </h2>

        <p className="text-[14px] leading-[1.48] text-[var(--muted)] max-w-[44ch] line-clamp-2">
          {summary}
        </p>

        <div className="mt-1.5 flex items-center justify-start">
          <button
            type="button"
            data-no-liquid="true"
            data-sound="select"
            onClick={onCtaClick}
            data-testid="home-health-cta"
            className="atr-setup-cta rounded-full font-semibold inline-flex items-center justify-center cursor-pointer min-h-[38px] px-[18px] py-1.5 text-[13.5px] sm:text-[14px] tracking-[-0.005em] focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
          >
            {ctaLabel}
          </button>
        </div>
      </div>

      {/* Bottom Hairline Divider + Interactive 3-Stat Bar */}
      <div className="relative z-10 pt-2.5 border-t border-[var(--line)] grid grid-cols-3 gap-2">
        {visibleStats.map((stat) => {
          const hasDropdown = Boolean(stat.dropdownItems);
          const isStatOpen = openMenu === stat.id;
          const isInteractive = hasDropdown || Boolean(stat.onClick);

          return (
            <div key={stat.id} className="min-w-0">
              {isInteractive ? (
                <button
                  ref={(el) => {
                    triggerRefs.current[stat.id] = el;
                  }}
                  type="button"
                  data-no-liquid="true"
                  aria-expanded={hasDropdown ? isStatOpen : undefined}
                  aria-haspopup={hasDropdown ? 'menu' : undefined}
                  data-testid={`home-health-stat-${stat.id}`}
                  onClick={() => {
                    if (hasDropdown) {
                      setOpenMenu((prev) => (prev === stat.id ? null : stat.id));
                    } else {
                      setOpenMenu(null);
                      stat.onClick?.();
                    }
                  }}
                  className={`w-full -mx-2 px-2 py-1.5 rounded-[12px] flex flex-col items-start gap-0.5 text-start transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2 ${
                    isStatOpen ? 'bg-[var(--hover)]' : 'hover:bg-[var(--hover)]'
                  }`}
                >
                  <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] font-semibold text-[22px] sm:text-[24px] leading-[1.15] tracking-[-0.02em] tabular-nums text-[var(--ink)] truncate">
                    {stat.value}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[13px] leading-[1.3] text-[var(--muted)] truncate max-w-full">
                    <span className="truncate">{stat.label}</span>
                    {hasDropdown && (
                      <span
                        aria-hidden="true"
                        className={`inline-block w-1.5 h-1.5 border-e border-b border-current shrink-0 transition-transform duration-150 ${
                          isStatOpen ? '-rotate-[135deg] translate-y-[1px]' : 'rotate-45 -translate-y-[1px]'
                        }`}
                      />
                    )}
                  </span>
                </button>
              ) : (
                <div className="px-0 py-1.5 flex flex-col items-start gap-0.5 min-w-0">
                  <span className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] font-semibold text-[22px] sm:text-[24px] leading-[1.15] tracking-[-0.02em] tabular-nums text-[var(--ink)] truncate">
                    {stat.value}
                  </span>
                  <span className="text-[13px] leading-[1.3] text-[var(--muted)] truncate max-w-full">
                    {stat.label}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Portaled Dropdown Panel — escapes card/squircle clipping completely */}
      {typeof document !== 'undefined' && isChecksOpen && portalStyle
        ? createPortal(
            <div
              ref={portalRef}
              role="menu"
              style={portalStyle}
              dir={isRtl ? 'rtl' : 'ltr'}
              data-testid="home-health-checks-panel"
              className="rounded-[18px] bg-[var(--card)] border border-[var(--line)] text-[var(--ink)] shadow-[0_18px_48px_rgba(0,0,0,0.16)] dark:shadow-[0_22px_60px_rgba(0,0,0,0.62)] overflow-hidden"
            >
              <div className="px-4 py-2.5 border-b border-[var(--line)] flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-semibold tracking-normal normal-case text-[var(--ink)]">
                  {l3(language, 'Critères de santé', 'Health criteria', 'معايير السلامة')}
                </span>
                <span className="text-[13px] font-medium tabular-nums text-[var(--muted)]">
                  {passingCount}/{totalChecks}
                </span>
              </div>
              <ul className="divide-y divide-[var(--line)] max-h-[260px] overflow-y-auto">
                {checks.map((check) => {
                  const content = (
                    <>
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span
                          aria-hidden="true"
                          className={`inline-block w-2 h-2 rounded-full shrink-0 ${STATE_DOT_CLASS[check.state]}`}
                        />
                        <div className="min-w-0 flex flex-col gap-0.5 text-start">
                          <span className="text-[13.5px] font-semibold text-[var(--ink)] truncate">
                            {check.label}
                          </span>
                          <span className="text-[13px] text-[var(--muted)] truncate">
                            {check.detail}
                          </span>
                        </div>
                      </div>
                      <span className="text-[13px] font-medium text-[var(--muted)] shrink-0 whitespace-nowrap">
                        {getStateTagLabel(check.state, language)}
                      </span>
                    </>
                  );

                  return (
                    <li key={check.id}>
                      {check.onClick ? (
                        <button
                          type="button"
                          role="menuitem"
                          data-no-liquid="true"
                          onClick={() => {
                            setOpenMenu(null);
                            check.onClick?.();
                          }}
                          className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--hover)] transition-colors cursor-pointer text-start focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-inset"
                        >
                          {content}
                        </button>
                      ) : (
                        <div className="w-full px-4 py-3 flex items-center justify-between gap-3 text-start">
                          {content}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>,
            document.body
          )
        : null}

      {typeof document !== 'undefined' && activeStat && portalStyle
        ? createPortal(
            <div
              ref={portalRef}
              role="menu"
              style={portalStyle}
              dir={isRtl ? 'rtl' : 'ltr'}
              data-testid={`home-health-dropdown-${activeStat.id}`}
              className="rounded-[18px] bg-[var(--card)] border border-[var(--line)] text-[var(--ink)] shadow-[0_18px_48px_rgba(0,0,0,0.16)] dark:shadow-[0_22px_60px_rgba(0,0,0,0.62)] overflow-hidden"
            >
              <div className="px-4 py-2.5 border-b border-[var(--line)] flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-semibold tracking-normal normal-case text-[var(--ink)] truncate">
                  {activeStat.dropdownTitle || activeStat.label}
                </span>
                <span className="text-[13px] font-medium tabular-nums text-[var(--muted)] shrink-0">
                  {activeStat.dropdownItems?.length || 0}
                </span>
              </div>

              {activeStat.dropdownItems && activeStat.dropdownItems.length > 0 ? (
                <ul className="divide-y divide-[var(--line)] max-h-[240px] overflow-y-auto">
                  {activeStat.dropdownItems.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        role="menuitem"
                        data-no-liquid="true"
                        onClick={() => {
                          setOpenMenu(null);
                          item.onClick();
                        }}
                        className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--hover)] transition-colors cursor-pointer text-start focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-inset"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span
                            aria-hidden="true"
                            className={`inline-block w-2 h-2 rounded-full shrink-0 ${STATE_DOT_CLASS[item.state]}`}
                          />
                          <div className="min-w-0 flex flex-col gap-0.5">
                            <span className="text-[13.5px] font-semibold text-[var(--ink)] truncate">
                              {item.primary}
                            </span>
                            {item.secondary && (
                              <span className="text-[13px] text-[var(--muted)] truncate tabular-nums">
                                {item.secondary}
                              </span>
                            )}
                          </div>
                        </div>
                        {item.trailing && (
                          <span className="text-[13px] font-medium text-[var(--muted)] whitespace-nowrap shrink-0 tabular-nums">
                            {item.trailing}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="px-4 py-4 text-[13px] text-[var(--muted)]">
                  {activeStat.dropdownEmptyLabel ||
                    l3(language, 'Aucun élément.', 'Nothing here right now.', 'لا توجد عناصر.')}
                </div>
              )}

              {activeStat.dropdownFooterLabel && activeStat.onDropdownFooterClick && (
                <div className="px-4 py-2.5 border-t border-[var(--line)]">
                  <button
                    type="button"
                    data-no-liquid="true"
                    onClick={() => {
                      setOpenMenu(null);
                      activeStat.onDropdownFooterClick?.();
                    }}
                    className="text-[13px] font-semibold text-[var(--ink)] hover:underline cursor-pointer"
                  >
                    {activeStat.dropdownFooterLabel}
                  </button>
                </div>
              )}
            </div>,
            document.body
          )
        : null}
    </div>
  );
};
