import React from 'react';
import { Plus } from 'lucide-react';
import { AtriumButton } from '../AtriumButton';
import { ActionTooltip } from '../shortcuts';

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
  actions,
  className = '',
}) => {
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

  return (
    <header className={`flex flex-col sm:flex-row sm:items-center justify-between gap-[var(--s4,16px)] min-w-0 max-w-full ${className}`}>
      <div className="min-w-0 flex-1 flex items-center text-start">
        <h1 className="[font-family:var(--font-ui)] rtl:[font-family:'Cairo',var(--font-ui)] text-[clamp(1.75rem,2.3vw,2rem)] font-semibold leading-[1.15] rtl:leading-[1.25] tracking-[-0.025em] normal-case text-[var(--ink)] truncate">
          {title}
        </h1>
      </div>

      {(extraNodes || resolvedAction) && (
        <div className="flex items-center gap-[10px] sm:gap-[12px] relative flex-wrap shrink-0">
          {extraNodes}
          {resolvedAction && (
            <ActionTooltip
              label={resolvedAction.tooltip || resolvedAction.label}
              shortcutId="toolbar.primary_action"
              side="bottom"
            >
              <AtriumButton
                variant="primary"
                size={44}
                disabled={resolvedAction.disabled}
                data-action={resolvedAction.dataAction || addButtonDataAction}
                data-screen-primary-action="true"
                data-guide-target="header-primary-action"
                data-guide-action={resolvedAction.dataAction || addButtonDataAction}
                onClick={(e) => resolvedAction.onClick(e.currentTarget)}
                icon={resolvedAction.icon ?? <Plus size={18} strokeWidth={1.75} aria-hidden="true" />}
                className="whitespace-nowrap shrink-0 min-h-[44px] h-[44px] [--r:12px] rounded-[12px] px-[20px] gap-[8px] text-[14px] font-semibold tracking-[-0.005em] [&_svg:not([data-sq-stroke])]:!w-[18px] [&_svg:not([data-sq-stroke])]:!h-[18px] [&_svg:not([data-sq-stroke])]:![stroke-width:1.75]"
              >
                {resolvedAction.label}
              </AtriumButton>
            </ActionTooltip>
          )}
        </div>
      )}
    </header>
  );
});

ScreenHeaderBar.displayName = 'ScreenHeaderBar';
