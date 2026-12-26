// Shared plumbing of the hand-written wrappers: event bridges and ref composition.
import { useCallback, useLayoutEffect, useRef, type MutableRefObject, type Ref, type RefObject } from 'react';

/** Attaches a native listener to the element for the life of the component; the handler may change. */
export function useNativeEvent<E extends Event>(
  el: RefObject<HTMLElement | null>,
  type: string,
  handler: ((event: E) => void) | undefined,
): void {
  const latest = useRef(handler);
  // updated in the commit phase, before the listener effect below can fire an event
  useLayoutEffect(() => {
    latest.current = handler;
  });
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    const listener = (event: Event): void => latest.current?.(event as E);
    node.addEventListener(type, listener);
    return () => node.removeEventListener(type, listener);
  }, [el, type]);
}

/**
 * Composes the wrapper's own element ref with the forwarded one. React 19 callback refs may return a
 * cleanup function: it is preserved, and the composed ref returns one so React calls it on detach.
 */
export function composeRefs<T>(local: MutableRefObject<T | null>, forwarded: Ref<T> | undefined): (node: T | null) => () => void {
  return (node) => {
    local.current = node;
    let cleanup: void | (() => void);
    if (typeof forwarded === 'function') cleanup = forwarded(node);
    else if (forwarded) (forwarded as MutableRefObject<T | null>).current = node;
    return () => {
      local.current = null;
      if (typeof cleanup === 'function') cleanup();
      else if (typeof forwarded === 'function') forwarded(null);
      else if (forwarded) (forwarded as MutableRefObject<T | null>).current = null;
    };
  };
}

export function useComposedRef<T>(local: MutableRefObject<T | null>, forwarded: Ref<T> | undefined): (node: T | null) => () => void {
  return useCallback(composeRefs(local, forwarded), [local, forwarded]);
}
