'use client';

import { useCallback, useContext, useEffect, useMemo, useRef, useState, memo } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { cx, useControllable, useIsoLayoutEffect } from '../../hooks';
import { initMotionEnv } from '../../motion/env';
import { SidebarBody, SidebarHoverBody, SidebarActiveBody } from './shellBodies';
import { ShellContext } from './AppShell';
import s from './Sidebar.module.css';

export interface SidebarItem {
  id: string;
  label: string;
  /** any inline SVG, e.g. a Lucide icon */
  icon: ReactNode;
  badge?: number;
  /** optional contextual group identifier & heading rendered inline above the group's first item */
  groupId?: string;
  groupLabel?: string;
  /** subtle first-run mission dot indicator when module onboarding action is pending */
  missionPending?: boolean;
}

export interface SidebarProps {
  items: SidebarItem[];
  activeId?: string;
  onSelect?: (id: string) => void;
  onItemHover?: (id: string) => void;
  /** pinned expanded? controlled */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** optional controlled list of collapsed groupIds */
  collapsedGroups?: string[];
  /** optional callback invoked when user toggles a group dropdown */
  onToggleGroup?: (groupId: string) => void;
  /** logo mark (shown in the rail) + optional wordmark SVG + accessible title */
  brand?: { mark: ReactNode; wordmark?: ReactNode; title: string };
  /** optional custom brand click override (defaults to toggling pinned state) */
  onBrandClick?: () => void;
  footer?: ReactNode;
  /** keep sidebar expanded while a portaled footer popover/dropdown is open */
  holdOpen?: boolean;
  /** how hover behaves: the collapse button and brand always toggle pin; 'hover' also opens a temporary overlay (120ms intent delay) */
  expandOn?: 'click' | 'hover';
  /** accessible name of the landmark */
  label?: string;
  className?: string;
  style?: CSSProperties;
}

interface SidebarSection {
  key: string;
  groupId?: string;
  groupLabel?: string;
  entries: Array<{ item: SidebarItem; index: number }>;
}

const HOVER_ENTER_MS = 120;
const HOVER_LEAVE_MS = 200;

const Chevron = () => (
  <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
);

function measureRowInList(list: HTMLElement, btn: HTMLElement): [number, number] {
  const height = btn.offsetHeight || 40;
  if (typeof list.getBoundingClientRect === 'function' && typeof btn.getBoundingClientRect === 'function') {
    const listRect = list.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    if (listRect.height > 0) {
      return [btnRect.top - listRect.top + (list.scrollTop || 0), height];
    }
  }
  return [btn.offsetTop, height];
}

/**
 * Dual-mode navigation sidebar with ~180ms zero-bounce GPU glide:
 * - Hover Overlay (120ms intent, 200ms leave grace): floats over content with zero layout reflow;
 *   clicking nav items switches screens without closing or reshaping until the pointer exits.
 * - Click-to-Pin (Brand Logo/Title or Header Collapse Circle): toggles persistent layout width via
 *   Instant Clean Snap on the shell grid while the panel glides smoothly.
 */
