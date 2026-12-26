import 'spike-a-lit/tooltip';
import type { BdsTooltip } from 'spike-a-lit/tooltip';
import { createElement, forwardRef, useCallback, useLayoutEffect, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { setRef } from '../internal.js';

export type { BdsTooltip };
export type TooltipProps = Omit<HTMLAttributes<BdsTooltip>, 'content' | 'children'> & {
  content: string;
  /** The trigger: a single focusable element. */
  children?: ReactNode;
};

export const Tooltip = forwardRef<BdsTooltip, TooltipProps>(function Tooltip(props, forwardedRef) {
  const { content, children, ...rest } = props;
  const el = useRef<BdsTooltip | null>(null);
  const ref = useCallback(
    (node: BdsTooltip | null) => {
      el.current = node;
      setRef(forwardedRef, node);
    },
    [forwardedRef],
  );
  useLayoutEffect(() => {
    if (el.current) el.current.content = content;
  });
  return createElement('bds-tooltip', { ...rest, ref }, children);
});
