/** The streaming examples keep the latest three entries and count those discarded by the producer. */
export function createLogWindowFixture<T>(sample: readonly T[], nextEntry: (count: number) => T) {
  const initial = { entries: sample, offset: 0 };
  function append(current: typeof initial) {
    const entries = [...current.entries, nextEntry(current.offset + current.entries.length)];
    const discarded = Math.max(0, entries.length - 3);
    return { entries: entries.slice(discarded), offset: current.offset + discarded };
  }
  return { initial, append };
}
