import type { MouseEvent } from 'react';
import { Icon } from '../icon/Icon.js';
import './button.css';

export type ButtonVariant = 'primary' | 'secondary';
export type ButtonSize = 'sm' | 'md';
export type ButtonType = 'button' | 'submit' | 'reset';

export interface ButtonProps {
  /** Visible label and accessible name. The button has no built-in text. */
  label: string;
  /** Visual emphasis, from the tokens. Default `primary`. */
  variant?: ButtonVariant;
  /** Minimum size: sm 24px, md 32px. Default `md`. */
  size?: ButtonSize;
  /** Native disabled: out of the tab order, no activation, not a form submitter. */
  disabled?: boolean;
  /** Busy: aria-busy="true", stays focusable with its label, and activation (click, Enter, Space, submit) is swallowed. */
  loading?: boolean;
  /** Native type. Default `button`, so the button never submits a form by accident. */
  type?: ButtonType;
  /** Activation. Not called while disabled or loading. */
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
}

/** A native button inside `.bds-focus-room`. Click, Enter and Space activate it (APG Button pattern). */
export function Button({ label, variant = 'primary', size = 'md', disabled = false, loading = false, type = 'button', onClick }: ButtonProps) {
  return (
    <span className="bds-focus-room">
      <button
        type={type}
        className={`bds-button bds-button--${variant} bds-button--${size} bds-focus`}
        disabled={disabled}
        aria-busy={loading ? 'true' : undefined}
        onClick={(event) => {
          // While loading the click (also the one Enter, Space and implicit submission fire) does nothing, not even submit.
          if (loading) event.preventDefault();
          else onClick?.(event);
        }}
      >
        {loading && (
          <span className="bds-button__spinner bds-spin">
            <Icon name="state-running" size="sm" />
          </span>
        )}
        <span className="bds-button__label">{label}</span>
      </button>
    </span>
  );
}
