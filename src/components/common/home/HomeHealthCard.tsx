import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PanelBody } from '@/atrium/components/Panel/panelBody';
import type { SupportedLanguage } from '../../../types/index';
import { useTranslation } from '../../../utils/useTranslation';
import { ScreenLinkRow } from '../ScreenLink';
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
  side: 'up' | 'down';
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
    return { bottom: vh - rect.top + gap, left, width, side: 'up' };
  }
  return { top: rect.bottom + gap, left, width, side: 'down' };
}

interface HealthDropdownPanelProps {
  open: boolean;
  coords: PopoverCoords | null;
  dir: 'rtl' | 'ltr';
  testId: string;
  title: string;
  count: number;
  maxListHeightClass: string;
  portalRef: React.RefObject<HTMLDivElement | null>;
  onClosed: () => void;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Portaled dropdown using the exact same PanelBody liquid reveal & spring-tracked
 * hover highlight blob as the top-bar profile Menu, with zero separation lines —
 * typography and spacing alone define hierarchy.
 */
const HealthDropdownPanel: React.FC<HealthDropdownPanelProps> = ({
  open,
  coords,
  dir,
  testId,
  title,
  count,
  maxListHeightClass,
  portalRef,
  onClosed,
  footer,
  children,
}) => {
  const hlRef = useRef<HTMLSpanElement | null>(null);
  const bodyRef = useRef<PanelBody | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;

  const side = coords?.side ?? 'down';
  const hasCoords = Boolean(coords);

  useLayoutEffect(() => {
    if (!hasCoords) return;
    const panel = portalRef.current;
    const hl = hlRef.current;
    if (!panel || !hl) return;
    const body = new PanelBody(panel, hl, null, () => closedRef.current());
    body.side = side;
    bodyRef.current = body;
    body.measure();
    body.render();
    if (openRef.current) body.setOpen(true);
    return () => {
      body.dispose();
      bodyRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasCoords]);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    body.side = side;
    let closeFallbackTimer: ReturnType<typeof setTimeout> | null = null;
    if (open) {
      body.setOpen(true);
    } else {
      body.setOpen(false);
      closeFallbackTimer = setTimeout(() => {
        if (!openRef.current) closedRef.current();
      }, 450);
    }
    return () => {
      if (closeFallbackTimer !== null) clearTimeout(closeFallbackTimer);
    };
  }, [open, side, hasCoords]);

  const rowOf = (t: EventTarget | null): HTMLElement | null => {
    const el = t as HTMLElement | null;
    const row =
      el && typeof el.closest === 'function'
        ? (el.closest('[data-atr-item]') as HTMLElement | null)
        : null;
    return row && !(row as HTMLButtonElement).disabled ? row : null;
  };

  const track = (row: HTMLElement | null) => {
    bodyRef.current?.setHover(row ? [row.offsetTop, row.offsetHeight] : null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const panel = portalRef.current;
    if (!panel) return;
    const items = Array.from(
      panel.querySelectorAll<HTMLElement>('[data-atr-item]:not(:disabled)')
    );
    const n = items.length;
    if (!n) return;
    const idx = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[idx < 0 ? 0 : (idx + 1) % n].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[idx < 0 ? n - 1 : (idx + n - 1) % n].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[n - 1].focus();
    }
  };

  if (typeof document === 'undefined' || !coords) return null;

  const panelStyle: React.CSSProperties = {
    position: 'fixed',
    top: coords.top,
    bottom: coords.bottom,
    left: coords.left,
    width: coords.width,
    zIndex: 9990,
    pointerEvents: open ? 'auto' : 'none',
    transformOrigin: side === 'up' ? 'bottom' : 'top',
    visibility: 'hidden',
    opacity: 0,
  };

