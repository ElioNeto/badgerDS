import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import './dialog.css';

export interface DialogProps {
  open: boolean;
  modal?: boolean;
  labelledBy: string;
  children: ReactNode;
  onCloseRequested?: () => void;
  onClose?: () => void;
}

const lockKey = Symbol.for('badgerds.dialog.scroll-lock');
type Lock = { count: number; overflow: string; priority: string };
function lockScroll(doc: Document): () => void {
  const node = doc.documentElement;
  const data = node as unknown as Record<symbol, Lock | undefined>;
  let lock = data[lockKey];
  if (!lock) {
    lock = { count: 0, overflow: node.style.getPropertyValue('overflow'), priority: node.style.getPropertyPriority('overflow') };
    data[lockKey] = lock;
    node.style.setProperty('overflow', 'hidden');
  }
  lock.count += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--lock.count) return;
    if (lock.overflow) node.style.setProperty('overflow', lock.overflow, lock.priority);
    else node.style.removeProperty('overflow');
    delete data[lockKey];
  };
}

const candidates = 'a[href],button,input,select,textarea,summary,[tabindex],[contenteditable=""],[contenteditable="true"]';
function wrap(event: KeyboardEvent<HTMLDialogElement>) {
  const dialog = event.currentTarget;
  if (event.key !== 'Tab' || event.defaultPrevented || !dialog.matches(':modal')) return;
  if (!(event.target instanceof Element) || event.target.closest('dialog') !== dialog) return;
  const nodes = [...dialog.querySelectorAll<HTMLElement>(candidates)].filter(node =>
    node.closest('dialog') === dialog && node.tabIndex >= 0 && !node.matches(':disabled,[inert],[inert] *,input[type="hidden"]') && node.checkVisibility({ checkVisibilityCSS: true }) && node.getClientRects().length > 0);
  nodes.sort((a, b) => (a.tabIndex || Infinity) - (b.tabIndex || Infinity));
  if (!nodes.length) { event.preventDefault(); dialog.focus(); return; }
  const active = dialog.ownerDocument.activeElement;
  const edge = event.shiftKey ? nodes[0] : nodes[nodes.length - 1];
  if (active !== edge) return;
  event.preventDefault();
  (event.shiftKey ? nodes[nodes.length - 1] : nodes[0]).focus();
}

export function Dialog({ open, modal = true, labelledBy, children, onCloseRequested, onClose }: Readonly<DialogProps>) {
  const ref = useRef<HTMLDialogElement>(null);
  const release = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    if (!open) { if (dialog.open) dialog.close(); return; }
    if (!dialog.open) { if (modal) dialog.showModal(); else dialog.show(); }
    const unlock = modal ? lockScroll(dialog.ownerDocument) : undefined;
    release.current = unlock;
    return () => { if (dialog.open) dialog.close(); unlock?.(); if (release.current === unlock) release.current = undefined; };
  }, [open, modal]);
  return <dialog ref={ref} className="bds-dialog" aria-labelledby={labelledBy} onKeyDown={wrap}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onCloseRequested?.(); }}
    onClose={event => { event.stopPropagation(); if (!ref.current?.open) { release.current?.(); release.current = undefined; } onClose?.(); }}>{children}</dialog>;
}
