/** A text run from a line diff, compatible with the output of jsdiff's diffLines. */
export interface DiffChange {
  /** Unique, stable identity for a run across snapshots, including identical runs. */
  readonly id?: string;
  readonly value: string;
  readonly added?: boolean;
  readonly removed?: boolean;
}

export interface DiffLabels { added: string; removed: string; unchanged: string; empty: string }

export type DiffView =
  | { state: 'ready'; changes: readonly DiffChange[] }
  | { state: 'loading' | 'empty' | 'error' | 'limit'; message: string };
