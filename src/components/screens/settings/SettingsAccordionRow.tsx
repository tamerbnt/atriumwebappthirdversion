import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export interface SettingsAccordionRowProps {
  id: string;
  icon?: React.ReactNode;
  title: React.ReactNode;
  /** Concise live summary of the active setting value (shown when collapsed & open). */
  summary?: React.ReactNode;
  /** Optional compact status or metric label aligned before the chevron. */
  meta?: React.ReactNode;
  /** Optional quick action/switch rendered inline on the row header (clicks stop propagation). */
  inlineControl?: React.ReactNode;
  isExpanded: boolean;
  onToggle: (id: string) => void;
  isHighlighted?: boolean;
  /** Keep children mounted inside a collapsed 0fr grid for smooth animation & SSR accessibility. */
  keepMounted?: boolean;
  /** Optional accent/danger/neutral styling on the outer card. */
  tone?: 'default' | 'danger' | 'accent' | 'neutral';
  /** Optional id/data-testid applied directly to the detail/card container for tests. */
  testId?: string;
  bodyClassName?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * Progressive-disclosure row container matching Atrium's calm neutral language:
 * - Collapsed: compact single-line row with title, optional meta/inline switch, and chevron.
 * - Expanded: smoothly drops open a subtle elevated detail sheet with the full configuration form/controls.
 */
export const SettingsAccordionRow = React.memo<SettingsAccordionRowProps>(({
  id,
  title,
  meta,
  inlineControl,
  isExpanded,
  onToggle,
  isHighlighted = false,
  keepMounted = true,
  tone = 'default',
  testId,
  bodyClassName = '',
  className = '',
  children,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isHighlighted && rootRef.current && typeof rootRef.current.scrollIntoView === 'function') {
      rootRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isHighlighted]);

  return (
    <div
      ref={rootRef}
      id={`settings-row-${id}`}
      data-settings-row-id={id}
      data-testid={testId}
      data-expanded={isExpanded ? 'true' : 'false'}
      data-sq="card"
      data-sq-border="none"
      data-sq-mask="css"
      className={`settings-acc-row overflow-hidden transition-[box-shadow,background-color] duration-200 bg-[var(--card)] ${className}`}
    >
      {/* Compact Header Row */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        aria-controls={`settings-row-panel-${id}`}
        onClick={() => onToggle(id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onToggle(id);
          }
        }}
        className={`w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-[var(--s3,12px)] text-start cursor-pointer select-none transition-colors duration-150 ${
 isExpanded
 ? 'bg-[var(--hover)]/65 hover:bg-[var(--hover)]'
 : 'hover:bg-[var(--hover)]'
 }`}
      >
        {/* Left: Row Title (subtitles & colored icon tiles intentionally omitted) */}
        <div className="flex items-center min-w-0 flex-1">
          <div
            className={
              tone === 'neutral'
                ? 't-pod font-semibold tracking-[-0.02em] leading-[1.25] normal-case text-[var(--ink)] truncate'
                : 't-label font-bold text-[var(--ink)] truncate'
            }
          >
            {title}
          </div>
        </div>

        {/* Right: Meta + Optional Inline Control + Chevron Button */}
        <div className="flex items-center gap-[var(--s3,10px)] shrink-0">
          {meta && (
            <div
              className={
                tone === 'neutral'
                  ? 'hidden sm:flex items-center t-label font-medium text-[var(--muted)] tabular-nums'
                  : 'hidden sm:flex items-center t-cap font-semibold text-[var(--muted)] tabular-nums'
              }
            >
              {meta}
            </div>
          )}

          {inlineControl && (
            <div
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              className="flex items-center shrink-0"
            >
              {inlineControl}
            </div>
          )}

          <span
            aria-hidden="true"
            className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 transition-colors duration-150 ${
 tone === 'neutral'
 ? isExpanded
 ? 'bg-[var(--hover)] text-[var(--ink)]'
 : 'bg-transparent text-[var(--muted)]'
 : isExpanded
 ? 'bg-[var(--hover)] text-[var(--ink)]'
 : 'bg-[var(--chip)] text-[var(--ink)]'
 }`}
          >
            <ChevronDown size={16} strokeWidth={2} aria-hidden="true" className={`transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${ isExpanded ? 'rotate-180' : 'rotate-0' }`} />
          </span>
        </div>
      </div>

      {/* Smooth Kinetic Expandable Detail Island */}
      {(keepMounted || isExpanded) && (
        <div
          id={`settings-row-panel-${id}`}
          aria-hidden={!isExpanded}
          data-open={isExpanded ? 'true' : 'false'}
          className="settings-acc-panel"
        >
          <div className="settings-acc-inner">
            <div
              className={`settings-acc-sheet border-t border-[var(--line)] ${
 tone === 'neutral' ? 'bg-[var(--card)] p-4 sm:p-5' : 'bg-[var(--panel)]/65 p-[var(--card-pad,18px)]'
 } ${bodyClassName}`}
            >
              {children}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
SettingsAccordionRow.displayName = 'SettingsAccordionRow';

export interface UseSettingsExpandGroupOptions {
  defaultExpandedId?: string | null;
  focusSection?: string | null;
  sectionAliases?: Record<string, string>;
  onClearFocus?: () => void;
  allowMultiple?: boolean;
}

export function useSettingsExpandGroup({
  defaultExpandedId = null,
  focusSection = null,
  sectionAliases,
  onClearFocus,
  allowMultiple = false,
}: UseSettingsExpandGroupOptions = {}) {
  const resolveId = useCallback(
    (raw: string | null | undefined): string | null => {
      if (!raw) return null;
      return sectionAliases?.[raw] || raw;
    },
    [sectionAliases]
  );

  const [expandedIds, setExpandedIds] = useState<string[]>(() => {
    const resolvedFocus = resolveId(focusSection);
    if (resolvedFocus) return [resolvedFocus];
    return defaultExpandedId ? [defaultExpandedId] : [];
  });
  const [highlightedId, setHighlightedId] = useState<string | null>(() =>
    resolveId(focusSection)
  );

  useEffect(() => {
    const target = resolveId(focusSection);
    if (!target) return;

    setExpandedIds((prev) =>
      allowMultiple ? (prev.includes(target) ? prev : [...prev, target]) : [target]
    );
    setHighlightedId(target);

    const timer = setTimeout(() => {
      setHighlightedId((cur) => (cur === target ? null : cur));
      onClearFocus?.();
    }, 1800);

    return () => clearTimeout(timer);
  }, [focusSection, resolveId, allowMultiple, onClearFocus]);

  const toggle = useCallback(
    (id: string) => {
      setExpandedIds((prev) => {
        const isOpen = prev.includes(id);
        if (allowMultiple) {
          return isOpen ? prev.filter((x) => x !== id) : [...prev, id];
        }
        return isOpen ? [] : [id];
      });
    },
    [allowMultiple]
  );

  const expand = useCallback(
    (id: string) => {
      setExpandedIds((prev) => {
        if (allowMultiple) {
          return prev.includes(id) ? prev : [...prev, id];
        }
        return [id];
      });
    },
    [allowMultiple]
  );

  const isExpanded = useCallback(
    (id: string) => expandedIds.includes(id),
    [expandedIds]
  );

  return {
    expandedIds,
    highlightedId,
    isExpanded,
    toggle,
    expand,
  };
}
