import { forwardRef, useLayoutEffect, useRef, type DialogHTMLAttributes, type KeyboardEvent, type SyntheticEvent } from 'react';
import { useComposedRef } from '../internal.js';
import { tabStops, wrapTarget } from './wrap.js';
import '../styles.js';

export type DialogProps = Omit<DialogHTMLAttributes<HTMLDialogElement>, 'open' | 'onClose'> & {
  open?: boolean;
  /** Fires when the dialog closed itself (Esc); the owner should set `open` to false. */
  onClose?: (event: SyntheticEvent<HTMLDialogElement>) => void;
};

/** Native modal `<dialog>`: focus move, inert background, Esc and focus return come from the platform. */
export const Dialog = forwardRef<HTMLDialogElement, DialogProps>(function Dialog({ open, onClose, className, ...rest }, forwardedRef) {
  const el = useRef<HTMLDialogElement | null>(null);
  const ref = useComposedRef(el, forwardedRef);

  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    else if (!open && node.open) node.close();
  }, [open]);

  // The platform queues `close`: ignore a late one that arrives after a quick reopen.
  const handleClose = (event: SyntheticEvent<HTMLDialogElement>): void => {
    if (!event.currentTarget.open) onClose?.(event);
  };

  // At the edges Tab would leave through the browser UI: cycle instead (see wrap.ts).
  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>): void => {
    rest.onKeyDown?.(event);
    if (event.key !== 'Tab' || event.defaultPrevented) return;
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const target = wrapTarget(tabStops(event.currentTarget), active, event.shiftKey);
    if (target) {
      event.preventDefault();
      target.focus();
    }
  };

  return <dialog {...rest} ref={ref} onClose={handleClose} onKeyDown={handleKeyDown} className={className ? `bds-dialog ${className}` : 'bds-dialog'} />;
});
