import { forwardRef, useLayoutEffect, useRef, type DialogHTMLAttributes, type KeyboardEvent } from 'react';
import { useComposedRef } from '../internal.js';
import { activeStop, tabStops, wrapTarget } from './wrap.js';
import '../styles.js';

/**
 * `onClose` is the native `close` event: it notifies EVERY close of the dialog (Esc, the `open` prop becoming
 * false, a `method="dialog"` form). API difference vs approach A, whose `close` fires only for a user-initiated close.
 */
export type DialogProps = Omit<DialogHTMLAttributes<HTMLDialogElement>, 'open'> & { open?: boolean };

/** Native modal `<dialog>`: focus move, inert background, Esc and focus return come from the platform. */
export const Dialog = forwardRef<HTMLDialogElement, DialogProps>(function Dialog({ open, className, ...rest }, forwardedRef) {
  const el = useRef<HTMLDialogElement | null>(null);
  const ref = useComposedRef(el, forwardedRef);

  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    else if (!open && node.open) node.close();
  }, [open]);

  // At the edges Tab would leave through the browser UI: cycle instead (see wrap.ts). Only for the modal,
  // only for a Tab that really comes from inside this dialog (not bubbled through a React portal) and
  // only while focus is on one of its stops.
  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>): void => {
    rest.onKeyDown?.(event);
    const dialog = event.currentTarget;
    if (event.key !== 'Tab' || event.defaultPrevented || !dialog.matches(':modal')) return;
    if (!(event.target instanceof Node) || !dialog.contains(event.target)) return;
    const stops = tabStops(dialog);
    const target = wrapTarget(stops, activeStop(stops, dialog.ownerDocument.activeElement), event.shiftKey);
    if (target) {
      event.preventDefault();
      target.focus();
    }
  };

  return <dialog {...rest} ref={ref} onKeyDown={handleKeyDown} className={className ? `bds-dialog ${className}` : 'bds-dialog'} />;
});
