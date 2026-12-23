import React from 'react';
import { ThermalGradientCanvas } from './ThermalGradientCanvas';
import './onboardingBackdrop.css';

/**
 * OnboardingBackdropProps
 * Configuration parameters for the scoped Atrium OnboardingBackdrop component.
 */
export interface OnboardingBackdropProps {
  children: React.ReactNode;
  variant?: 'dark' | 'light';
  stageMode?: 'auth' | 'flow';
  ribPitch?: number; // 12px to 20px (default: 14)
  ribOpacity?: number; // optional opacity override (defaults to 1 so mask & rgba drive depth)
  blur?: number; // 2px to 4px (default: 3)
  className?: string;
  dir?: 'ltr' | 'rtl';
  isLaunching?: boolean;
  customTokens?: {
    base?: string;
    ember?: string;
    terracotta?: string;
    orange?: string;
    hot?: string;
    peach?: string;
  };
}

/**
 * OnboardingBackdrop
 *
 * Scoped Garnet border-hugging WebGL thermal gradient backdrop with OKLab
 * perceptual blending, curl-noise silk flow, and matte-OLED shadow dither.
 */
export const OnboardingBackdrop: React.FC<OnboardingBackdropProps> = ({
  children,
  variant = 'light',
  stageMode = 'auth',
  ribPitch = 14,
  ribOpacity,
  blur = 3,
  className = '',
  dir,
  isLaunching = false,
  customTokens,
}) => {
  const safeRib = Math.min(Math.max(ribPitch, 12), 20);
  const safeBlur = Math.min(Math.max(blur, 2), 4);
  const defaultBase = variant === 'light' ? '#FFFFFF' : '#050203';

  const styleOverrides: React.CSSProperties = {
    '--ob-base': customTokens?.base ?? defaultBase,
    '--ob-rib': `${safeRib}px`,
    '--ob-blur': `${safeBlur}px`,
    ...(ribOpacity !== undefined ? { '--ob-rib-opacity': String(ribOpacity) } : {}),
    ...(customTokens?.ember ? { '--ob-ember': customTokens.ember } : {}),
    ...(customTokens?.terracotta ? { '--ob-terracotta': customTokens.terracotta } : {}),
    ...(customTokens?.orange ? { '--ob-orange': customTokens.orange } : {}),
    ...(customTokens?.hot ? { '--ob-hot': customTokens.hot } : {}),
    ...(customTokens?.peach ? { '--ob-peach': customTokens.peach } : {}),
  } as React.CSSProperties;

  return (
    <div
      className={`onboarding-backdrop onboarding-backdrop--${variant} ${className}`}
      data-pal="default"
      data-theme={variant}
      data-mode={variant}
      data-stage={stageMode}
      data-launching={isLaunching ? 'true' : undefined}
      style={styleOverrides}
      dir={dir}
    >
      <div className="onboarding-layer-base" aria-hidden="true" />
      <ThermalGradientCanvas stageMode={stageMode} variant={variant} dir={dir} />
      <div className="onboarding-layer-veil pointer-events-none" aria-hidden="true" />
      <div className="onboarding-backdrop-content">{children}</div>
    </div>
  );
};
