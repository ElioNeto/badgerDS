// Effective-visibility rules, free of any browser global so they can be tested with plain objects.

export type NodeLike = {
  hidden?: boolean | string;
  getAttribute?(name: string): string | null;
  assignedSlot?: NodeLike | null;
  parentNode?: NodeLike | null;
  host?: NodeLike | null;
};

export type VisibilityEnv<T extends NodeLike> = {
  computedStyle(el: T): { display: string; visibility: string };
  rectCount(el: T): number;
};

/** Parent in the flat tree: slot, then DOM parent, then shadow host. */
export function parentOf(node: NodeLike): NodeLike | null {
  return node.assignedSlot ?? node.parentNode ?? node.host ?? null;
}

/** Only aria-hidden="true" hides; "false" or no attribute does not. */
export function ariaHides(node: NodeLike): boolean {
  const value = node.getAttribute?.('aria-hidden');
  return value !== null && value !== undefined && value.trim().toLowerCase() === 'true';
}

export function isVisible<T extends NodeLike>(el: T | null, env: VisibilityEnv<T>): boolean {
  if (!el) return false;
  for (let node: NodeLike | null = el; node; node = parentOf(node)) {
    if (node.hidden || ariaHides(node)) return false;
  }
  const style = env.computedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && env.rectCount(el) > 0;
}

/** Visible when ANY matching occurrence is effectively visible. */
export function anyVisible<T extends NodeLike>(els: readonly T[], env: VisibilityEnv<T>): boolean {
  return els.some((el) => isVisible(el, env));
}
