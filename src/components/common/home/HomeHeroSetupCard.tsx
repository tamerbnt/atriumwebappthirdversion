import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Spring, ZETA } from '../../../atrium/motion/spring';
import { motion } from '../../../atrium/motion/env';
import {
  atriumActions,
  openSettingsTabAction,
  shallowEqualObjects,
  useAtriumSelector,
} from '../../../services/store';
import type { BusinessCategory, HomeSetupProgress, HomeSetupStep } from '../../../types/index';
import { useTranslation } from '../../../utils/useTranslation';
import { checkReducedMotion } from '../../ui/kinetic/kineticMotion';
import { getHomeStrings, l3 } from './homeLocalization';

export type SetupCardMode = 'setup_steps' | 'celebration' | 'priority_fallback';

export interface HomeHeroSetupCardProps {
  category: BusinessCategory;
  progress: HomeSetupProgress;
  onStepAction?: (stepId: string) => boolean | void;
  className?: string;
}

const AUTO_SWIPE_INTERVAL_MS = 6000;
const SWIPE_COMMIT_PX = 42;
const SLIDE_DISTANCE_PX = 44;

function splitAccentHeadline(title: string): { prefix: string; accent: string } {
  const cleaned = title.trim();
  if (!cleaned) return { prefix: '', accent: '' };
  const parts = cleaned.split(/\s+/);
  if (parts.length <= 1) {
    return { prefix: '', accent: cleaned };
  }
  return {
    prefix: parts.slice(0, -1).join(' '),
    accent: parts[parts.length - 1],
  };
}

function resolveInitialStepIndex(steps: HomeSetupStep[]): number {
  if (!steps.length) return 0;
  const firstPending = steps.findIndex((s) => !s.completed);
  return firstPending >= 0 ? firstPending : 0;
}

