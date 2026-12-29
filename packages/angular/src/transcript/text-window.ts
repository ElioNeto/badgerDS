export type LogState = 'ready' | 'loading' | 'empty' | 'error' | 'limit';

/** Inspect only the newest records, even when the producer supplies a large backlog. */
export function logWindow<T, U>(
  source: readonly T[], state: LogState, capacity: number, offset: number,
  project: (item: T) => { value: U; truncated: boolean },
) {
  const entries: { index: number; value: U }[] = [];
  if (state === 'loading' || state === 'error' || state === 'empty') return { state, entries };
  const start = Math.max(0, source.length - capacity);
  const validOffset = Number.isSafeInteger(offset) && offset >= 0 && Number.isSafeInteger(offset + Math.max(0, source.length - 1));
  const firstIndex = validOffset ? offset : 0;
  let limited = state === 'limit' || start > 0 || firstIndex > 0;
  for (let index = start; index < source.length; index++) {
    const item = project(source[index]!);
    limited ||= item.truncated;
    entries.push({ index: firstIndex + index, value: item.value });
  }
  if (limited) return { state: 'limit' as const, entries };
  const visibleState: LogState = entries.length ? 'ready' : 'empty';
  return { state: visibleState, entries };
}
