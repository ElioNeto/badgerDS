import { forwardRef, useCallback, useRef, type FocusEvent, type InputHTMLAttributes } from 'react';
import { useComposedRef } from '../internal.js';
import '../styles.js';

/** The native input element, plus the `touched` flag the contract reads from the element. */
export type TouchedInput = HTMLInputElement & { readonly touched: boolean };

/** Same surface as a native input: `value`/`onChange` (controlled), `defaultValue` (uncontrolled), `name`, `required`, `disabled`, `onBlur`. */
export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export const Input = forwardRef<TouchedInput, InputProps>(function Input({ className, onBlur, ...rest }, forwardedRef) {
  const el = useRef<TouchedInput | null>(null);
  const touched = useRef(false);
  const settleRef = useRef<(() => void) | null>(null);

  // The platform has no "touched": expose it on the element and clear it when a reset of the CURRENT form
  // owner (the `form` attribute may change) was not cancelled. The native value reset is left to the platform.
  // Each reset event keeps its own verdict (a WeakMap keyed by the event, no shared flag) and is only settled
  // once the event finished dispatching (eventPhase NONE), so a later listener anywhere in the path that
  // cancels it, or a nested reset of another form, cannot change the outcome. Settling is lazy: it runs when
  // `touched` is read or written and when the next reset starts.
  // This runs inside the composed ref, BEFORE the forwarded ref is called, so a consumer ref callback
  // already reads `touched` (false) during mount.
  const attach = useCallback((node: TouchedInput): (() => void) => {
    const doc = node.ownerDocument;
    const mine = new WeakMap<Event, boolean>();
    const pending: Event[] = [];
    const settle = (): void => {
      for (let i = pending.length - 1; i >= 0; i--) {
        const event = pending[i] as Event;
        if (event.eventPhase !== Event.NONE) continue; // still dispatching: not decided yet
        pending.splice(i, 1);
        if (mine.get(event) && !event.defaultPrevented) touched.current = false;
      }
    };
    settleRef.current = settle;
    Object.defineProperty(node, 'touched', {
      configurable: true,
      get: () => {
        settle();
        return touched.current;
      },
    });
    // capture on the document: it sees the event first, so the owner is read at event time
    const begin = (event: Event): void => {
      settle();
      mine.set(event, node.form !== null && event.target === node.form);
      pending.push(event);
    };
    doc.addEventListener('reset', begin, true);
    return () => {
      doc.removeEventListener('reset', begin, true);
      settleRef.current = null;
      delete (node as { touched?: boolean }).touched;
    };
  }, []);
  const ref = useComposedRef(el, forwardedRef, attach);

  const handleBlur = (event: FocusEvent<HTMLInputElement>): void => {
    settleRef.current?.();
    touched.current = true;
    onBlur?.(event);
  };

  return <input {...rest} ref={ref} onBlur={handleBlur} className={className ? `bds-input ${className}` : 'bds-input'} />;
});
