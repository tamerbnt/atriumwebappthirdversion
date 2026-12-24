import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Check, Copy } from 'lucide-react';
import { clamp, ROW_H, ROW_G, ROW_DH, ROW_B } from './kineticMath';

export interface KineticDetailColumn {
  heading: string;
  primaryText: React.ReactNode;
  secondaryText?: React.ReactNode;
  tertiaryText?: React.ReactNode;
  copyValuePrimary?: string;
  copyValueSecondary?: string;
  copyValueTertiary?: string;
  tertiaryTone?: 'muted' | 'ok' | 'warn' | 'danger';
  emptyText?: string;
}

export interface KineticDetailAction {
  id: string;
  label: string;
  icon?: React.ReactNode;
  isDanger?: boolean;
  isActive?: boolean;
  activeTone?: 'accent' | 'warn';
  disabled?: boolean;
  tooltip?: string;
  onClick: () => void;
}

export interface KineticDetailIslandProps {
  eValue?: number;
  rowWidth?: number;
  rowHeight?: number;
  language?: string;
  column1?: KineticDetailColumn;
  column2?: KineticDetailColumn;
  column3?: KineticDetailColumn;
  overflowFields?: Array<{ label: string; value: React.ReactNode }>;
  notes?: string;
  actions?: KineticDetailAction[];
  detRef?: React.Ref<HTMLDivElement>;
  dcRef?: React.Ref<HTMLDivElement>;
  renderContent?: boolean;
  children?: React.ReactNode;
  className?: string;
}

const DET_CONTROLLED_BASE_STYLE: React.CSSProperties = {
  display: 'none',
  left: 0,
  top: 0,
};

const DC_CONTROLLED_BASE_STYLE: React.CSSProperties = {
  display: 'none',
  top: `${ROW_H + ROW_G}px`,
  height: `${ROW_DH}px`,
};

