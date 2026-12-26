import React from 'react';
import { ArrowUpRight } from 'lucide-react';

export type ScreenLinkHint =
  | string
  | {
      value: string | number;
      label?: string;
    };

export interface ScreenLinkArrowProps {
  size?: 'sm' | 'md';
  active?: boolean;
  className?: string;
}

/**
 * Circular trailing diagonal-arrow badge matching the "Espaces du Club"
 * row links on the home screen. Expects an ancestor with `group/row`
 * (or pass `active` for keyboard-highlighted rows).
 */
export const ScreenLinkArrow: React.FC<ScreenLinkArrowProps> = ({
  size = 'md',
  active = false,
  className = '',
}) => {
  const boxClass = size === 'sm' ? 'w-6 h-6' : 'w-7 h-7';
  const iconSize = size === 'sm' ? 13 : 15;
  const stateClass = active
    ? 'text-[var(--ink)] bg-[var(--card)] border-[var(--line)]'
    : 'text-[var(--text-3)] border-transparent group-hover/row:text-[var(--ink)] group-hover/row:bg-[var(--card)] group-hover/row:border-[var(--line)]';
  const nudgeClass = active
    ? 'translate-x-[1.5px] -translate-y-[1.5px] rtl:scale-x-[-1] rtl:-translate-x-[1.5px]'
    : 'group-hover/row:translate-x-[1.5px] group-hover/row:-translate-y-[1.5px] rtl:scale-x-[-1] rtl:group-hover/row:-translate-x-[1.5px]';

  return (
    <span
      aria-hidden="true"
      className={`${boxClass} shrink-0 rounded-full inline-flex items-center justify-center border transition-all duration-200 ${stateClass} ${className}`}
    >
      <ArrowUpRight
        size={iconSize}
        strokeWidth={2}
        className={`transition-transform duration-200 ease-out ${nudgeClass}`}
      />
    </span>
  );
};

export interface ScreenLinkRowProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  leading?: React.ReactNode;
  hint?: ScreenLinkHint | null;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  size?: 'md' | 'sm';
  hoverMode?: 'bg' | 'blob';
  alignHintMinWidth?: boolean;
  disabled?: boolean;
  role?: React.AriaRole;
  ariaLabel?: string;
  testId?: string;
  dataAtrItem?: boolean;
  dataNoDrag?: boolean;
  tabIndex?: number;
  className?: string;
}

/**
 * Full-width navigation row matching the "Espaces du Club" link design on the
 * home screen. Use `hoverMode="blob"` inside PanelBody dropdowns where the
 * spring hover highlight provides the row background.
 */
