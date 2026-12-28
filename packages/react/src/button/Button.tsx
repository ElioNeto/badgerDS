import { useLayoutEffect, useRef, type MouseEvent } from 'react';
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
export function Button({ label, variant = 'primary', size = 'md', disabled = false, loading = false, type = 'button', onClick }: Readonly<ButtonProps>) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const roomRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const button = buttonRef.current!;
    const room = roomRef.current!;
    const blockLoading = (event: globalThis.MouseEvent) => {
      if (loading || disabled) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    const blockRoom = (event: globalThis.MouseEvent) => {
      if (disabled || event.target === room) event.stopPropagation();
    };
    button.addEventListener('click', blockLoading);
    room.addEventListener('click', blockRoom);
    return () => {
      button.removeEventListener('click', blockLoading);
      room.removeEventListener('click', blockRoom);
    };
  }, [loading, disabled]);
  return (
    <span ref={roomRef} className="bds-focus-room">
      <button
        ref={buttonRef}
        type={type}
        className={`bds-button bds-button--${variant} bds-button--${size} bds-focus`}
        disabled={disabled}
        aria-busy={loading ? 'true' : undefined}
        onClick={(event) => {
          // While loading the click (also the one Enter, Space and implicit submission fire) does nothing, not even submit.
          if (loading) {
            event.preventDefault();
            event.stopPropagation();
          }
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
