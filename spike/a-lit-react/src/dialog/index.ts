import 'spike-a-lit/dialog';
import type { BdsDialog } from 'spike-a-lit/dialog';
import { createElement, forwardRef, useCallback, useLayoutEffect, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { setRef, useNativeEvent } from '../internal.js';

export type { BdsDialog };
export type DialogProps = Omit<HTMLAttributes<BdsDialog>, 'onClose' | 'children'> & {
  open?: boolean;
  /** Fires when the element closed itself (Esc); the owner should set `open` to false. */
  onClose?: (event: Event) => void;
  children?: ReactNode;
};

export const Dialog = forwardRef<BdsDialog, DialogProps>(function Dialog(props, forwardedRef) {
  const { open, onClose, children, ...rest } = props;
  const el = useRef<BdsDialog | null>(null);
  const ref = useCallback(
    (node: BdsDialog | null) => {
      el.current = node;
      setRef(forwardedRef, node);
    },
    [forwardedRef],
  );
  useLayoutEffect(() => {
    if (el.current) el.current.open = !!open;
  });
  useNativeEvent<Event>(el, 'close', (e) => {
    if (e.target === el.current) onClose?.(e);
  });
  return createElement('bds-dialog', { ...rest, ref }, children);
});
