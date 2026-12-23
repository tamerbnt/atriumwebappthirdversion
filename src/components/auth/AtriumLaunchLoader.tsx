import React, { useEffect, useMemo, useState } from 'react';
import type { SupportedLanguage } from '../../types/index';
import {
  BRAND_COLORS,
  MARK_DIAMOND,
  MARK_PETALS,
} from '../../atrium/components/Logo/atriumBrandData';

export interface AtriumLaunchLoaderProps {
  isOpen: boolean;
  language: SupportedLanguage;
  workspaceName?: string;
  categoryTitle?: string;
  variant?: 'dark' | 'light';
}

const PETAL_VECTORS: ReadonlyArray<{
  px: number;
  py: number;
  radialDeg: number;
}> = [
  { px: 24, py: -24, radialDeg: -45 }, // top-right
  { px: 24, py: 24, radialDeg: 45 }, // bottom-right
  { px: -24, py: 24, radialDeg: 135 }, // bottom-left
  { px: -24, py: -24, radialDeg: -135 }, // top-left
];

const SWEEP_DURATION_MS = 1800;
const PETAL_STAGGER_MS = 300;
const SWEEP_BASE_DELAY_MS = 220;

export const AtriumLaunchLoader: React.FC<AtriumLaunchLoaderProps> = ({
  isOpen,
  language,
  workspaceName,
  categoryTitle,
  variant = 'light',
}) => {
  const isLight = variant === 'light';
  const isAr = language === 'ar';
  const isFr = language === 'fr';
  const [isTabHidden, setIsTabHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.hidden) : false
  );
  const [captionIndex, setCaptionIndex] = useState(0);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const handleVisibility = () => setIsTabHidden(Boolean(document.hidden));
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setCaptionIndex(0);
      return;
    }
    if (isTabHidden) return;
    const timer = window.setInterval(() => {
      setCaptionIndex((prev) => (prev + 1) % 3);
    }, 900);
    return () => window.clearInterval(timer);
  }, [isOpen, isTabHidden]);

  const captions = useMemo(() => {
    const targetName = (workspaceName || categoryTitle || '').trim();
    if (isAr) {
      return [
        targetName
          ? `تجهيز وحدات وأدوار «${targetName}»`
          : 'تجهيز وحدات وأدوار مساحتك',
        'تحضير الدليل التفاعلي وشاشات العمل',
        'تنسيق بيئة التشغيل للدخول الفوري',
      ];
    }
    if (isFr) {
      return [
        targetName
          ? `Calibration des modules de « ${targetName} »`
          : 'Calibration des modules de votre secteur',
        'Préchargement du guide interactif et des vues',
        'Finalisation de votre espace de travail',
      ];
    }
    return [
      targetName
        ? `Calibrating modules for ${targetName}`
        : 'Calibrating your vertical modules',
      'Warming interactive guide & workspace views',
      'Finalizing your ready-to-launch environment',
    ];
  }, [isAr, isFr, workspaceName, categoryTitle]);

  if (!isOpen) return null;

  const heading = isAr
    ? 'جارٍ تحضير مساحتك...'
    : isFr
    ? 'Nous préparons votre espace...'
    : "We're preparing your space...";

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={heading}
      data-testid="atrium-launch-loader"
      data-paused={isTabHidden ? 'true' : 'false'}
      dir={isAr ? 'rtl' : 'ltr'}
      className="atr-loader-overlay fixed inset-0 z-[9985] flex flex-col items-center justify-center px-6 text-center select-none"
      style={
        {
          backgroundColor: isLight ? '#FFFFFF' : '#0C0A09',
          backgroundImage: isLight
            ? 'radial-gradient(circle at 50% 44%, rgba(230, 74, 25, 0.08) 0%, rgba(255, 228, 212, 0.24) 30%, rgba(255, 255, 255, 0.99) 68%)'
            : 'radial-gradient(circle at 50% 44%, rgba(207, 90, 46, 0.14) 0%, rgba(46, 13, 5, 0.18) 28%, rgba(12, 10, 9, 0.98) 68%)',
          '--atr-sweep-dur': `${SWEEP_DURATION_MS}ms`,
        } as React.CSSProperties
      }
    >
      {/* 2-Phase Sculptural 4-Petal Atrium Mark with Radial-Aligned Specular Sweeps */}
      <div
        className="relative w-[136px] h-[136px] sm:w-[156px] sm:h-[156px] flex items-center justify-center mb-7"
        aria-hidden="true"
      >
        {/* Synced Ambient Ember Aura (GPU-composited opacity + scale only) */}
        <div
          className="atr-loader-aura absolute -inset-6 rounded-full pointer-events-none"
          style={{
            background: isLight
              ? 'radial-gradient(circle, rgba(230, 74, 25, 0.18) 0%, rgba(255, 150, 102, 0.08) 44%, transparent 72%)'
              : 'radial-gradient(circle, rgba(207, 90, 46, 0.26) 0%, rgba(255, 125, 82, 0.08) 44%, transparent 72%)',
          }}
        />

        <svg
          viewBox="-312.5 -312.5 625 625"
          className="relative z-10 w-full h-full overflow-visible"
          fill="none"
        >
          <defs>
            {MARK_PETALS.map((d, idx) => (
              <clipPath key={`clip-${idx}`} id={`atr-petal-clip-${idx}`}>
                <path d={d} />
              </clipPath>
            ))}

            <linearGradient id="atr-petal-beam-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="22%" stopColor="#FF8252" stopOpacity="0.16" />
              <stop offset="42%" stopColor="#FFC6A0" stopOpacity="0.52" />
              <stop offset="50%" stopColor="#FFF9F4" stopOpacity="0.96" />
              <stop offset="58%" stopColor="#FFC6A0" stopOpacity="0.52" />
              <stop offset="78%" stopColor="#FF8252" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>

            <radialGradient id="atr-petal-ember-grad" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor="#FF9E75" stopOpacity="0.48" />
              <stop offset="55%" stopColor="#CF5A2E" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#CF5A2E" stopOpacity="0" />
            </radialGradient>

            <radialGradient id="atr-diamond-glow-grad" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FF8F63" stopOpacity="0.34" />
              <stop offset="65%" stopColor="#CF5A2E" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#CF5A2E" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Subtle Radial Ember Core Halo */}
          <circle cx="0" cy="0" r="150" fill="url(#atr-diamond-glow-grad)" />

          {/* 4 Petals: Entrance Convergence + Exact Vector-Clipped Radial Sweeps + Bevel Rim */}
          {MARK_PETALS.map((d, idx) => {
            const vec = PETAL_VECTORS[idx];
            const sweepDelay = `${SWEEP_BASE_DELAY_MS + idx * PETAL_STAGGER_MS}ms`;
            return (
              <g
                key={`loader-petal-${idx}`}
                className="atr-loader-petal-assemble"
                style={
                  {
                    '--atr-px': `${vec.px}px`,
                    '--atr-py': `${vec.py}px`,
                    '--atr-asm-delay': `${idx * 55}ms`,
                  } as React.CSSProperties
                }
              >
                <path
                  d={d}
                  fill={isLight ? '#14110F' : '#1C1917'}
                  stroke={isLight ? 'rgba(20, 17, 15, 0.08)' : 'rgba(255, 245, 238, 0.11)'}
                  strokeWidth={3.2}
                  strokeLinejoin="round"
                />

                <g
                  data-testid={`atr-loader-petal-${idx}`}
                  clipPath={`url(#atr-petal-clip-${idx})`}
                >
                  <g transform={`rotate(${vec.radialDeg})`}>
                    <rect
                      x="-20"
                      y="-220"
                      width="460"
                      height="440"
                      fill="url(#atr-petal-ember-grad)"
                      className="atr-loader-wash"
                      style={
                        {
                          '--atr-sweep-dur': `${SWEEP_DURATION_MS}ms`,
                          '--atr-petal-delay': sweepDelay,
                        } as React.CSSProperties
                      }
                    />
                    <rect
                      x="-220"
                      y="-220"
                      width="220"
                      height="440"
                      fill="url(#atr-petal-beam-grad)"
                      className="atr-loader-beam"
                      style={
                        {
                          '--atr-sweep-dur': `${SWEEP_DURATION_MS}ms`,
                          '--atr-petal-delay': sweepDelay,
                        } as React.CSSProperties
                      }
                    />
                  </g>
                </g>

                <path
                  d={d}
                  fill="none"
                  stroke="#FF9E75"
                  strokeWidth={4.2}
                  strokeLinejoin="round"
                  className="atr-loader-rim"
                  style={
                    {
                      '--atr-sweep-dur': `${SWEEP_DURATION_MS}ms`,
                      '--atr-petal-delay': sweepDelay,
                    } as React.CSSProperties
                  }
                />
              </g>
            );
          })}

          {/* Center Core Diamond: Ignition Twist Entrance + Synced Heartbeat */}
          <g className="atr-loader-diamond-wrap">
            <path
              d={MARK_DIAMOND}
              fill={BRAND_COLORS.orange}
              className="atr-loader-diamond"
              style={
                {
                  '--atr-sweep-dur': `${SWEEP_DURATION_MS}ms`,
                } as React.CSSProperties
              }
            />
          </g>
        </svg>
      </div>

      {/* Typography Hierarchy */}
      <div className="flex flex-col items-center gap-2 max-w-[36ch]">
        <h2
          className={`t-dialog sm:text-[26px] font-bold tracking-tight ${
            isLight ? 'text-[#14110F]' : 'text-[#FFF5EE]'
          }`}
        >
          {heading}
        </h2>
        <p
          key={captionIndex}
          className={`atr-tab-reveal t-small sm:text-[14px] font-medium ${
            isLight ? 'text-[#5C4E46]' : 'text-[#D9BEB0]'
          }`}
        >
          {captions[captionIndex]}
        </p>
      </div>
    </div>
  );
};

AtriumLaunchLoader.displayName = 'AtriumLaunchLoader';
