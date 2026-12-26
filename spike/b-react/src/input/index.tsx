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

  // The platform has no "touched": expose it on the element and clear it when the owning form resets.
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    Object.defineProperty(node, 'touched', { configurable: true, get: () => touched.current });
    const form = node.form;
    const onReset = (): void => {
      touched.current = false;
    };
    form?.addEventListener('reset', onReset);
    return () => {
      form?.removeEventListener('reset', onReset);
      delete (node as { touched?: boolean }).touched;
    };
  }, []);

  const handleBlur = (event: FocusEvent<HTMLInputElement>): void => {
    touched.current = true;
    onBlur?.(event);
  };

  return <input {...rest} ref={ref} onBlur={handleBlur} className={className ? `bds-input ${className}` : 'bds-input'} />;
});