  return createPortal(
    <div
      ref={portalRef}
      role="menu"
      style={panelStyle}
      dir={dir}
      data-side={side}
      data-atr-popover-open={open ? 'true' : undefined}
      data-testid={testId}
      onKeyDown={handleKeyDown}
      className="rounded-[20px] bg-[var(--atr-pop,var(--card))] text-[var(--ink)] shadow-[var(--atr-shadow-pop)] p-2 overflow-hidden outline-none"
    >
      <div className="px-3 pt-2.5 pb-2 flex items-baseline justify-between gap-3">
        <span className="t-label font-semibold text-[var(--muted)] truncate">
          {title}
        </span>
        <span className="t-label font-medium tabular-nums text-[var(--text-3)] shrink-0">
          {count}
        </span>
      </div>

      <div
        className={`relative ${maxListHeightClass} overflow-y-auto`}
        onPointerOver={(e) => track(rowOf(e.target))}
        onPointerLeave={() => track(null)}
        onFocus={(e) => {
          const row = rowOf(e.target);
          if (row) track(row);
        }}
      >
        <span
          ref={hlRef}
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-0 rounded-[12px] bg-[var(--atr-hl)] opacity-0 pointer-events-none"
        />
        {children}
      </div>

      {footer && <div className="px-1 pt-2 pb-1">{footer}</div>}
    </div>,
    document.body
  );
};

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
  const [renderedMenu, setRenderedMenu] = useState<string | null>(null);
  const [popoverCoords, setPopoverCoords] = useState<PopoverCoords | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const portalRef = useRef<HTMLDivElement | null>(null);
  const triggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const visibleStats = stats.slice(0, 3);
  const visibleStatsRef = useRef(visibleStats);
  visibleStatsRef.current = visibleStats;

  const activeKey = openMenu ?? renderedMenu;

  useEffect(() => {
    if (openMenu) {
      setRenderedMenu(openMenu);
    }
  }, [openMenu]);

  const updateCoords = useCallback(() => {
    if (!activeKey) {
      setPopoverCoords(null);
      return;
    }
    const trigger = triggerRefs.current[activeKey] || null;
    let align: 'start' | 'center' | 'end' = 'start';
    if (activeKey === '__checks__') {
      align = 'end';
    } else {
      const statIdx = visibleStatsRef.current.findIndex((s) => s.id === activeKey);
      align = statIdx === 2 ? 'end' : statIdx === 1 ? 'center' : 'start';
    }
    setPopoverCoords(computePopoverCoords(trigger, align, isRtl));
  }, [activeKey, isRtl]);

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
  const showChecksPanel = activeKey === '__checks__';
  const activeStat =
    activeKey && activeKey !== '__checks__'
      ? visibleStats.find((s) => s.id === activeKey) || null
      : null;

  const handlePanelClosed = useCallback(() => {
    setRenderedMenu((prev) => (openMenu ? prev : null));
  }, [openMenu]);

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
        <div className="flex items-center gap-2 min-w-0 whitespace-nowrap t-label text-[var(--muted)] tabular-nums">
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
          className="atr-setup-ghost rounded-full font-medium whitespace-nowrap flex items-center justify-center gap-1.5 cursor-pointer shrink-0 h-[32px] px-3 t-label focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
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
        <h2 className="t-dialog text-[var(--ink)]">{headline}</h2>

        <p className="t-body text-[var(--muted)] max-w-[44ch] line-clamp-2">{summary}</p>

        <div className="mt-1.5 flex items-center justify-start">
          <button
            type="button"
            data-no-liquid="true"
            data-sound="select"
            onClick={onCtaClick}
            data-testid="home-health-cta"
            className="atr-setup-cta rounded-full t-btn font-semibold inline-flex items-center justify-center cursor-pointer min-h-[38px] px-[18px] py-1.5 focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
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
                  <span className="t-kpi-m tabular-nums text-[var(--ink)] truncate">
                    {stat.value}
                  </span>
                  <span className="inline-flex items-center gap-1.5 t-label font-normal text-[var(--muted)] truncate max-w-full">
                    <span className="truncate">{stat.label}</span>
                    {hasDropdown && (
                      <span
                        aria-hidden="true"
                        className={`inline-block w-1.5 h-1.5 border-e border-b border-current shrink-0 transition-transform duration-150 ${
                          isStatOpen
                            ? '-rotate-[135deg] translate-y-[1px]'
                            : 'rotate-45 -translate-y-[1px]'
                        }`}
                      />
                    )}
                  </span>
                </button>
              ) : (
                <div className="px-0 py-1.5 flex flex-col items-start gap-0.5 min-w-0">
                  <span className="t-kpi-m tabular-nums text-[var(--ink)] truncate">
                    {stat.value}
                  </span>
                  <span className="t-label font-normal text-[var(--muted)] truncate max-w-full">
                    {stat.label}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Portaled Checks Dropdown — liquid hover blob, zero separator lines */}
      {showChecksPanel && (
        <HealthDropdownPanel
          key="__checks__"
          open={isChecksOpen}
          coords={popoverCoords}
          dir={isRtl ? 'rtl' : 'ltr'}
          testId="home-health-checks-panel"
          title={l3(language, 'Critères de santé', 'Health criteria', 'معايير السلامة')}
          count={totalChecks}
          maxListHeightClass="max-h-[260px]"
          portalRef={portalRef}
          onClosed={handlePanelClosed}
        >
          <ul className="space-y-1 pb-1">
            {checks.map((check) => {
              const dot = (
                <span
                  aria-hidden="true"
                  className={`inline-block w-2 h-2 rounded-full shrink-0 ${STATE_DOT_CLASS[check.state]}`}
                />
              );

              return (
                <li key={check.id}>
                  {check.onClick ? (
                    <ScreenLinkRow
                      size="sm"
                      hoverMode="blob"
                      role="menuitem"
                      dataAtrItem
                      leading={dot}
                      title={check.label}
                      subtitle={check.detail}
                      hint={getStateTagLabel(check.state, language)}
                      onClick={() => {
                        setOpenMenu(null);
                        check.onClick?.();
                      }}
                    />
                  ) : (
                    <div className="relative w-full px-3 py-2.5 rounded-[12px] flex items-center justify-between gap-3 text-start">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {dot}
                        <div className="min-w-0 flex flex-col gap-0.5 text-start">
                          <span className="t-body font-medium leading-[1.3] text-[var(--ink)] truncate">
                            {check.label}
                          </span>
                          <span className="t-label font-normal text-[var(--muted)] truncate">
                            {check.detail}
                          </span>
                        </div>
                      </div>
                      <span className="t-label text-[var(--muted)] shrink-0 whitespace-nowrap">
                        {getStateTagLabel(check.state, language)}
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </HealthDropdownPanel>
      )}

      {/* Portaled Stat Dropdown — liquid hover blob, zero separator lines */}
      {activeStat && (
        <HealthDropdownPanel
          key={activeStat.id}
          open={openMenu === activeStat.id}
          coords={popoverCoords}
          dir={isRtl ? 'rtl' : 'ltr'}
          testId={`home-health-dropdown-${activeStat.id}`}
          title={activeStat.dropdownTitle || activeStat.label}
          count={activeStat.dropdownItems?.length || 0}
          maxListHeightClass="max-h-[240px]"
          portalRef={portalRef}
          onClosed={handlePanelClosed}
          footer={
            activeStat.dropdownFooterLabel && activeStat.onDropdownFooterClick ? (
              <ScreenLinkRow
                size="sm"
                title={activeStat.dropdownFooterLabel}
                onClick={() => {
                  setOpenMenu(null);
                  activeStat.onDropdownFooterClick?.();
                }}
                className="hover:bg-[var(--atr-hl)] active:bg-[var(--atr-hl)]"
              />
            ) : undefined
          }
        >
          {activeStat.dropdownItems && activeStat.dropdownItems.length > 0 ? (
            <ul className="space-y-1 pb-1">
              {activeStat.dropdownItems.map((item) => (
                <li key={item.id}>
                  <ScreenLinkRow
                    size="sm"
                    hoverMode="blob"
                    role="menuitem"
                    dataAtrItem
                    leading={
                      <span
                        aria-hidden="true"
                        className={`inline-block w-2 h-2 rounded-full shrink-0 ${STATE_DOT_CLASS[item.state]}`}
                      />
                    }
                    title={item.primary}
                    subtitle={item.secondary}
                    hint={item.trailing}
                    onClick={() => {
                      setOpenMenu(null);
                      item.onClick();
                    }}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <div className="px-3 py-4 t-label font-normal text-[var(--muted)]">
              {activeStat.dropdownEmptyLabel ||
                l3(language, 'Aucun élément.', 'Nothing here right now.', 'لا توجد عناصر.')}
            </div>
          )}
        </HealthDropdownPanel>
      )}
    </div>
  );
};