export const HomeHeroSetupCard: React.FC<HomeHeroSetupCardProps> = ({
  category,
  progress,
  onStepAction,
  className = '',
}) => {
  const { language, isRtl } = useTranslation();
  const strings = getHomeStrings(language);

  const {
    businessId,
    branchId,
    motionTier,
    networkMode,
  } = useAtriumSelector(
    (s) => ({
      businessId: s.currentBusinessId || '',
      branchId: s.currentBranchId || '',
      motionTier: s.motionTier || 'full',
      networkMode: s.networkMode || 'online',
    }),
    shallowEqualObjects
  );

  const steps = progress.steps || [];

  const mode: SetupCardMode =
    progress.isComplete && progress.isDismissed
      ? 'priority_fallback'
      : progress.isComplete || steps.length === 0
      ? 'celebration'
      : 'setup_steps';

  const scopeKey = `${businessId}:${branchId}:${category}:${steps.length}`;
  const prevScopeRef = useRef<string>(scopeKey);

  const [activeIndex, setActiveIndex] = useState<number>(() =>
    resolveInitialStepIndex(steps)
  );
  const [exitingState, setExitingState] = useState<{
    step: HomeSetupStep;
    index: number;
    dir: -1 | 1;
    key: number;
  } | null>(null);
  const [resetEpoch, setResetEpoch] = useState(0);

  // Auto-advance & idle states
  const [isHovered, setIsHovered] = useState(false);
  const [isFocusedInside, setIsFocusedInside] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isInViewport, setIsInViewport] = useState(true);
  const [isDocumentHidden, setIsDocumentHidden] = useState(
    () => typeof document !== 'undefined' && Boolean(document.hidden)
  );

  const rootRef = useRef<HTMLDivElement | null>(null);
  const incomingRef = useRef<HTMLDivElement | null>(null);
  const exitingRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const transitionSeqRef = useRef(0);
  const activeSlideDirRef = useRef<-1 | 1>(1);
  const prevActiveCompletedRef = useRef<boolean | null>(null);

  const safeIndex = steps.length > 0 ? Math.min(activeIndex, steps.length - 1) : 0;
  const activeStep = steps[safeIndex];

  const isReducedMotion = useCallback(() => {
    const domOff =
      typeof document !== 'undefined' &&
      document.documentElement.getAttribute('data-atr-motion') === 'off';
    return domOff || motionTier === 'off' || motion.reduced || checkReducedMotion();
  }, [motionTier]);

  const cancelSlideRaf = useCallback(() => {
    if (rafRef.current !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  // Reset active step to first incomplete when business/branch/category/step-count changes
  useEffect(() => {
    if (prevScopeRef.current !== scopeKey) {
      prevScopeRef.current = scopeKey;
      cancelSlideRaf();
      setExitingState(null);
      setActiveIndex(resolveInitialStepIndex(steps));
      setResetEpoch((n) => n + 1);
      prevActiveCompletedRef.current = null;
    }
  }, [scopeKey, steps, cancelSlideRaf]);

  const goToStep = useCallback(
    (targetIdx: number, visualDir: -1 | 1, manual = true) => {
      if (steps.length <= 1 || mode !== 'setup_steps') return;
      const normalized = ((targetIdx % steps.length) + steps.length) % steps.length;
      if (normalized === safeIndex) return;

      const currentStep = steps[safeIndex];
      activeSlideDirRef.current = visualDir;
      if (currentStep && !isReducedMotion()) {
        transitionSeqRef.current += 1;
        setExitingState({
          step: currentStep,
          index: safeIndex,
          dir: visualDir,
          key: transitionSeqRef.current,
        });
      } else {
        setExitingState(null);
      }

      setActiveIndex(normalized);
      if (manual) {
        setResetEpoch((n) => n + 1);
      }
    },
    [steps, mode, safeIndex, isReducedMotion]
  );

  // If currently focused step transitions from incomplete -> complete live, advance smoothly
  useEffect(() => {
    if (mode !== 'setup_steps' || !activeStep) {
      prevActiveCompletedRef.current = null;
      return;
    }
    const wasCompleted = prevActiveCompletedRef.current;
    prevActiveCompletedRef.current = activeStep.completed;
    if (wasCompleted === false && activeStep.completed && steps.length > 1) {
      const nextPending = steps.findIndex((s, i) => i !== safeIndex && !s.completed);
      if (nextPending >= 0) {
        goToStep(nextPending, isRtl ? -1 : 1, false);
      }
    }
  }, [activeStep, mode, steps, safeIndex, goToStep, isRtl]);

  // Run GPU-composited Atrium Spring cross-slide when step changes
  useEffect(() => {
    const incomingEl = incomingRef.current;
    if (!incomingEl) return;

    if (!exitingState || isReducedMotion()) {
      cancelSlideRaf();
      incomingEl.style.transform = 'translate3d(0px, 0px, 0px)';
      incomingEl.style.opacity = '1';
      if (exitingState) {
        setExitingState(null);
      }
      return;
    }

    cancelSlideRaf();
    const spring = new Spring(0, 260, ZETA);
    spring.t = 1;
    const dir = activeSlideDirRef.current;
    let lastTime = performance.now();

    const applyProgress = (val: number) => {
      const p = Math.max(0, Math.min(1.08, val));
      const pOp = Math.max(0, Math.min(1, val));
      const inX = (1 - p) * SLIDE_DISTANCE_PX * dir;
      incomingEl.style.transform = `translate3d(${inX.toFixed(2)}px, 0px, 0px)`;
      incomingEl.style.opacity = String(pOp.toFixed(3));

      const exitEl = exitingRef.current;
      if (exitEl) {
        const outX = -p * SLIDE_DISTANCE_PX * dir;
        const outOp = Math.max(0, 1 - pOp * 1.2);
        exitEl.style.transform = `translate3d(${outX.toFixed(2)}px, 0px, 0px)`;
        exitEl.style.opacity = String(outOp.toFixed(3));
      }
    };

    applyProgress(0);

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      spring.step(dt);
      applyProgress(spring.x);

      if (spring.calm(0.004, 0.02)) {
        incomingEl.style.transform = 'translate3d(0px, 0px, 0px)';
        incomingEl.style.opacity = '1';
        rafRef.current = null;
        setExitingState(null);
      } else {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
    return cancelSlideRaf;
  }, [safeIndex, exitingState, isReducedMotion, cancelSlideRaf]);

  // Viewport & tab visibility tracking to pause background work cleanly
  useEffect(() => {
    const node = rootRef.current;
    let observer: IntersectionObserver | null = null;
    if (node && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            setIsInViewport(entry.isIntersecting);
          }
        },
        { threshold: 0.1 }
      );
      observer.observe(node);
    }

    const handleVisibility = () => {
      setIsDocumentHidden(Boolean(document.hidden));
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      observer?.disconnect();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, []);

  const isAutoPaused =
    isHovered ||
    isFocusedInside ||
    isDragging ||
    !isInViewport ||
    isDocumentHidden ||
    isReducedMotion();

  // 6-second auto-swipe interval
  useEffect(() => {
    if (mode !== 'setup_steps' || steps.length <= 1 || isAutoPaused) {
      return;
    }
    const timer = window.setInterval(() => {
      goToStep(safeIndex + 1, isRtl ? -1 : 1, false);
    }, AUTO_SWIPE_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [mode, steps.length, isAutoPaused, safeIndex, goToStep, isRtl, resetEpoch]);

  // Pointer/touch swipe gesture on the stage
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    lastDx: number;
  }>({
    active: false,
    moved: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastDx: 0,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== 'setup_steps' || steps.length <= 1) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, [data-no-drag]')) return;

    dragRef.current = {
      active: true,
      moved: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastDx: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
      d.moved = true;
      setIsDragging(true);
    }
    if (d.moved) {
      d.lastDx = dx;
      if (incomingRef.current && !isReducedMotion()) {
        incomingRef.current.style.transition = 'none';
        incomingRef.current.style.transform = `translate3d(${(dx * 0.35).toFixed(1)}px, 0px, 0px)`;
      }
    }
  };

  const finishPointerDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    const dx = d.moved ? d.lastDx : 0;
    const wasMoved = d.moved;
    d.active = false;
    d.moved = false;
    setIsDragging(false);

    if (!wasMoved) return;

    if (Math.abs(dx) >= SWIPE_COMMIT_PX) {
      const draggedLeft = dx < 0;
      const stepDelta = isRtl ? (draggedLeft ? -1 : 1) : draggedLeft ? 1 : -1;
      const visualDir: -1 | 1 = draggedLeft ? 1 : -1;
      goToStep(safeIndex + stepDelta, visualDir, true);
    } else if (incomingRef.current) {
      incomingRef.current.style.transition = isReducedMotion()
        ? 'none'
        : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)';
      incomingRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  };

  const handleStepClick = (step: HomeSetupStep) => {
    if (onStepAction && onStepAction(step.id) === true) {
      return;
    }
    openSettingsTabAction(step.targetTab, step.targetSection ?? null);
  };

  const handleEdgeNav = (edge: 'left' | 'right') => {
    if (steps.length <= 1) return;
    if (edge === 'left') {
      goToStep(isRtl ? safeIndex + 1 : safeIndex - 1, -1, true);
    } else {
      goToStep(isRtl ? safeIndex - 1 : safeIndex + 1, 1, true);
    }
  };

  if (mode === 'priority_fallback') {
    return null;
  }

  const rootTestProps =
    mode === 'celebration'
      ? { 'data-testid': 'home-setup-banner-complete' }
      : { 'data-testid': 'home-row-setup' };

  const leftButtonIsNext = isRtl;
  const leftLabel = leftButtonIsNext ? strings.setupNextStep : strings.setupPrevStep;
  const rightLabel = leftButtonIsNext ? strings.setupPrevStep : strings.setupNextStep;
  const leftAria = leftButtonIsNext ? strings.setupNextStepAria : strings.setupPrevStepAria;
  const rightAria = leftButtonIsNext ? strings.setupPrevStepAria : strings.setupNextStepAria;

  const celebrationParts = splitAccentHeadline(strings.setupCelebrationHeadline);

  const renderStepSlide = (
    step: HomeSetupStep,
    stepIdx: number,
    isInteractiveSlide: boolean
  ) => {
    const parts = splitAccentHeadline(step.title);
    return (
      <div className="flex flex-col items-start text-start w-full gap-1.5">
        <div className="inline-flex items-baseline gap-2 text-[13px] font-medium tracking-normal normal-case text-[var(--muted)]">
          <span>
            {step.completed ? strings.setupConfiguredBadge : strings.setupActionNeededBadge}
          </span>
          <span aria-hidden="true" className="text-[var(--text-3)] opacity-60">
            ·
          </span>
          <span className="tabular-nums text-[var(--muted)]">
            {stepIdx + 1}/{steps.length}
          </span>
        </div>

        <h3
          style={{ textWrap: 'balance' }}
          className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[clamp(1.375rem,1.9vw,1.625rem)] font-semibold leading-[1.18] rtl:leading-[1.28] tracking-[-0.02em] normal-case text-[var(--ink)]"
        >
          {parts.prefix ? <span>{parts.prefix} </span> : null}
          <span>{parts.accent}</span>
        </h3>

        <p className="text-[14px] leading-[1.48] text-[var(--muted)] max-w-[44ch] line-clamp-2">
          {step.description}
        </p>

        <div className="mt-1.5 flex items-center justify-start">
          <button
            type="button"
            data-no-liquid="true"
            data-no-drag="true"
            data-sound="select"
            tabIndex={isInteractiveSlide ? 0 : -1}
            aria-hidden={!isInteractiveSlide}
            data-testid={isInteractiveSlide ? `home-setup-step-${step.id}` : undefined}
            onClick={isInteractiveSlide ? () => handleStepClick(step) : undefined}
            className="atr-setup-cta rounded-full font-semibold inline-flex items-center justify-center cursor-pointer min-h-[38px] px-[18px] py-1.5 text-[13.5px] sm:text-[14px] tracking-[-0.005em] focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
          >
            {step.actionLabel}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      ref={rootRef}
      role="region"
      aria-label={strings.setupCarouselAria}
      data-guide-target="home-setup-pod"
      data-no-edge-nav="true"
      data-sq="panel"
      data-sq-border="solid"
      {...rootTestProps}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocusedInside(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsFocusedInside(false);
        }
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPointerDrag}
      onPointerCancel={finishPointerDrag}
      className={`atr-setup-card relative h-full min-h-[220px] rounded-[var(--r-panel,24px)] sq-elev-card bg-[var(--card)] [--sq-stroke:var(--sq-stroke-card)] p-4 sm:p-5 overflow-hidden flex flex-col justify-between gap-3 text-[var(--ink)] text-start select-none touch-pan-y ${className}`}
    >
      {networkMode === 'force_skeleton' ? (
        <div className="relative z-10 flex-1 flex flex-col justify-between gap-4 animate-pulse">
          <div className="flex items-center justify-between gap-3">
            <div className="h-4 w-24 rounded bg-[var(--line)]" />
            <div className="flex items-center gap-1.5">
              {Array.from({ length: Math.max(1, progress.totalCount || steps.length || 5) }).map((_, i) => (
                <div key={i} className="h-1.5 w-6 rounded-full bg-[var(--line)]" />
              ))}
            </div>
            <div className="h-6 w-20 rounded-full bg-[var(--line)]" />
          </div>
          <div className="my-auto flex flex-col items-start gap-3">
            <div className="h-8 w-52 rounded bg-[var(--line)]" />
            <div className="h-4 w-64 rounded bg-[var(--line)] opacity-70" />
            <div className="mt-2 h-10 w-36 rounded-full bg-[var(--line)]" />
          </div>
          <div className="h-6" />
        </div>
      ) : (
        <>
          {/* Top Metadata Row: Progress Fraction · Step Segments · Text Settings Action */}
          <div className="relative z-20 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2 shrink-0 whitespace-nowrap text-[13px] font-medium tracking-normal normal-case text-[var(--muted)] tabular-nums">
              <span className="text-[var(--ink)]">
                {progress.completedCount}/{progress.totalCount}
              </span>
              <span aria-hidden="true" className="text-[var(--text-3)] opacity-60">
                ·
              </span>
              <span>{progress.percent}%</span>
            </div>

            {mode === 'setup_steps' && steps.length > 0 && (
              <div
                role="tablist"
                aria-label={strings.setupPodTitle}
                className="order-3 basis-full sm:order-none sm:basis-auto flex items-center justify-start sm:justify-center"
              >
                {steps.map((step, idx) => {
                  const isCurrent = idx === safeIndex;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      aria-label={`${idx + 1}. ${step.title}`}
                      data-no-liquid="true"
                      data-no-drag="true"
                      onClick={() => {
                        const dir: -1 | 1 =
                          idx > safeIndex
                            ? isRtl
                              ? -1
                              : 1
                            : isRtl
                            ? 1
                            : -1;
                        goToStep(idx, dir, true);
                      }}
                      className="min-h-[28px] px-1 flex items-center justify-center cursor-pointer group/seg focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2 rounded"
                    >
                      <span
                        className="block h-[3px] rounded-full transition-all duration-200 group-hover/seg:opacity-100"
                        style={{
                          width: isCurrent ? '24px' : '14px',
                          backgroundColor: isCurrent
                            ? 'var(--ink)'
                            : step.completed
                            ? 'var(--muted)'
                            : 'var(--line)',
                          opacity: isCurrent ? 1 : step.completed ? 0.72 : 1,
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              data-no-liquid="true"
              data-no-drag="true"
              aria-label={strings.setupSettingsAria}
              title={strings.setupEditInSettings}
              onClick={() => openSettingsTabAction('business_fiscal')}
              className="atr-setup-ghost rounded-full font-medium whitespace-nowrap flex items-center justify-center cursor-pointer shrink-0 h-[32px] px-3 text-[13px] focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
            >
              {l3(language, 'Paramètres', 'Settings', 'الإعدادات')}
            </button>
          </div>

          {/* Main Stage: Flush-Start Step Slide or Celebration */}
          {mode === 'celebration' ? (
            <div className="relative z-10 flex-1 flex flex-col items-start justify-center text-start gap-2.5 my-auto py-1">
              <div className="text-[13px] font-medium tracking-normal normal-case text-[var(--muted)] tabular-nums">
                {progress.completedCount}/{progress.totalCount} · {progress.percent}%
              </div>

              <h3
                style={{ textWrap: 'balance' }}
                className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[clamp(1.5rem,2.4vw,2rem)] font-semibold leading-[1.15] rtl:leading-[1.25] tracking-[-0.025em] normal-case text-[var(--ink)]"
              >
                {celebrationParts.prefix ? (
                  <span>{celebrationParts.prefix} </span>
                ) : null}
                <span>{celebrationParts.accent}</span>
              </h3>

              <p className="text-[14px] leading-[1.5] text-[var(--muted)] max-w-[46ch] line-clamp-2">
                {strings.setupCelebrationSubtitle}
              </p>

              <div className="mt-2 flex flex-wrap items-center justify-start gap-2.5">
                <button
                  type="button"
                  data-no-liquid="true"
                  data-no-drag="true"
                  data-sound="select"
                  onClick={() => openSettingsTabAction('business_fiscal')}
                  className="atr-setup-cta min-h-[40px] px-6 py-2 rounded-full text-[13.5px] font-semibold inline-flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
                >
                  {strings.setupEditInSettings}
                </button>

                <button
                  type="button"
                  data-no-liquid="true"
                  data-no-drag="true"
                  data-testid="home-setup-dismiss-btn"
                  onClick={() => atriumActions.dismissSetupBanner()}
                  className="atr-setup-ghost min-h-[40px] px-4 py-2 rounded-full text-[13px] font-medium inline-flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
                >
                  {strings.setupDismiss}
                </button>
              </div>
            </div>
          ) : (
            <div className="relative z-10 flex-1 flex items-center justify-start overflow-hidden my-auto py-1">
              {exitingState && (
                <div
                  key={`exit-${exitingState.key}`}
                  ref={exitingRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 flex items-center justify-start will-change-transform"
                >
                  {renderStepSlide(exitingState.step, exitingState.index, false)}
                </div>
              )}

              {activeStep && (
                <div
                  ref={incomingRef}
                  className="w-full flex items-center justify-start will-change-transform"
                >
                  {renderStepSlide(activeStep, safeIndex, true)}
                </div>
              )}
            </div>
          )}

          {/* Bottom Step Navigation Strip (matches HomeAnchorCard divider rhythm) */}
          {mode === 'setup_steps' && steps.length > 1 && (
            <div className="relative z-20 pt-2.5 border-t border-[var(--line)] flex items-center justify-between gap-3">
              <span className="text-[13px] text-[var(--muted)] tabular-nums truncate">
                {activeStep?.title}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-no-liquid="true"
                  data-no-drag="true"
                  aria-label={leftAria}
                  onClick={() => handleEdgeNav('left')}
                  className="atr-setup-ghost rounded-full font-medium cursor-pointer h-[32px] px-3 text-[13px] focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
                >
                  {leftLabel}
                </button>
                <button
                  type="button"
                  data-no-liquid="true"
                  data-no-drag="true"
                  aria-label={rightAria}
                  onClick={() => handleEdgeNav('right')}
                  className="atr-setup-ghost rounded-full font-medium cursor-pointer h-[32px] px-3 text-[13px] focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2"
                >
                  {rightLabel}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