function SidebarInner({
  items, activeId, onSelect, onItemHover, open: openProp, defaultOpen, onOpenChange,
  collapsedGroups: collapsedGroupsProp, onToggleGroup,
  brand, onBrandClick, footer,
  holdOpen = false, expandOn = 'hover', label = 'Main navigation', className, style,
}: SidebarProps) {
  const shellCtx = useContext(ShellContext);
  const [pinned, setPinned] = useControllable<boolean>(
    openProp ?? shellCtx?.sidebarOpen,
    defaultOpen ?? shellCtx?.sidebarOpen ?? false,
    (v) => {
      onOpenChange?.(v);
      shellCtx?.setSidebarOpen(v);
    }
  );
  const [hoverOpen, setHoverOpen] = useState(false);
  const [internalCollapsed, setInternalCollapsed] = useState<string[]>([]);
  const collapsedGroups = collapsedGroupsProp ?? internalCollapsed;
  const collapsedSet = useMemo(() => new Set(collapsedGroups), [collapsedGroups]);

  const visualOpen = pinned || hoverOpen || holdOpen;
  const isOverlay = (hoverOpen || holdOpen) && !pinned;

  const sections = useMemo<SidebarSection[]>(() => {
    const out: SidebarSection[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      const prev = out[out.length - 1];
      if (item.groupLabel && item.groupId) {
        if (prev && prev.groupId === item.groupId) {
          prev.entries.push({ item, index: i });
        } else {
          out.push({
            key: `group-${item.groupId}`,
            groupId: item.groupId,
            groupLabel: item.groupLabel,
            entries: [{ item, index: i }],
          });
        }
      } else if (prev && !prev.groupId) {
        prev.entries.push({ item, index: i });
      } else {
        out.push({
          key: `ungrouped-${item.id}`,
          entries: [{ item, index: i }],
        });
      }
    }
    return out;
  }, [items]);

  const root = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const edge = useRef<HTMLButtonElement>(null);
  const magneticHlRef = useRef<HTMLSpanElement>(null);
  const activeBlobRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const body = useRef<SidebarBody | null>(null);
  const hoverBody = useRef<SidebarHoverBody | null>(null);
  const activeBody = useRef<SidebarActiveBody | null>(null);

  const visualOpenRef = useRef(visualOpen);
  visualOpenRef.current = visualOpen;
  const pinnedRef = useRef(pinned);
  pinnedRef.current = pinned;
  const hoverOpenRef = useRef(hoverOpen);
  hoverOpenRef.current = hoverOpen;

  const rawActiveIdx = items.findIndex((it) => it.id === activeId);
  const activeItemGroupId = rawActiveIdx >= 0 ? items[rawActiveIdx]?.groupId : undefined;
  const isActiveHiddenByGroup =
    visualOpen && Boolean(activeItemGroupId) && collapsedSet.has(activeItemGroupId!);
  const activeIdx = isActiveHiddenByGroup ? -1 : rawActiveIdx;
  const activeIdxRef = useRef(activeIdx);
  activeIdxRef.current = activeIdx;
  const prevActiveIdRef = useRef<string | undefined>(activeId);

  const itemsSig = items.map((it) => `${it.groupId || ''}:${it.id}`).join('|');
  const collapsedSig = collapsedGroups.join('|');
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const ignoreHoverUntilLeave = useRef(false);
  const pointerInsideRef = useRef(false);
  const holdOpenRef = useRef(holdOpen);
  holdOpenRef.current = holdOpen;

  const handleToggleGroup = useCallback(
    (groupId: string) => {
      hoverBody.current?.setHover(null);
      if (onToggleGroup) {
        onToggleGroup(groupId);
      } else {
        setInternalCollapsed((prev) =>
          prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId]
        );
      }
    },
    [onToggleGroup]
  );

  // Auto-expand collapsed group when navigating to a screen inside it (uncontrolled fallback)
  useEffect(() => {
    if (prevActiveIdRef.current === activeId) return;
    prevActiveIdRef.current = activeId;
    if (!onToggleGroup && activeItemGroupId && collapsedSet.has(activeItemGroupId)) {
      setInternalCollapsed((prev) => prev.filter((id) => id !== activeItemGroupId));
    }
  }, [activeId, activeItemGroupId, collapsedSet, onToggleGroup]);

  useIsoLayoutEffect(() => {
    if (!root.current) return;
    initMotionEnv();
    const b = new SidebarBody(root.current, visualOpenRef.current);
    body.current = b;
    b.snap();
    b.render();

    if (magneticHlRef.current) {
      const hb = new SidebarHoverBody(magneticHlRef.current);
      hoverBody.current = hb;
      hb.measure();
      hb.snap();
    }

    return () => {
      clearTimeout(hoverTimer.current);
      b.dispose();
      hoverBody.current?.dispose();
      body.current = null;
      hoverBody.current = null;
    };
  }, []);

  useIsoLayoutEffect(() => {
    const list = listRef.current;
    const blob = activeBlobRef.current;
    if (!list || !blob) return;

    const opts = itemRefs.current.slice(0, items.length).filter(Boolean) as HTMLButtonElement[];
    const ab = new SidebarActiveBody(list, blob, opts);
    activeBody.current = ab;

    const sync = () => {
      ab.syncLayout(activeIdxRef.current);
      const hb = hoverBody.current;
      if (hb) {
        const btn = lastTargetBtn.current;
        if (hb.hover && btn && btn.isConnected && list.contains(btn)) {
          hb.syncHover(measureRowInList(list, btn));
        } else {
          hb.measure();
        }
      }
    };

    ab.measure();
    ab.setIndex(activeIdxRef.current, false);
    list.setAttribute('data-live', 'true');

    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(sync);
      ro.observe(list);
    }

    let syncRaf = 0;
    const scheduleSync = () => {
      if (typeof requestAnimationFrame !== 'function') {
        sync();
        return;
      }
      if (syncRaf) cancelAnimationFrame(syncRaf);
      syncRaf = requestAnimationFrame(() => {
        syncRaf = 0;
        sync();
      });
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', scheduleSync, { passive: true });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('fullscreenchange', scheduleSync);
    }

    let alive = true;
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (alive) sync();
      });
    }

    return () => {
      alive = false;
      if (syncRaf && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(syncRaf);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', scheduleSync);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('fullscreenchange', scheduleSync);
      }
      ro?.disconnect();
      ab.dispose();
      activeBody.current = null;
      list.removeAttribute('data-live');
    };
  }, [itemsSig]);

  useIsoLayoutEffect(() => {
    activeBody.current?.setIndex(activeIdx, true);
  }, [activeIdx]);

  // Re-measure active pill position when groups open/close or sidebar switches rail <-> expanded
  useIsoLayoutEffect(() => {
    const ab = activeBody.current;
    if (!ab) return;
    ab.syncLayout(activeIdxRef.current);
    if (typeof requestAnimationFrame !== 'function') return;
    const raf = requestAnimationFrame(() => {
      activeBody.current?.syncLayout(activeIdxRef.current);
    });
    return () => cancelAnimationFrame(raf);
  }, [collapsedSig, visualOpen]);

  useIsoLayoutEffect(() => {
    body.current?.setOpen(visualOpen);
  }, [visualOpen]);

  // Keyboard accessibility: Escape unpins if pinned or dismisses an active hover overlay.
  useEffect(() => {
    if (!pinned && !hoverOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearTimeout(hoverTimer.current);
        ignoreHoverUntilLeave.current = true;
        setHoverOpen(false);
        if (pinnedRef.current) {
          setPinned(false);
          if (root.current?.contains(document.activeElement)) edge.current?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [pinned, hoverOpen, setPinned]);

  useEffect(() => {
    if (!holdOpen && !pointerInsideRef.current && hoverOpenRef.current) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = setTimeout(() => {
        if (!holdOpenRef.current && !pointerInsideRef.current) {
          setHoverOpen(false);
        }
      }, HOVER_LEAVE_MS);
    }
  }, [holdOpen]);

  useEffect(() => {
    if (!shellCtx?.focusMode) return;
    clearTimeout(hoverTimer.current);
    setHoverOpen(false);
  }, [shellCtx?.focusMode]);

  const isHoverBlockedByGuide = () =>
    typeof document !== 'undefined' &&
    document.documentElement.hasAttribute('data-guide-block-sb-hover');

  const canHoverDesktop = (pointerType?: string) => {
    if (shellCtx?.focusMode) return false;
    if (expandOn !== 'hover' || pointerType === 'touch') return false;
    if (isHoverBlockedByGuide()) return false;
    if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth < 1024) return false;
    return true;
  };

  const handlePointerEnter = (e: React.PointerEvent<HTMLElement>) => {
    pointerInsideRef.current = true;
    if (!canHoverDesktop(e.pointerType)) return;
    clearTimeout(hoverTimer.current);
    if (pinnedRef.current || ignoreHoverUntilLeave.current) return;
    hoverTimer.current = setTimeout(() => {
      if (
        !pinnedRef.current &&
        !ignoreHoverUntilLeave.current &&
        !shellCtx?.focusMode &&
        !isHoverBlockedByGuide()
      ) {
        setHoverOpen(true);
      }
    }, HOVER_ENTER_MS);
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch') return;
    pointerInsideRef.current = false;
    clearTimeout(hoverTimer.current);
    ignoreHoverUntilLeave.current = false;
    if (!hoverOpenRef.current || holdOpenRef.current) return;
    hoverTimer.current = setTimeout(() => {
      if (!holdOpenRef.current && !pointerInsideRef.current) {
        setHoverOpen(false);
      }
    }, HOVER_LEAVE_MS);
  };

  const togglePin = useCallback(() => {
    clearTimeout(hoverTimer.current);
    if (pinnedRef.current) {
      // Collapse while cursor may still be inside the sidebar: suppress hover re-open until pointer leaves.
      ignoreHoverUntilLeave.current = true;
      setHoverOpen(false);
      setPinned(false);
    } else {
      ignoreHoverUntilLeave.current = false;
      setHoverOpen(false);
      setPinned(true);
    }
  }, [setPinned]);

  const handleBrandClick = () => {
    if (onBrandClick) {
      onBrandClick();
    } else {
      togglePin();
    }
  };

  const lastTargetBtn = useRef<HTMLButtonElement | null>(null);

  const handleListPointer = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const target = e.target as HTMLElement;
    const btn = target.closest('button[data-id]') as HTMLButtonElement | null;
    if (!btn || !listRef.current) {
      if (lastTargetBtn.current) {
        lastTargetBtn.current = null;
        hoverBody.current?.setHover(null);
      }
      return;
    }
    if (btn === lastTargetBtn.current) return;
    lastTargetBtn.current = btn;
    hoverBody.current?.setHover(measureRowInList(listRef.current, btn));
    const itemId = btn.getAttribute('data-id');
    if (itemId) onItemHover?.(itemId);
  };

  const onListPointerLeave = (e: React.PointerEvent) => {
    const related = e.relatedTarget;
    if (listRef.current && related instanceof Node && listRef.current.contains(related)) return;
    lastTargetBtn.current = null;
    hoverBody.current?.setHover(null);
  };

  const handleGroupTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (e.propertyName === 'grid-template-rows') {
      activeBody.current?.syncLayout(activeIdxRef.current);
    }
  };

  const renderNavItem = (item: SidebarItem, index: number, hiddenByGroup: boolean) => {
    const hasBadge = typeof item.badge === 'number' && item.badge > 0;
    return (
      <li key={item.id} className={s.navLi}>
        <button
          ref={(el) => {
            itemRefs.current[index] = el;
          }}
          type="button"
          data-id={item.id}
          data-guide-nav={item.id}
          data-mission-pending={item.missionPending ? 'true' : undefined}
          data-sound="select"
          className={s.item}
          aria-current={item.id === activeId ? 'page' : undefined}
          aria-label={item.label}
          tabIndex={hiddenByGroup ? -1 : undefined}
          title={visualOpen ? undefined : item.label}
          style={{ ['--i' as string]: index + 1 } as CSSProperties}
          onPointerDown={() => {
            onItemHover?.(item.id);
          }}
          onClick={() => {
            hoverBody.current?.setHover(null);
            activeBody.current?.setIndex(index, true);
            onSelect?.(item.id);
          }}
        >
          <span className={s.ico}>
            {item.icon}
            {item.missionPending ? <span className={s.missionDot} aria-hidden="true" /> : null}
          </span>
          <span className={s.lab} aria-hidden="true">{item.label}</span>
          {hasBadge ? <span className={s.badge}>{item.badge}</span> : null}
        </button>
      </li>
    );
  };

  return (
    <nav
      ref={root}
      aria-label={label}
      data-sb-root="true"
      data-guide-target="sidebar-rail"
      data-open={visualOpen ? '' : undefined}
      data-overlay={isOverlay ? '' : undefined}
      className={cx(s.root, className)}
      style={style}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <div className={s.panel} data-sb-panel="true">
        <div className={s.panelBg} aria-hidden="true">
          <span className={s.panelShadow} />
          <span className={s.panelCapL} data-sq-cap="sidebar-l" />
          <span className={s.panelMid} />
          <span className={s.panelCapR} data-sq-cap="sidebar-r" />
        </div>

        <div className={s.brandRow}>
          {brand ? (
            <button
              type="button"
              className={s.brand}
              onClick={handleBrandClick}
              title={brand.title}
              aria-label={pinned ? `${brand.title} — Collapse sidebar` : `${brand.title} — Expand sidebar`}
            >
              <span className={s.brandMark}>{brand.mark}</span>
              <span className={s.brandWordmark} aria-hidden="true">
                {brand.wordmark ?? brand.title}
              </span>
            </button>
          ) : (
            <div className={s.brand} />
          )}
        </div>

        <ul
          ref={listRef}
          data-sb-list="true"
          data-no-rubber-band="true"
          className={s.list}
          onPointerOver={handleListPointer}
          onPointerMove={handleListPointer}
          onPointerLeave={onListPointerLeave}
        >
          <span ref={magneticHlRef} className={s.magneticHl} aria-hidden="true">
            <span className={s.pillCapL} data-sq-cap="pill-l" />
            <span className={s.pillMid} />
            <span className={s.pillCapR} data-sq-cap="pill-r" />
          </span>
          <span ref={activeBlobRef} className={s.activeBlob} aria-hidden="true">
            <span className={s.pillCapL} data-sq-cap="pill-l" />
            <span className={s.pillMid} />
            <span className={s.pillCapR} data-sq-cap="pill-r" />
          </span>

          {sections.map((section) => {
            if (!section.groupId || !section.groupLabel) {
              return section.entries.map(({ item, index }) => renderNavItem(item, index, false));
            }
            const isGroupExpanded = !collapsedSet.has(section.groupId);
            const hiddenByGroup = visualOpen && !isGroupExpanded;
            const panelId = `sb-group-panel-${section.groupId}`;
            const hasActiveInGroup = section.entries.some(({ item }) => item.id === activeId);
            const hasMissionInGroup = section.entries.some(({ item }) => Boolean(item.missionPending));

            return (
              <li
                key={section.key}
                className={s.groupSection}
                data-sb-group={section.groupId}
                data-expanded={isGroupExpanded ? 'true' : 'false'}
              >
                <button
                  type="button"
                  className={s.groupToggle}
                  aria-expanded={isGroupExpanded}
                  aria-controls={panelId}
                  tabIndex={visualOpen ? undefined : -1}
                  onClick={() => handleToggleGroup(section.groupId!)}
                >
                  <span className={s.groupLabel}>{section.groupLabel}</span>
                  <span className={s.groupMeta} aria-hidden="true">
                    {!isGroupExpanded && (hasActiveInGroup || hasMissionInGroup) ? (
                      <span
                        className={cx(s.groupDot, hasActiveInGroup && s.groupDotActive)}
                      />
                    ) : null}
                    <ChevronDown size={14} strokeWidth={2} className={s.groupChevron} />
                  </span>
                </button>
                <div
                  id={panelId}
                  data-open={isGroupExpanded ? 'true' : 'false'}
                  aria-hidden={hiddenByGroup ? true : undefined}
                  className={s.groupPanel}
                  onTransitionEnd={handleGroupTransitionEnd}
                >
                  <div className={s.groupInner}>
                    <ul className={s.groupList}>
                      {section.entries.map(({ item, index }) =>
                        renderNavItem(item, index, hiddenByGroup)
                      )}
                    </ul>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        {footer ? (
          <div className={s.footer}>
            <div className={s.footerDivider} aria-hidden="true">
              <span className={s.footerDividerLine} />
            </div>
            <div className={s.footerInner}>{footer}</div>
          </div>
        ) : null}
      </div>
      <button
        ref={edge}
        type="button"
        data-guide-target="sidebar-pin-toggle"
        className={s.edge}
        aria-expanded={pinned}
        aria-label={pinned ? 'Collapse sidebar' : 'Expand sidebar'}
        onClick={togglePin}
      >
        <Chevron />
      </button>
    </nav>
  );
}

/**
 * React.memo wrapper: since the pill, hover, and open/close animations are all driven
 * by direct DOM writes (spring engine), AtriumSidebar does not need to re-render on
 * every navigation. Only re-render when items list or open state actually changes.
 */
export const Sidebar = memo(SidebarInner);
