import { useLayoutEffect, useRef, type FocusEvent } from 'react';
import { Icon } from '../icon/Icon.js';
import './checkbox.css';

export interface CheckboxProps {
  /** Visible label and accessible name. The checkbox has no built-in text. */
  label: string;
  /** Checked, controlled: pass `onChanged` and update it. Leave it out for an uncontrolled checkbox. */
  checked?: boolean;
  /** Initial checked state of an uncontrolled checkbox; a form reset restores it. */
  defaultChecked?: boolean;
  /** Native mixed state; the browser clears it when the user toggles the box. Set it again to show it again. */
  indeterminate?: boolean;
  /** Native disabled: not focusable, not submitted, not validated. */
  disabled?: boolean;
  /** Must be checked (native constraint validation). */
  required?: boolean;
  /** Native name: with it the checked box is submitted as name=on. */
  name?: string;
  /** The user toggled the box; the new checked value. */
  onChanged?: (checked: boolean) => void;
  /** Focus left the box: what a form library marks as touched. */
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
}

/** A native checkbox with its label. Click (box or label) and Space toggle it (APG Checkbox pattern). */
export function Checkbox({ label, checked, defaultChecked, indeterminate = false, disabled, required, name, onChanged, onBlur }: Readonly<CheckboxProps>) {
  const input = useRef<HTMLInputElement>(null);
  // `indeterminate` is a DOM property with no attribute: set it when the prop changes (the user's toggle clears it).
  useLayoutEffect(() => {
    if (input.current) input.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return (
    <label className="bds-checkbox">
      <span className="bds-focus-room bds-checkbox__box">
        <input
          ref={input}
          type="checkbox"
          className="bds-checkbox__input bds-control bds-focus"
          name={name}
          checked={checked}
          defaultChecked={defaultChecked}
          disabled={disabled}
          required={required}
          onChange={(event) => onChanged?.(event.currentTarget.checked)}
          onBlur={onBlur}
        />
        <span className="bds-checkbox__glyph" data-glyph="check">
          <Icon name="check" size="sm" />
        </span>
        <span className="bds-checkbox__glyph" data-glyph="indeterminate">
          <Icon name="indeterminate" size="sm" />
        </span>
      </span>
      <span className="bds-checkbox__label">{label}</span>
    </label>
  );
}
