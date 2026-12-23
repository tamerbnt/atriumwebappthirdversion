import React from 'react';
import { LivePopoverPanel, popoverClasses } from '../live/LivePopoverPanel';

export interface KebabMenuItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  iconColor?: string;
  onClick: () => void;
  isSpecialDelete?: boolean;
  isSeparatorBefore?: boolean;
}

interface CollectionKebabMenuProps {
  isOpen: boolean;
  onClose: () => void;
  items: KebabMenuItem[];
  anchorRef?: React.RefObject<HTMLButtonElement | null>;
}

export const CollectionKebabMenu: React.FC<CollectionKebabMenuProps> = ({
  isOpen,
  onClose,
  items,
  anchorRef,
}) => {
  return (
    <LivePopoverPanel
      anchor={anchorRef?.current ?? null}
      open={isOpen && Boolean(anchorRef?.current)}
      role="menu"
      placement="bottom-end"
      width={200}
      focus="first"
      onRequestClose={onClose}
    >
      {items.map((item, idx) => (
        <React.Fragment key={item.id || idx}>
          {item.isSeparatorBefore && (
            <div className={popoverClasses.hr} role="separator" />
          )}
          <button
            type="button"
            role="menuitem"
            data-atr-item=""
            data-no-liquid="true"
            tabIndex={-1}
            onClick={(e) => {
              e.stopPropagation();
              item.onClick();
              onClose();
            }}
            className={[
              popoverClasses.item,
              item.isSpecialDelete ? popoverClasses.danger : '',
              'w-full flex items-center gap-[var(--s2,8px)] text-start',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            <span
              className="w-[var(--icon-s,16px)] h-[var(--icon-s,16px)] flex items-center justify-center shrink-0"
              style={item.iconColor ? { color: item.iconColor } : undefined}
            >
              {item.icon}
            </span>
            <span className="truncate">{item.label}</span>
          </button>
        </React.Fragment>
      ))}
    </LivePopoverPanel>
  );
};
