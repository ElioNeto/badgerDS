import { createElement, useLayoutEffect, useReducer, useRef, type FocusEventHandler } from 'react';
import { inputResetTag, onInputReset } from './input-reset.js';
import './input.css';

export type InputType = 'text' | 'search' | 'email' | 'tel' | 'url' | 'password';

export interface InputProps {
  label: string;
  type?: InputType;
  name?: string;
  /** Controlled value. The owner accepts edits by updating this prop in onChanged. */
  value?: string;
  /** Initial value for a native uncontrolled field, restored by form.reset(). */
  defaultValue?: string;
  invalid?: boolean;
  /** IDs of consumer-provided hint, error or character-count text. */
  describedBy?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  onChanged?: (value: string) => void;
  /** Consumers can announce a settled character count here. */
  onBlur?: FocusEventHandler<HTMLInputElement>;
}

export function Input({ label, type = 'text', name, value, defaultValue, invalid, describedBy, required, disabled, readOnly, onChanged, onBlur }: Readonly<InputProps>) {
  const field = useRef<HTMLInputElement>(null);
  const resetMarker = useRef<HTMLElement>(null);
  const resetValue = useRef('');
  const [, reconcileValue] = useReducer((revision: number) => revision + 1, 0);

  // A text input may be a revealed password. Keep values in the DOM property and the reset value
  // in memory across type changes, without using React's attribute-backed value/defaultValue.
  useLayoutEffect(() => {
    const input = field.current;
    if (!input) return;
    resetValue.current = value ?? defaultValue ?? '';
    if (value !== undefined && input.value !== value) input.value = value;
  });

  useLayoutEffect(() => {
    const input = field.current;
    const marker = resetMarker.current;
    if (!input || !marker) return;
    if (resetValue.current !== '') input.value = resetValue.current;
    return onInputReset(marker, () => { input.value = resetValue.current; });
  }, []);

  return (
    <>
      <label className="bds-input">
        <span className="bds-input__label">{label}</span>
        <span className="bds-focus-room">
          <input
            ref={field}
            className="bds-input__control bds-control bds-focus"
            type={type}
            name={name}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy || undefined}
            required={required}
            disabled={disabled}
            readOnly={readOnly}
            onChange={(event) => {
              onChanged?.(event.currentTarget.value);
              // Reconcile a controlled input even if the owner declines the edit without rendering.
              if (value !== undefined) reconcileValue();
            }}
            onBlur={onBlur}
          />
        </span>
      </label>
      {createElement(inputResetTag, { hidden: true, ref: resetMarker })}
    </>
  );
}
