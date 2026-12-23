import React, { useId } from 'react';

export interface AtriumCheckboxProps {
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  disabled?: boolean;
  className?: string;
  boxClassName?: string;
  ariaLabel?: string;
}

/**
 * Tactile Atrium design-system checkbox.
 * Accessible native <input type="checkbox"> underneath (keyboard Space/Enter, screen readers, forms)
 * with a crisp squircle surface, layered light-mode elevation, and smooth stroke-drawn SVG checkmark.
 */
export const AtriumCheckbox: React.FC<AtriumCheckboxProps> = ({
  id,
  checked,
  onChange,
  label,
  disabled = false,
  className = '',
  boxClassName = '',
  ariaLabel,
}) => {
  const autoId = useId();
  const inputId = id ?? autoId;

  return (
    <label
      htmlFor={inputId}
      className={`atr-checkbox inline-flex items-center gap-[var(--s2,8px)] select-none ${
        disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`}
    >
      <input
        id={inputId}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.checked)}
        className="sr-only atr-checkbox-input"
      />
      <span
        aria-hidden="true"
        data-checked={checked ? 'true' : 'false'}
        className={`atr-checkbox-box relative inline-flex items-center justify-center shrink-0 w-[19px] h-[19px] rounded-[6px] ${boxClassName}`}
      >
        <svg
          className="atr-checkbox-svg w-[13px] h-[13px]"
          viewBox="0 0 14 14"
          fill="none"
        >
          <path
            className="atr-checkbox-path"
            d="M2.6 7.35L5.55 10.3L11.4 3.9"
            stroke="currentColor"
            strokeWidth="2.15"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      {label !== undefined && (
        <span className="t-small font-medium leading-tight">{label}</span>
      )}
    </label>
  );
};

export default AtriumCheckbox;
