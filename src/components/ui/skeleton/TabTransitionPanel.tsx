import React, { useLayoutEffect, useRef, useState } from 'react';

export interface TabTransitionPanelProps {
  /** True during the Frame-0..animation-settle flight window */
  isSwitching: boolean;
  /** Optional external async loading signal */
  isLoading?: boolean;
  /** Layout-matched structural skeleton matching the destination tab */
  skeleton: React.ReactNode;
  /** Real tab content rendered once animation lands */
  children: React.ReactNode;
  /** Key representing the settled tab for subtle opacity reveal */
  revealKey?: string;
  /** Surface context: standard workspace or dark #0A0A0A Binder sheet */
  surface?: 'default' | 'binder';
  className?: string;
}

/**
 * Unifies Frame-0 animation-synced skeletons, async loading states, and React.Suspense
 * behind a single boundary so tab transitions never drop physics frames, double-flash,
 * or collapse container height and jump scroll position upward.
 */
export const TabTransitionPanel: React.FC<TabTransitionPanelProps> = ({
  isSwitching,
  isLoading = false,
  skeleton,
  children,
  revealKey,
  surface = 'default',
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastHeightRef = useRef<number>(0);
  const [lockedMinHeight, setLockedMinHeight] = useState<number | undefined>(undefined);
  const showSkeleton = isSwitching || isLoading;

  useLayoutEffect(() => {
    if (showSkeleton) {
      if (lastHeightRef.current > 0) {
        setLockedMinHeight(lastHeightRef.current);
      }
      return;
    }
    setLockedMinHeight(undefined);
    const el = containerRef.current;
    if (el) {
      lastHeightRef.current = el.getBoundingClientRect().height;
    }
  }, [showSkeleton, revealKey]);

  useLayoutEffect(() => {
    if (showSkeleton) return;
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) lastHeightRef.current = h;
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [showSkeleton, revealKey]);

  if (showSkeleton) {
    return (
      <div
        className={`atr-tab-panel ${surface === 'binder' ? 'w-full' : ''} ${className}`.trim()}
        data-tab-switching="true"
        style={lockedMinHeight ? { minHeight: `${Math.round(lockedMinHeight)}px` } : undefined}
      >
        {skeleton}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      key={revealKey}
      className={`atr-tab-panel atr-tab-reveal ${className}`.trim()}
    >
      <React.Suspense fallback={skeleton}>{children}</React.Suspense>
    </div>
  );
};
