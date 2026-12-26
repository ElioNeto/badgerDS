import { forwardRef, useLayoutEffect, useRef, type FocusEvent, type InputHTMLAttributes } from 'react';
import { useComposedRef } from '../internal.js';
import '../styles.js';

/** The native input element, plus the `touched` flag the contract reads from the element. */
export type TouchedInput = HTMLInputElement & { readonly touched: boolean };

/** Same surface as a native input: `value`/`onChange` (controlled), `defaultValue` (uncontrolled), `name`, `required`, `disabled`, `onBlur`. */
export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ className, onBlur, ...rest }, forwardedRef) {
  const el = useRef<HTMLInputElement | null>(null);
  const ref = useComposedRef(el, forwardedRef);
  const touched = useRef(false);

  // The platform has no "touched": expose it on the element and clear it when a reset of the CURRENT form
  // owner (the `form` attribute may change) was not cancelled. The native value reset is left to the platform.
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    Object.defineProperty(node, 'touched', { configurable: true, get: () => touched.current });
    const doc = node.ownerDocument;
    const win = doc.defaultView;
    let mine = false;
    // capture: who owns the input at event time; window bubble: after every handler, cancellation is known
    const begin = (event: Event): void => {
      mine = node.form !== null && event.target === node.form;
    };
    const end = (event: Event): void => {
      if (mine && !event.defaultPrevented) touched.current = false;
      mine = false;
    };
    doc.addEventListener('reset', begin, true);
    win?.addEventListener('reset', end);
    return () => {
      doc.removeEventListener('reset', begin, true);
      win?.removeEventListener('reset', end);
      delete (node as { touched?: boolean }).touched;
    };
  }, []);

  const handleBlur = (event: FocusEvent<HTMLInputElement>): void => {
    touched.current = true;
    onBlur?.(event);
  };

  return <input {...rest} ref={ref} onBlur={handleBlur} className={className ? `bds-input ${className}` : 'bds-input'} />;
});
