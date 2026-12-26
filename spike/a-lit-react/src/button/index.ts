import 'spike-a-lit';
import type { BdsButton } from 'spike-a-lit';
import { createElement, forwardRef, useCallback, useLayoutEffect, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { setRef } from '../internal.js';

export type { BdsButton };
export type ButtonProps = Omit<HTMLAttributes<BdsButton>, 'children'> & {
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  children?: ReactNode;
};

export const Button = forwardRef<BdsButton, ButtonProps>(function Button(props, forwardedRef) {
  const { type, disabled, children, ...rest } = props;
  const el = useRef<BdsButton | null>(null);
  const ref = useCallback(
    (node: BdsButton | null) => {
      el.current = node;
      setRef(forwardedRef, node);
    },
    [forwardedRef],
  );
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    node.type = type ?? 'button';
    node.disabled = !!disabled;
  });
  return createElement('bds-button', { ...rest, ref }, children);
});
