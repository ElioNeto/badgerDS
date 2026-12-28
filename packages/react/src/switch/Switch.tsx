import type { FocusEvent } from 'react';
import './switch.css';

export interface SwitchProps {
  /** Visible label and accessible name. The switch has no built-in text. */
  label: string;
  /** On, controlled: pass `onChanged` and update it. Leave it out for an uncontrolled switch. */
  checked?: boolean;
  /** Initial state of an uncontrolled switch; a form reset restores it. */
  defaultChecked?: boolean;
  /** Native disabled: not focusable, not submitted, not validated. */
  disabled?: boolean;
  /** Must be on (native constraint validation). */
  required?: boolean;
  /** Native name: with it an on switch is submitted as name=on. */
  name?: string;
  /** The user toggled the switch; the new value. */
  onChanged?: (checked: boolean) => void;
  /** Focus left the switch: what a form library marks as touched. */
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
}

/** A native checkbox with role="switch" and its label. Click (track or label) and Space toggle it (APG Switch pattern). */
export function Switch({ label, checked, defaultChecked, disabled, required, name, onChanged, onBlur }: Readonly<SwitchProps>) {
  return (
    <label className="bds-switch">
      <span className="bds-focus-room bds-switch__box">
        <input
          type="checkbox"
          role="switch"
          className="bds-switch__input bds-control bds-focus"
          name={name}
          checked={checked}
          defaultChecked={defaultChecked}
          disabled={disabled}
          required={required}
          onChange={(event) => onChanged?.(event.currentTarget.checked)}
          onBlur={onBlur}
        />
        <span className="bds-switch__thumb" />
      </span>
      <span className="bds-switch__label">{label}</span>
    </label>
  );
}
