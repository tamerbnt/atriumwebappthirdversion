import React, { useContext } from 'react';
import { Plus } from 'lucide-react';
import {
  ScreenHeaderKpisSlotSetterContext,
  ScreenHeaderPrimaryActionSlotSetterContext,
  ScreenHeaderPrimaryActionButton,
} from './ScreenKpisDropdown';

export interface ScreenHeaderPrimaryAction {
  label: string;
  onClick: (originEl?: HTMLElement | null) => void;
  icon?: React.ReactNode;
  dataAction?: string;
  disabled?: boolean;
  tooltip?: string;
}

export interface ScreenHeaderBarProps {
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
  primaryAction?: ScreenHeaderPrimaryAction;
  addLabel?: string;
  onAdd?: (originEl?: HTMLElement | null) => void;
  addButtonDataAction?: string;
  secondaryActions?: React.ReactNode;
  /** Compact KPI dropdown button — always rendered immediately before primaryAction. */
  kpis?: React.ReactNode;
  /** Optional ref for a portal host div rendered immediately before primaryAction. */
  kpisSlotRef?: React.Ref<HTMLDivElement>;
  /** Optional ref for a portal host div where active child tabs can mount their primaryAction button. */
  primaryActionSlotRef?: React.Ref<HTMLDivElement>;
  actions?: React.ReactNode;
  className?: string;
}

export const ScreenHeaderBar: React.FC<ScreenHeaderBarProps> = React.memo(({
  icon: _deprecatedIcon,
  title,
  subtitle: _deprecatedSubtitle,
  primaryAction,
  addLabel,
  onAdd,
  addButtonDataAction = 'add-record',
  secondaryActions,
  kpis,
  kpisSlotRef,
  primaryActionSlotRef,
  actions,
  className = '',
}) => {
  const scopeSlotSetter = useContext(ScreenHeaderKpisSlotSetterContext);
  const scopePrimarySlotSetter = useContext(ScreenHeaderPrimaryActionSlotSetterContext);
  const resolvedSlotRef = kpisSlotRef ?? scopeSlotSetter ?? undefined;
  const resolvedPrimarySlotRef = primaryActionSlotRef ?? scopePrimarySlotSetter ?? undefined;

  const resolvedAction: ScreenHeaderPrimaryAction | undefined =
    primaryAction ||
    (onAdd && addLabel
      ? {
          label: addLabel,
          onClick: onAdd,
          icon: <Plus size={18} strokeWidth={1.75} aria-hidden="true" />,
          dataAction: addButtonDataAction,
        }
      : undefined);

  const extraNodes = secondaryActions || actions;
  const hasTrailing = Boolean(
    extraNodes || kpis || resolvedSlotRef || resolvedAction || resolvedPrimarySlotRef
  );

  return (
    <header className={`flex flex-col sm:flex-row sm:items-center justify-between gap-[var(--s4,16px)] min-w-0 max-w-full ${className}`}>
      <div className="min-w-0 flex-1 flex items-center text-start">
        <h1 className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[clamp(1.75rem,2.3vw,2rem)] font-semibold leading-[1.15] rtl:leading-[1.25] tracking-[-0.025em] normal-case text-[var(--ink)] truncate">
          {title}
        </h1>
      </div>

      {hasTrailing && (
        <div className="flex items-center gap-[10px] sm:gap-[12px] relative flex-wrap shrink-0">
          {extraNodes}
          {kpis}
          {resolvedSlotRef && (
            <div ref={resolvedSlotRef} className="inline-flex items-center shrink-0 empty:hidden" />
          )}
          {resolvedAction ? (
            <ScreenHeaderPrimaryActionButton
              label={resolvedAction.label}
              onClick={resolvedAction.onClick}
              icon={resolvedAction.icon}
              dataAction={resolvedAction.dataAction || addButtonDataAction}
              disabled={resolvedAction.disabled}
              tooltip={resolvedAction.tooltip}
            />
          ) : resolvedPrimarySlotRef ? (
            <div
              ref={resolvedPrimarySlotRef}
              className="inline-flex items-center shrink-0 empty:hidden"
            />
          ) : null}
        </div>
      )}
    </header>
  );
});

ScreenHeaderBar.displayName = 'ScreenHeaderBar';
