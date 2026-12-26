// Shared plumbing of the hand-written wrappers: latest-value refs, event bridges, property sync.
import { useLayoutEffect, useRef, type Ref, type RefObject } from 'react';

/** Keeps the latest value in a ref so native listeners are attached once, never re-attached. */
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/** Attaches a native listener to the element for the life of the component; the handler may change. */
export function useNativeEvent<E extends Event>(
  el: RefObject<HTMLElement | null>,
  type: string,
  handler: ((event: E) => void) | undefined,
): void {
  const latest = useLatest(handler);
  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    const listener = (event: Event): void => latest.current?.(event as E);
    node.addEventListener(type, listener);
    return () => node.removeEventListener(type, listener);
  }, [el, latest, type]);
}

/** Assigns the element to a forwarded ref (callback or object). */
export function setRef<T>(ref: Ref<T> | undefined, node: T | null): void {
  if (typeof ref === 'function') ref(node);
  else if (ref) (ref as { current: T | null }).current = node;
}