async function copyTextToClipboard(value: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy
  }
  try {
    if (typeof document === 'undefined') return false;
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

interface CopyableDetailLineProps {
  value: React.ReactNode;
  copyValue?: string;
  language?: string;
  className: string;
}

const CopyableDetailLine: React.FC<CopyableDetailLineProps> = ({
  value,
  copyValue,
  language = 'fr',
  className,
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = useCallback(
    (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      if (!copyValue) return;
      void copyTextToClipboard(copyValue).then((ok) => {
        if (!ok) return;
        setCopied(true);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setCopied(false), 1600);
      });
    },
    [copyValue]
  );

  if (!copyValue) {
    return <div className={`m-0 truncate ${className}`}>{value}</div>;
  }

  const copyLabel =
    language === 'ar'
      ? `نسخ ${copyValue}`
      : language === 'en'
      ? `Copy ${copyValue}`
      : `Copier ${copyValue}`;
  const copiedText =
    language === 'ar' ? 'تم النسخ' : language === 'en' ? 'Copied' : 'Copié';

  return (
    <button
      type="button"
      data-no-liquid="true"
      data-copy-detail="true"
      aria-label={copied ? copiedText : copyLabel}
      title={copied ? copiedText : copyLabel}
      onClick={handleCopy}
      className="group/copy m-0 p-0 -mx-1 px-1 max-w-[calc(100%+8px)] inline-flex items-center gap-1.5 rounded-[6px] bg-transparent border-0 text-start cursor-pointer transition-colors duration-140 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-[var(--pri)]"
    >
      <span className={`truncate ${className}`}>{value}</span>
      {copied ? (
        <span className="inline-flex items-center gap-1 shrink-0 [font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[11.5px] font-medium leading-none text-[var(--ok-fg)]">
          <Check size={12} strokeWidth={2.4} aria-hidden="true" />
          <span>{copiedText}</span>
        </span>
      ) : (
        <Copy
          size={12}
          strokeWidth={1.9}
          aria-hidden="true"
          className="shrink-0 text-[var(--muted)] opacity-0 group-hover/copy:opacity-75 group-focus-visible/copy:opacity-85 transition-opacity duration-140"
        />
      )}
    </button>
  );
};

const TERTIARY_TONE_CLASSES: Record<NonNullable<KineticDetailColumn['tertiaryTone']>, string> = {
  muted: 'text-[var(--muted)] font-normal',
  ok: 'text-[var(--ok-fg)] font-medium',
  warn: 'text-[var(--warn-fg)] font-medium',
  danger: 'text-[var(--danger-fg)] font-medium',
};

const HEADING_CLS =
  "m-0 mb-2.5 [font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[12px] font-medium tracking-[0.01em] leading-[1.3] text-[var(--muted)] truncate";
const PRIMARY_CLS =
  "[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[14px] font-medium tracking-[-0.01em] leading-[1.35] text-[var(--ink)] tabular-nums";
const SECONDARY_CLS =
  "[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13px] font-normal leading-[1.4] text-[var(--ink)]/80 tabular-nums";

export const KineticDetailIsland: React.FC<KineticDetailIslandProps> = React.memo(({
  eValue = 0,
  rowWidth = 1200,
  rowHeight = ROW_H,
  language = 'fr',
  column1,
  column2,
  column3,
  overflowFields,
  notes,
  actions = [],
  detRef,
  dcRef,
  renderContent = true,
  children,
  className = '',
}) => {
  const W = Math.max(ROW_B, rowWidth || 1200);
  const e = clamp(eValue / 100, 0, 1.1);
  const isHidden = e < 0.01;
  const opacity = clamp((e - 0.55) / 0.35, 0, 1);
  const isInteractive = opacity > 0.6;

  const islandLeft = (W - 12 - ROW_B) * (1 - e);
  const islandTop = (rowHeight / 2 - ROW_B / 2) * (1 - e) + (rowHeight + ROW_G) * e;
  const islandWidth = ROW_B + (W - ROW_B) * e;
  const islandHeight = ROW_B + (ROW_DH - ROW_B) * e;
  const islandRadius = 19 - 3 * e;

  const controlledDcStyle = React.useMemo(
    () =>
      rowHeight === ROW_H
        ? DC_CONTROLLED_BASE_STYLE
        : { ...DC_CONTROLLED_BASE_STYLE, top: `${rowHeight + ROW_G}px` },
    [rowHeight]
  );

  const emptyNotesText =
    language === 'ar'
      ? 'لا توجد ملاحظات'
      : language === 'en'
      ? 'No notes'
      : 'Aucune note';

  const col1TertiaryTone = TERTIARY_TONE_CLASSES[column1?.tertiaryTone ?? 'muted'];
  const col2TertiaryTone = TERTIARY_TONE_CLASSES[column2?.tertiaryTone ?? 'muted'];

  return (
    <>
      <div
        ref={detRef}
        className="det absolute bg-[var(--atr-hl)] rounded-[var(--r-card,16px)] box-border z-0 pointer-events-none"
        style={
          detRef
            ? DET_CONTROLLED_BASE_STYLE
            : {
                display: isHidden ? 'none' : 'block',
                left: `${islandLeft}px`,
                top: `${islandTop}px`,
                width: `${islandWidth}px`,
                height: `${islandHeight}px`,
                borderRadius: `${islandRadius}px`,
              }
        }
      />

      <div
        ref={dcRef}
        className={`dc absolute left-0 right-0 z-[2] select-text box-border ${className}`}
        style={
          dcRef
            ? controlledDcStyle
            : {
                display: isHidden ? 'none' : 'grid',
                top: `${rowHeight + ROW_G}px`,
                height: `${ROW_DH}px`,
                opacity,
                pointerEvents: isInteractive ? 'auto' : 'none',
              }
        }
        onClick={(e) => e.stopPropagation()}
        aria-hidden={dcRef ? true : !isInteractive}
      >
        {!renderContent ? null : children ? (
          children
        ) : (
          <>
            {/* Col 1: Contact / Info */}
            <div className="flex flex-col min-w-0 items-start justify-start pt-0.5">
              <h4 className={HEADING_CLS}>
                {column1?.heading || 'Contact'}
              </h4>
              <div className="flex flex-col gap-1 min-w-0 w-full items-start">
                <CopyableDetailLine
                  value={column1?.primaryText ?? '—'}
                  copyValue={column1?.copyValuePrimary}
                  language={language}
                  className={PRIMARY_CLS}
                />
                {column1?.secondaryText && (
                  <CopyableDetailLine
                    value={column1.secondaryText}
                    copyValue={column1.copyValueSecondary}
                    language={language}
                    className={SECONDARY_CLS}
                  />
                )}
                {column1?.tertiaryText && (
                  <CopyableDetailLine
                    value={column1.tertiaryText}
                    copyValue={column1.copyValueTertiary}
                    language={language}
                    className={`[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13px] leading-[1.4] ${col1TertiaryTone}`}
                  />
                )}
              </div>
            </div>

            {/* Col 2: Summary / Balance */}
            <div className="flex flex-col min-w-0 items-start justify-start pt-0.5">
              <h4 className={HEADING_CLS}>
                {column2?.heading || 'Détails'}
              </h4>
              <div className="flex flex-col gap-1 min-w-0 w-full items-start">
                <CopyableDetailLine
                  value={column2?.primaryText ?? '—'}
                  copyValue={column2?.copyValuePrimary}
                  language={language}
                  className={PRIMARY_CLS}
                />
                {column2?.secondaryText && (
                  <CopyableDetailLine
                    value={column2.secondaryText}
                    copyValue={column2.copyValueSecondary}
                    language={language}
                    className={SECONDARY_CLS}
                  />
                )}
                {column2?.tertiaryText && (
                  <CopyableDetailLine
                    value={column2.tertiaryText}
                    copyValue={column2.copyValueTertiary}
                    language={language}
                    className={`[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13px] leading-[1.4] tabular-nums ${col2TertiaryTone}`}
                  />
                )}
              </div>
            </div>

            {/* Col 3: Overflow fields or Notes */}
            <div className="flex flex-col min-w-0 items-start justify-start pt-0.5">
              <h4 className={HEADING_CLS}>
                {column3?.heading || (overflowFields && overflowFields.length > 0 ? 'Attributs' : 'Notes')}
              </h4>
              <div className="flex flex-col gap-1 min-w-0 w-full items-start">
                {column3 ? (
                  <>
                    <CopyableDetailLine
                      value={column3.primaryText}
                      copyValue={column3.copyValuePrimary}
                      language={language}
                      className={PRIMARY_CLS}
                    />
                    {column3.secondaryText && (
                      <div className={`m-0 line-clamp-2 ${SECONDARY_CLS}`}>
                        {column3.secondaryText}
                      </div>
                    )}
                  </>
                ) : overflowFields && overflowFields.length > 0 ? (
                  <div className="flex flex-col gap-1 min-w-0 w-full">
                    {overflowFields.slice(0, 3).map((ov, i) => (
                      <div
                        key={`${ov.label}_${i}`}
                        className="flex items-baseline gap-2 min-w-0 [font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13px] leading-[1.4]"
                      >
                        <span className="text-[var(--muted)] shrink-0">
                          {ov.label}
                        </span>
                        <span className="font-medium text-[var(--ink)] truncate tabular-nums">
                          {ov.value}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : notes && notes.trim() ? (
                  <p className={`m-0 line-clamp-3 ${SECONDARY_CLS}`}>
                    {notes}
                  </p>
                ) : (
                  <p className="m-0 [font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13px] font-normal leading-[1.4] text-[var(--muted)]/80">
                    {emptyNotesText}
                  </p>
                )}
              </div>
            </div>

            {/* Col 4: Symmetrical Action Cluster (.db) */}
            {actions.length > 0 && (() => {
              const useThreeCols = actions.length > 6;
              return (
                <div
                  className={`db grid gap-[8px] self-center shrink-0 ${
                    useThreeCols ? 'grid-cols-3' : 'grid-cols-2'
                  }`}
                >
                  {actions.slice(0, 9).map((btn) => {
                    const activeClass =
                      btn.isActive && btn.activeTone === 'warn'
                        ? 'cursor-pointer [--sq-stroke:transparent] bg-[var(--warn-bg)] text-[var(--warn-fg)] hover:brightness-[0.97]'
                        : btn.isActive
                        ? 'cursor-pointer [--sq-stroke:color-mix(in_srgb,var(--ink)_28%,transparent)] bg-[var(--card)] text-[var(--ink)] hover:bg-[var(--card)]/90 font-semibold'
                        : 'cursor-pointer [--sq-stroke:var(--sq-css-ctl)] bg-[var(--card)] hover:bg-[var(--hero)] hover:text-[var(--hero-t)] hover:[--sq-stroke:var(--hero)] dark:hover:bg-[var(--pri)] dark:hover:text-[var(--on-pri)] dark:hover:[--sq-stroke:var(--pri)] text-[var(--ink)]';
                    return (
                      <button
                        key={btn.id}
                        type="button"
                        data-no-liquid="true"
                        data-sq="ctl-sm"
                        data-sq-border="solid"
                        data-active={btn.isActive ? 'true' : undefined}
                        aria-pressed={btn.isActive !== undefined ? btn.isActive : undefined}
                        disabled={btn.disabled}
                        title={btn.tooltip || btn.label}
                        tabIndex={dcRef ? -1 : isInteractive ? 0 : -1}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!btn.disabled) btn.onClick();
                        }}
                        className={`relative h-[var(--btn-sm-h,32px)] ${
                          useThreeCols ? 'px-[11px]' : 'px-[var(--btn-sm-px,12px)]'
                        } [font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[13px] font-medium leading-none flex items-center justify-start gap-[7px] transition-colors duration-140 whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                          btn.disabled
                            ? 'cursor-not-allowed [--sq-stroke:var(--sq-css-ctl)] bg-[var(--card)]/70 text-[var(--muted)]'
                            : btn.isDanger
                            ? 'cursor-pointer [--sq-stroke:var(--danger-bdr)] bg-[var(--danger-bg)] text-[var(--danger-fg)] hover:bg-[var(--danger-solid)] hover:text-[var(--on-danger)] hover:[--sq-stroke:var(--danger-solid)]'
                            : activeClass
                        }`}
                      >
                        {btn.icon}
                        <span className="truncate">{btn.label}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })()}
          </>
        )}
      </div>
    </>
  );
});

KineticDetailIsland.displayName = 'KineticDetailIsland';