export const ScreenLinkRow: React.FC<ScreenLinkRowProps> = ({
  title,
  subtitle,
  leading,
  hint,
  onClick,
  size = 'md',
  hoverMode = 'bg',
  alignHintMinWidth = false,
  disabled = false,
  role,
  ariaLabel,
  testId,
  dataAtrItem = false,
  dataNoDrag = false,
  tabIndex,
  className = '',
}) => {
  const paddingClass =
    size === 'sm'
      ? 'px-3 py-2.5 rounded-[12px]'
      : 'px-4 sm:px-5 py-3';
  const hoverClass =
    hoverMode === 'blob'
      ? 'bg-transparent'
      : 'hover:bg-[var(--hover)] active:bg-[var(--hover)]';
  const focusClass =
    size === 'sm'
      ? 'focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-[-2px]'
      : 'focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2';
  const titleClass =
    size === 'sm'
      ? 't-body font-medium leading-[1.3] text-[var(--ink)] truncate'
      : 't-card font-medium leading-[1.3] tracking-[-0.01em] text-[var(--ink)] truncate';

  return (
    <button
      type="button"
      role={role}
      tabIndex={tabIndex}
      disabled={disabled}
      data-no-liquid="true"
      data-sq={size === 'md' ? 'row' : undefined}
      data-sq-border={size === 'md' ? 'none' : undefined}
      data-atr-item={dataAtrItem ? '' : undefined}
      data-no-drag={dataNoDrag ? 'true' : undefined}
      data-testid={testId}
      aria-label={ariaLabel}
      onClick={onClick}
      className={`group/row relative w-full ${paddingClass} flex items-center justify-between gap-3 text-start ${hoverClass} transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed min-w-0 text-[var(--ink)] ${focusClass} ${className}`}
    >
      <span className="flex items-center gap-2.5 min-w-0 flex-1">
        {leading ? <span className="shrink-0 flex items-center">{leading}</span> : null}
        <span className="min-w-0 flex-1 flex flex-col gap-0.5">
          <span className={titleClass}>{title}</span>
          {subtitle ? (
            <span className="t-label font-normal text-[var(--muted)] truncate tabular-nums">
              {subtitle}
            </span>
          ) : null}
        </span>
      </span>

      <span className="shrink-0 flex items-center gap-2 min-w-0 max-w-[55%] -me-1">
        {hint ? (
          typeof hint === 'string' ? (
            <span
              className={`t-label font-normal tabular-nums leading-none text-[var(--muted)] border-b border-transparent pb-[1px] group-hover/row:text-[var(--ink)] group-hover/row:border-[var(--ink)]/45 transition-colors duration-150 whitespace-nowrap truncate ${
                alignHintMinWidth ? 'min-w-[72px] sm:min-w-[76px] text-end' : ''
              }`}
            >
              {hint}
            </span>
          ) : (
            <span className="inline-flex items-baseline gap-1.5 leading-none border-b border-transparent pb-[1px] group-hover/row:border-[var(--ink)]/45 transition-colors duration-150 whitespace-nowrap">
              <span className="t-label font-medium tabular-nums text-[var(--ink)]/75 group-hover/row:text-[var(--ink)] transition-colors duration-150 text-end">
                {hint.value}
              </span>
              {hint.label ? (
                <span
                  className={`${
                    alignHintMinWidth ? 'min-w-[72px] sm:min-w-[76px] text-start ' : ''
                  }t-label font-normal text-[var(--muted)] group-hover/row:text-[var(--ink)] transition-colors duration-150`}
                >
                  {hint.label}
                </span>
              ) : null}
            </span>
          )
        ) : null}
        <ScreenLinkArrow size={size} />
      </span>
    </button>
  );
};

export interface ScreenLinkInlineProps {
  label: React.ReactNode;
  leading?: React.ReactNode;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  size?: 'sm' | 'md';
  tone?: 'default' | 'muted';
  disabled?: boolean;
  ariaLabel?: string;
  testId?: string;
  dataAtrItem?: boolean;
  tabIndex?: number;
  className?: string;
}

/**
 * Compact inline/footer navigation link carrying the same "Espaces du Club"
 * hover-underline + circular diagonal arrow badge treatment.
 */
export const ScreenLinkInline: React.FC<ScreenLinkInlineProps> = ({
  label,
  leading,
  onClick,
  size = 'sm',
  tone = 'default',
  disabled = false,
  ariaLabel,
  testId,
  dataAtrItem = false,
  tabIndex,
  className = '',
}) => {
  const textTone =
    tone === 'muted'
      ? 'text-[var(--muted)] group-hover/row:text-[var(--ink)]'
      : 'text-[var(--ink)]';
  const textClass =
    size === 'md'
      ? 't-card font-medium leading-[1.3]'
      : 't-label font-medium leading-none';

  return (
    <button
      type="button"
      tabIndex={tabIndex}
      disabled={disabled}
      data-no-liquid="true"
      data-atr-item={dataAtrItem ? '' : undefined}
      data-testid={testId}
      aria-label={ariaLabel}
      onClick={onClick}
      className={`group/row inline-flex items-center gap-1.5 rounded-full ps-2 pe-0.5 py-0.5 hover:bg-[var(--hover)] active:bg-[var(--hover)] transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-[var(--ink)] focus-visible:outline-offset-2 ${className}`}
    >
      {leading ? (
        <span className={`shrink-0 inline-flex items-center ${textTone} transition-colors duration-150`}>
          {leading}
        </span>
      ) : null}
      <span
        className={`${textClass} ${textTone} border-b border-transparent pb-[1px] group-hover/row:border-[var(--ink)]/45 transition-colors duration-150`}
      >
        {label}
      </span>
      <ScreenLinkArrow size={size} />
    </button>
  );
};
