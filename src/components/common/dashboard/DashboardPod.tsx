import React, { useEffect, useId } from 'react';
import { useDashboardLayout } from './DashboardLayoutContext';

export interface DashboardPodProps {
  podId?: string;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  rightControls?: React.ReactNode;
  headerRight?: React.ReactNode;
  headerGuideTarget?: string;
  children: React.ReactNode;
  className?: string;
}

export const DashboardPod: React.FC<DashboardPodProps> = ({
  podId,
  title,
  subtitle: _deprecatedSubtitle,
  icon: _icon,
  badge,
  rightControls,
  headerRight,
  headerGuideTarget,
  children,
  className = '',
}) => {
  const reactId = useId();
  const layout = useDashboardLayout();
  const resolvedId = podId || reactId;
  const registerPod = layout?.registerPod;
  const unregisterPod = layout?.unregisterPod;

  useEffect(() => {
    if (!registerPod || !unregisterPod) return;
    registerPod(resolvedId, title);
    return () => unregisterPod(resolvedId);
  }, [registerPod, unregisterPod, resolvedId, title]);

  if (layout?.isPodHidden(resolvedId)) {
    return null;
  }

  const orderStyle = layout ? { order: layout.getPodOrderIndex(resolvedId) } : undefined;
  const rightSlot = rightControls || headerRight;

  return (
    <section
      data-pod-id={resolvedId}
      style={orderStyle}
      className={`relative bg-transparent p-0 flex flex-col justify-start gap-[var(--s4,16px)] min-w-0 ${className}`}
    >
      <div
        data-guide-target={headerGuideTarget}
        className="flex items-center justify-between gap-[var(--s3,12px)] flex-wrap"
      >
        <div className="flex items-center gap-[var(--s2,8px)] min-w-0 flex-1">
          <div className="min-w-0 flex-1 flex flex-col">
            <div className="flex items-center gap-[var(--s2,8px)] flex-wrap">
              <h2 className="t-pod dark:font-medium text-[var(--ink)]">
                {title}
              </h2>
              {badge}
            </div>
          </div>
        </div>

        {rightSlot && <div className="flex items-center gap-[var(--s2,8px)] shrink-0">{rightSlot}</div>}
      </div>

      <div className="flex-1 flex flex-col gap-[var(--card-gap-canvas,16px)] justify-start min-w-0">
        {children}
      </div>
    </section>
  );
};
