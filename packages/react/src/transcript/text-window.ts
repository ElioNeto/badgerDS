export type LogState = 'ready' | 'loading' | 'empty' | 'error' | 'limit';

/** Accept the producer's offset only when every record can have an exact numeric key. */
function safeOffset(offset: number, length: number): number {
  const largestOffset = Number.MAX_SAFE_INTEGER - Math.max(0, length - 1);
  return Number.isSafeInteger(offset) && offset >= 0 && offset <= largestOffset ? offset : 0;
}

/** Inspect only the newest records, even when the producer supplies a large backlog. */
export function logWindow<T, U>(
  source: readonly T[], state: LogState, capacity: number, offset: number,
  project: (item: T) => { value: U; truncated: boolean },
): { state: LogState; entries: { index: number; value: U }[] } {
  if (state !== 'ready' && state !== 'limit') return { state, entries: [] };
  const length = source.length;
  const visibleCount = Math.min(capacity, length);
  const start = length - visibleCount;
  const base = safeOffset(offset, length);
  let limited = state === 'limit' || start > 0 || base > 0;
  const entries = Array.from({ length: visibleCount }, (_, position) => {
    const index = start + position;
    const { value, truncated } = project(source[index]!);
    limited ||= truncated;
    return { index: base + index, value };
  });
  if (limited) return { state: 'limit', entries };
  return { state: entries.length ? 'ready' : 'empty', entries };
}
