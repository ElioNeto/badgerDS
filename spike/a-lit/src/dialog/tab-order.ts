// Tab-order candidate selection for the dialog trap, free of browser globals so it can be unit tested.

export type TabNode = {
  localName?: string;
  getAttribute?(name: string): string | null;
  hasAttribute?(name: string): boolean;
  assignedSlot?: TabNode | null;
  parentNode?: TabNode | null;
  host?: TabNode | null;
};

/** Custom elements of this core that delegate focus to a control inside their shadow root. */
const DELEGATING = new Set(['bds-input', 'bds-button']);

/** True when the element is reached by Tab: natively focusable, not disabled, tabindex not negative. */
export function isTabStop(el: TabNode): boolean {
  if (el.hasAttribute?.('disabled')) return false;
  const raw = el.getAttribute?.('tabindex');
  if (raw !== null && raw !== undefined && raw.trim() !== '') {
    const index = Number.parseInt(raw, 10);
    if (!Number.isNaN(index)) return index >= 0;
  }
  const tag = el.localName ?? '';
  if (tag === 'a' || tag === 'area') return !!el.hasAttribute?.('href');
  if (tag === 'input') return (el.getAttribute?.('type') ?? '').toLowerCase() !== 'hidden';
  if (tag === 'button' || tag === 'select' || tag === 'textarea' || DELEGATING.has(tag)) return true;
  const editable = el.getAttribute?.('contenteditable');
  return editable === '' || editable === 'true';
}

/** Parent in the composed tree: slot, then DOM parent, then shadow host. */
function composedParent(node: TabNode): TabNode | null {
  return node.assignedSlot ?? node.parentNode ?? node.host ?? null;
}

export function composedContains(container: TabNode, node: TabNode | null): boolean {
  for (let n: TabNode | null = node; n; n = composedParent(n)) if (n === container) return true;
  return false;
}

/**
 * Index of the stop that holds focus, or -1: the CLOSEST stop to the active element in the composed
 * tree (the element itself, or the nearest ancestor or shadow host that is a stop), so a focusable
 * ancestor wrapping the active control never masks it.
 */
export function activeStopIndex<T extends TabNode>(stops: readonly T[], active: TabNode | null): number {
  for (let n: TabNode | null = active; n; n = composedParent(n)) {
    const at = stops.indexOf(n as T);
    if (at !== -1) return at;
  }
  return -1;
}

/** True when `candidate` is still one of the dialog's current tabbable candidates (not merely a child of the host). */
export function isCurrentCandidate(candidates: readonly unknown[], candidate: unknown): boolean {
  return candidates.includes(candidate);
}

export type FocusCandidate = TabNode & { focus(): void; updateComplete?: Promise<unknown> };

/**
 * Focuses the candidate, waiting for its first render when it is a Lit element. The continuation runs
 * only if `isCurrent()` (same opening, dialog still open) and `isInside(candidate)` still hold.
 */
export function focusWhenReady(candidate: FocusCandidate | undefined, isCurrent: () => boolean, isInside: (c: FocusCandidate) => boolean): void {
  if (!candidate) return;
  const run = (): void => {
    if (isCurrent() && isInside(candidate)) candidate.focus();
  };
  if (candidate.updateComplete) void candidate.updateComplete.then(run);
  else run();
}
