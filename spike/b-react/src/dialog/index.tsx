import { forwardRef, useLayoutEffect, useRef, type DialogHTMLAttributes, type KeyboardEvent, type SyntheticEvent } from 'react';
import { useComposedRef } from '../internal.js';
import { activeStop, tabStops, wrapTarget } from './wrap.js';
import '../styles.js';

export type DialogProps = Omit<DialogHTMLAttributes<HTMLDialogElement>, 'open' | 'onClose'> & {
  open?: boolean;
  /** Fires only when the element closed itself (Esc or a native close); not when `open` becomes false. */
  onClose?: (event: SyntheticEvent<HTMLDialogElement>) => void;
};

/** Native modal `<dialog>`: focus move, inert background, Esc and focus return come from the platform. */
export const Dialog = forwardRef<HTMLDialogElement, DialogProps>(function Dialog({ open, onClose, className, ...rest }, forwardedRef) {
  const el = useRef<HTMLDialogElement | null>(null);
  const ref = useComposedRef(el, forwardedRef);
  // One entry per close started by the `open` prop whose `close` event has not been delivered yet. The
  // platform delivers the events in order, so each one consumes one entry: origins are kept per close, and
  // quick true/false/true/false sequences cannot turn a prop-initiated event into an element-initiated one.
  const pendingPropCloses = useRef(0);

  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    else if (!open && node.open) {
      pendingPropCloses.current++;
      node.close();
    }
  }, [open]);

  // The platform queues `close`: ignore a late one that arrives after a quick reopen.
  const handleClose = (event: SyntheticEvent<HTMLDialogElement>): void => {
    if (pendingPropCloses.current > 0) {
      pendingPropCloses.current--;
      return;
    }
    if (!event.currentTarget.open) onClose?.(event);
  };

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

  return <dialog {...rest} ref={ref} onClose={handleClose} onKeyDown={handleKeyDown} className={className ? `bds-dialog ${className}` : 'bds-dialog'} />;
});
