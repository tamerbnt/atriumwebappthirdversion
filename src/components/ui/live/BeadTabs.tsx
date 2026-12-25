import React, {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { BeadTabsController, wakeBeadBody } from './beadPhysics';
import { Motion } from '../../../utils/atriumSprings';
import { playSelectionSound } from '../../../utils/soundEngine';

export interface BeadTabOption {
  value?: string;
  id?: string;
  label?: React.ReactNode;
  icon?: React.ReactNode;
  count?: number | string;
  tooltip?: string;
  disabled?: boolean;
  'aria-label'?: string;
  'data-testid'?: string;
}

export interface BeadTabsProps {
  options: BeadTabOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (val: string) => void;
  onChange?: (val: string) => void;
  variant?: 'default' | 'compact';
  /** Quiet Apple-style horizontal tabs: text-only, hairline baseline, slim 2px ink underline, zero counts hidden. */
  calm?: boolean;
  /** Called when the Bead indicator lands on the active tab (syncs Frame-0 tab skeletons) */
  onTransitionSettle?: (val: string) => void;
  /** Called when hovering or focusing an inactive tab (allows silent chunk prefetching) */
  onTabHover?: (val: string) => void;
  'aria-label'?: string;
  className?: string;
  trackClassName?: string;
  style?: React.CSSProperties;
}

const getOptVal = (o?: BeadTabOption): string => (o ? (o.value ?? o.id ?? '') : '');

export const BeadTabs = React.memo(
  forwardRef<HTMLDivElement, BeadTabsProps>(function BeadTabs(
    {
      options,
      value: controlledValue,
      defaultValue,
      onValueChange,
      onChange,
      variant = 'default',
      calm = false,
      onTransitionSettle,
      onTabHover,
      'aria-label': ariaLabel,
      className = '',
      trackClassName = '',
      style,
    },
    ref
  ) {
    const isControlled = controlledValue !== undefined;
    const firstEnabled = getOptVal(options.find((o) => !o.disabled)) || getOptVal(options[0]);
    const [internalValue, setInternalValue] = useState<string>(
      defaultValue !== undefined ? defaultValue : firstEnabled
    );
    const currentValue = isControlled ? controlledValue : internalValue;

    const selectedIndex = Math.max(
      0,
      options.findIndex((o) => getOptVal(o) === currentValue)
    );

    const rawId = useId();
    const filterId = `atr-bead-goo-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

    const scrollRef = useRef<HTMLDivElement>(null);
    const rowRef = useRef<HTMLDivElement>(null);
    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
    const bdsRef = useRef<SVGPathElement>(null);
    const hvbRef = useRef<SVGPathElement>(null);
    const railRef = useRef<SVGPathElement>(null);
    const filterRef = useRef<SVGFilterElement>(null);
    const calmBarRef = useRef<HTMLSpanElement>(null);
    const calmSettleTimerRef = useRef<number | null>(null);
    const ctrlRef = useRef<BeadTabsController | null>(null);
    const scrubRef = useRef(false);
    const isRtlRef = useRef(false);
    const edgeRafRef = useRef(0);
    const scrollRafRef = useRef(0);

    const indexRef = useRef(selectedIndex);
    indexRef.current = selectedIndex;

    const currentValueRef = useRef(currentValue);
    currentValueRef.current = currentValue;

    const optionsRef = useRef(options);
    optionsRef.current = options;

    const onTransitionSettleRef = useRef(onTransitionSettle);
    onTransitionSettleRef.current = onTransitionSettle;

    const onTabHoverRef = useRef(onTabHover);
    onTabHoverRef.current = onTabHover;

    useImperativeHandle(ref, () => scrollRef.current as HTMLDivElement);


    const refreshRtl = useCallback(() => {
      const el = scrollRef.current;
      if (!el || typeof getComputedStyle !== 'function') return;
      isRtlRef.current = getComputedStyle(el).direction === 'rtl';
    }, []);

    const updateOverflowEdges = useCallback(() => {
      const el = scrollRef.current;
      if (!el) return;
      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 2) {
        if (el.hasAttribute('data-fade-left')) el.removeAttribute('data-fade-left');
        if (el.hasAttribute('data-fade-right')) el.removeAttribute('data-fade-right');
        return;
      }
      const sl = el.scrollLeft;
      let hasLeft = false;
      let hasRight = false;
      if (isRtlRef.current) {
        const abs = Math.abs(sl);
        hasLeft = abs < maxScroll - 2;
        hasRight = abs > 2;
      } else {
        hasLeft = sl > 2;
        hasRight = sl < maxScroll - 2;
      }
      if (hasLeft) {
        if (el.getAttribute('data-fade-left') !== 'true') el.setAttribute('data-fade-left', 'true');
      } else if (el.hasAttribute('data-fade-left')) {
        el.removeAttribute('data-fade-left');
      }
      if (hasRight) {
        if (el.getAttribute('data-fade-right') !== 'true') el.setAttribute('data-fade-right', 'true');
      } else if (el.hasAttribute('data-fade-right')) {
        el.removeAttribute('data-fade-right');
      }
    }, []);

    const scheduleOverflowEdges = useCallback(() => {
      if (edgeRafRef.current) return;
      if (typeof requestAnimationFrame === 'undefined') {
        updateOverflowEdges();
        return;
      }
      edgeRafRef.current = requestAnimationFrame(() => {
        edgeRafRef.current = 0;
        updateOverflowEdges();
      });
    }, [updateOverflowEdges]);

    const scrollActiveIntoView = useCallback((idx: number, smooth: boolean) => {
      if (scrollRafRef.current) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = 0;
      }
      const run = () => {
        scrollRafRef.current = 0;
        const scroller = scrollRef.current;
        const btn = tabRefs.current[idx];
        if (!scroller || !btn) return;
        const cw = scroller.clientWidth;
        const sw = scroller.scrollWidth;
        if (sw <= cw + 2) return;

        const pad = 20;
        let delta = 0;
        const cached = !isRtlRef.current ? ctrlRef.current?.getTabBounds(idx) : null;
        if (cached) {
          const sl = scroller.scrollLeft;
          if (cached[0] < sl + pad) {
            delta = cached[0] - (sl + pad);
          } else if (cached[1] > sl + cw - pad) {
            delta = cached[1] - (sl + cw - pad);
          }
        } else {
          const sRect = scroller.getBoundingClientRect();
          const bRect = btn.getBoundingClientRect();
          if (bRect.left < sRect.left + pad) {
            delta = bRect.left - (sRect.left + pad);
          } else if (bRect.right > sRect.right - pad) {
            delta = bRect.right - (sRect.right - pad);
          }
        }
        if (Math.abs(delta) > 1) {
          scroller.scrollTo({
            left: scroller.scrollLeft + delta,
            behavior: smooth && !Motion.isReduced && !Motion.isInstant ? 'smooth' : 'auto',
          });
        }
      };
      if (typeof requestAnimationFrame === 'undefined' || !smooth) {
        run();
      } else {
        scrollRafRef.current = requestAnimationFrame(run);
      }
    }, []);

    const commitSelect = useCallback(
      (idx: number, focus: boolean) => {
        const opt = optionsRef.current[idx];
        if (!opt || opt.disabled) return;
        const val = getOptVal(opt);
        if (calm) {
          if (calmSettleTimerRef.current !== null) {
            window.clearTimeout(calmSettleTimerRef.current);
            calmSettleTimerRef.current = null;
          }
          if (Motion.isReduced || Motion.isInstant) {
            onTransitionSettleRef.current?.(val);
          } else {
            calmSettleTimerRef.current = window.setTimeout(() => {
              calmSettleTimerRef.current = null;
              onTransitionSettleRef.current?.(val);
            }, 190);
          }
        } else {
          ctrlRef.current?.setIndex(idx, true);
        }
        if (!isControlled) {
          setInternalValue(val);
        }
        if (val !== currentValueRef.current) {
          onValueChange?.(val);
          onChange?.(val);
        }
        if (focus) {
          tabRefs.current[idx]?.focus({ preventScroll: true });
        }
      },
      [calm, isControlled, onChange, onValueChange]
    );

    const optionsLayoutKey = options
      .map((o) => `${getOptVal(o)}_${String(o.label)}_${o.count ?? ''}_${o.icon ? 1 : 0}`)
      .join('|');

    useLayoutEffect(() => {
      if (calm) {
        const bar = calmBarRef.current;
        const row = rowRef.current;
        const activeBtn = tabRefs.current[indexRef.current];
        if (!bar || !row) return;
        refreshRtl();
        const syncCalmBar = (instant: boolean) => {
          const btn = tabRefs.current[indexRef.current];
          if (!btn || !bar) return;
          const x = btn.offsetLeft;
          const w = btn.offsetWidth;
          if (instant || Motion.isReduced || Motion.isInstant) {
            bar.style.transition = 'none';
          } else {
            bar.style.transition = '';
          }
          bar.style.width = `${w}px`;
          bar.style.transform = `translate3d(${x}px, 0, 0)`;
          bar.style.opacity = w > 0 ? '1' : '0';
          if (instant) {
            void bar.offsetWidth;
            bar.style.transition = '';
          }
        };
        syncCalmBar(true);
        updateOverflowEdges();
        scrollActiveIntoView(indexRef.current, false);

        let ro: ResizeObserver | undefined;
        let resizeRaf = 0;
        if (typeof ResizeObserver !== 'undefined') {
          ro = new ResizeObserver(() => {
            if (resizeRaf) return;
            resizeRaf = requestAnimationFrame(() => {
              resizeRaf = 0;
              refreshRtl();
              syncCalmBar(true);
              updateOverflowEdges();
            });
          });
          ro.observe(row);
          if (scrollRef.current) ro.observe(scrollRef.current);
          if (activeBtn) ro.observe(activeBtn);
        }
        return () => {
          ro?.disconnect();
          if (resizeRaf) cancelAnimationFrame(resizeRaf);
          if (calmSettleTimerRef.current !== null) {
            window.clearTimeout(calmSettleTimerRef.current);
            calmSettleTimerRef.current = null;
          }
        };
      }

      const row = rowRef.current;
      const bds = bdsRef.current;
      const hvb = hvbRef.current;
      const rail = railRef.current;
      const filter = filterRef.current;
      if (!row || !bds || !hvb || !rail) return;

      refreshRtl();
      const controller = new BeadTabsController(
        row,
        bds,
        hvb,
        rail,
        filter,
        indexRef.current
      );
      controller.onLand = (landedIdx) => {
        const landedOpt = optionsRef.current[landedIdx];
        if (landedOpt) {
          onTransitionSettleRef.current?.(getOptVal(landedOpt));
        }
      };
      ctrlRef.current = controller;

      const tabEls = tabRefs.current.slice(0, options.length).filter(Boolean) as HTMLButtonElement[];
      controller.bindTabs(tabEls);
      controller.sync();
      updateOverflowEdges();
      scrollActiveIntoView(indexRef.current, false);

      let ro: ResizeObserver | undefined;
      let resizeRaf = 0;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => {
          if (resizeRaf) return;
          resizeRaf = requestAnimationFrame(() => {
            resizeRaf = 0;
            refreshRtl();
            controller.remeasure();
            updateOverflowEdges();
          });
        });
        ro.observe(row);
        if (scrollRef.current) ro.observe(scrollRef.current);
      }

      let io: IntersectionObserver | undefined;
      if (typeof IntersectionObserver !== 'undefined') {
        io = new IntersectionObserver((entries) => {
          for (const e of entries) {
            if (e.target === row) {
              const wasHidden = !controller.vis;
              controller.vis = e.isIntersecting;
              if (controller.vis && wasHidden) {
                controller.remeasure();
                if (!controller.sleep) wakeBeadBody(controller);
              }
            }
          }
        });
        io.observe(row);
      }

      let mounted = true;
      if (
        typeof document !== 'undefined' &&
        document.fonts &&
        document.fonts.status !== 'loaded' &&
        document.fonts.ready
      ) {
        document.fonts.ready.then(() => {
          if (mounted) {
            refreshRtl();
            controller.remeasure();
            updateOverflowEdges();
          }
        });
      }

      return () => {
        mounted = false;
        ro?.disconnect();
        io?.disconnect();
        if (resizeRaf) cancelAnimationFrame(resizeRaf);
        if (edgeRafRef.current) {
          cancelAnimationFrame(edgeRafRef.current);
          edgeRafRef.current = 0;
        }
        if (scrollRafRef.current) {
          cancelAnimationFrame(scrollRafRef.current);
          scrollRafRef.current = 0;
        }
        controller.dispose();
        ctrlRef.current = null;
      };
    }, [calm, options.length, variant, refreshRtl, scrollActiveIntoView, updateOverflowEdges]);

    useLayoutEffect(() => {
      if (calm) {
        const bar = calmBarRef.current;
        const btn = tabRefs.current[indexRef.current];
        if (!bar || !btn) return;
        refreshRtl();
        bar.style.width = `${btn.offsetWidth}px`;
        bar.style.transform = `translate3d(${btn.offsetLeft}px, 0, 0)`;
        bar.style.opacity = btn.offsetWidth > 0 ? '1' : '0';
        updateOverflowEdges();
        return;
      }
      const ctrl = ctrlRef.current;
      if (!ctrl) return;
      refreshRtl();
      const tabEls = tabRefs.current.slice(0, options.length).filter(Boolean) as HTMLButtonElement[];
      ctrl.bindTabs(tabEls);
      ctrl.remeasure();
      updateOverflowEdges();
    }, [calm, optionsLayoutKey, options.length, refreshRtl, updateOverflowEdges]);

    useEffect(() => {
      if (calm) {
        const bar = calmBarRef.current;
        const btn = tabRefs.current[selectedIndex];
        if (bar && btn) {
          bar.style.transition = Motion.isReduced || Motion.isInstant ? 'none' : '';
          bar.style.width = `${btn.offsetWidth}px`;
          bar.style.transform = `translate3d(${btn.offsetLeft}px, 0, 0)`;
          bar.style.opacity = btn.offsetWidth > 0 ? '1' : '0';
        }
        scrollActiveIntoView(selectedIndex, true);
        return;
      }
      const ctrl = ctrlRef.current;
      if (!ctrl) return;
      ctrl.setIndex(selectedIndex, true);
      scrollActiveIntoView(selectedIndex, true);
    }, [calm, selectedIndex, scrollActiveIntoView]);

    // Clean global pointerup/pointercancel teardown for pointer scrubbing
    useEffect(() => {
      const handlePointerEnd = () => {
        scrubRef.current = false;
        ctrlRef.current?.setPress(false);
      };
      window.addEventListener('pointerup', handlePointerEnd);
      window.addEventListener('pointercancel', handlePointerEnd);
      return () => {
        window.removeEventListener('pointerup', handlePointerEnd);
        window.removeEventListener('pointercancel', handlePointerEnd);
      };
    }, []);

    const handleRowPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!scrubRef.current) return;
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const btn = hit?.closest('button.atr-bead-tab') as HTMLButtonElement | null;
      if (!btn) return;
      const idx = tabRefs.current.indexOf(btn);
      if (idx >= 0 && idx < options.length && idx !== indexRef.current && !options[idx]?.disabled) {
        commitSelect(idx, false);
        playSelectionSound();
      }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      const n = options.length;
      if (n === 0) return;

      const isRtl =
        scrollRef.current &&
        typeof getComputedStyle === 'function' &&
        getComputedStyle(scrollRef.current).direction === 'rtl';

      let step = 0;
      let target = -1;

      if (e.key === 'ArrowRight') {
        step = isRtl ? -1 : 1;
      } else if (e.key === 'ArrowLeft') {
        step = isRtl ? 1 : -1;
      } else if (e.key === 'ArrowDown') {
        step = 1;
      } else if (e.key === 'ArrowUp') {
        step = -1;
      } else if (e.key === 'Home') {
        target = 0;
        step = 1;
      } else if (e.key === 'End') {
        target = n - 1;
        step = -1;
      } else {
        return;
      }

      e.preventDefault();
      if (target < 0) {
        target = (indexRef.current + step + n) % n;
      }
      for (let attempts = 0; attempts < n; attempts++) {
        if (!options[target]?.disabled) {
          commitSelect(target, true);
          playSelectionSound();
          return;
        }
        target = (target + step + n) % n;
      }
    };

    return (
      <div
        ref={scrollRef}
        className={['atr-bead-scroll', className].filter(Boolean).join(' ')}
        onScroll={scheduleOverflowEdges}
        style={style}
      >
        <div
          ref={rowRef}
          role="tablist"
          aria-label={ariaLabel}
          data-variant={variant}
          data-calm={calm ? 'true' : undefined}
          className={['atr-bead-tl', trackClassName].filter(Boolean).join(' ')}
          onPointerMove={handleRowPointerMove}
          onKeyDown={handleKeyDown}
        >
          {options.map((opt, idx) => {
            const val = getOptVal(opt);
            const isSelected = idx === selectedIndex;
            const rawCount = opt.count;
            const isZeroCount = rawCount === 0 || rawCount === '0' || rawCount === '';
            const hasCount =
              rawCount !== undefined &&
              rawCount !== null &&
              (!calm || !isZeroCount);
            return (
              <button
                key={val || idx}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                data-no-liquid="true"
                data-testid={opt['data-testid']}
                aria-selected={isSelected}
                aria-label={opt['aria-label']}
                title={opt.tooltip}
                disabled={opt.disabled}
                tabIndex={isSelected ? 0 : -1}
                className="atr-bead-tab"
                onPointerEnter={() => {
                  if (!opt.disabled) {
                    if (!calm) ctrlRef.current?.setHover(idx);
                    onTabHoverRef.current?.(val);
                  }
                }}
                onFocus={() => {
                  if (!opt.disabled) onTabHoverRef.current?.(val);
                }}
                onPointerLeave={() => {
                  if (!calm) ctrlRef.current?.setHover(-1);
                }}
                onPointerDown={() => {
                  if (opt.disabled) return;
                  scrubRef.current = true;
                  if (!calm) ctrlRef.current?.setPress(true);
                }}
                onClick={() => {
                  if (!opt.disabled) commitSelect(idx, false);
                }}
              >
                {!calm && opt.icon && (
                  <span className="atr-bead-ico" aria-hidden="true">
                    {opt.icon}
                  </span>
                )}
                <span className="atr-bead-lab">
                  <span>{opt.label}</span>
                  {hasCount && <span className="atr-bead-count">{rawCount}</span>}
                </span>
              </button>
            );
          })}

          {calm ? (
            <span
              ref={calmBarRef}
              aria-hidden="true"
              className="atr-bead-calm-indicator"
            />
          ) : (
            <svg className="atr-bead-svg" aria-hidden="true">
              <defs>
                <filter
                  ref={filterRef}
                  id={filterId}
                  filterUnits="userSpaceOnUse"
                  x="-16"
                  y="20"
                  width="400"
                  height="32"
                  colorInterpolationFilters="sRGB"
                >
                  <feGaussianBlur in="SourceGraphic" stdDeviation="2.2" result="blur" />
                  <feColorMatrix
                    in="blur"
                    mode="matrix"
                    values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9"
                    result="goo"
                  />
                </filter>
              </defs>
              <path ref={railRef} className="atr-bead-rail" d="M0 0" />
              <g filter={`url(#${filterId})`}>
                <path ref={bdsRef} className="atr-bead-drops" d="M0 0" />
              </g>
              <path ref={hvbRef} className="atr-bead-hover" d="M0 0" opacity="0.42" />
            </svg>
          )}
        </div>
      </div>
    );
  })
);

BeadTabs.displayName = 'BeadTabs';
