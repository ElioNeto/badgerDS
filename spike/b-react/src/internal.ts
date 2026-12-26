import { useCallback, type MutableRefObject, type Ref } from 'react';

/**
 * Composes the component's own ref with the forwarded one. React 19 callback refs may return a cleanup
 * function: it is preserved, and the composed ref returns one so React calls it on detach.
 */
export function composeRefs<T>(
  local: MutableRefObject<T | null>,
  forwarded: Ref<T> | undefined,
  /** Runs before the forwarded ref sees the node (so the node is fully set up for the consumer); returns its own cleanup. */
  attach?: (node: T) => () => void,
): (node: T | null) => () => void {
  return (node) => {
    local.current = node;
    const detach = node && attach ? attach(node) : undefined;
    let cleanup: void | (() => void);
    if (typeof forwarded === 'function') cleanup = forwarded(node);
    else if (forwarded) (forwarded as MutableRefObject<T | null>).current = node;
    return () => {
      local.current = null;
      if (typeof cleanup === 'function') cleanup();
      else if (typeof forwarded === 'function') forwarded(null);
      else if (forwarded) (forwarded as MutableRefObject<T | null>).current = null;
      detach?.();
    };
  };
}

export function useComposedRef<T>(
  local: MutableRefObject<T | null>,
  forwarded: Ref<T> | undefined,
  attach?: (node: T) => () => void,
): (node: T | null) => () => void {
  return useCallback(composeRefs(local, forwarded, attach), [local, forwarded, attach]);
}
