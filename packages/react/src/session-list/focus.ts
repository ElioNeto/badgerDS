export interface SessionFocus {
  region: HTMLElement;
  button: HTMLButtonElement;
  rows: HTMLButtonElement[];
}

export function captureSessionFocus(region: HTMLElement | null): SessionFocus | null {
  if (!region?.isConnected) return null;
  // A connected region's root is a Document or ShadowRoot, even after adoption into another realm.
  const root = region.getRootNode() as Document | ShadowRoot;
  const active = root.activeElement;
  if (!active || !region.contains(active)) return null;
  const button = active.closest('button');
  if (!button || button !== active) return null;
  return { region, button, rows: Array.from(region.querySelectorAll('button')) };
}

export function restoreSessionFocus(snapshot: SessionFocus | null): void {
  if (!snapshot) return;
  const { region, button, rows } = snapshot;
  const doc = region.ownerDocument;
  if (!region.isConnected || !doc.hasFocus() || doc.activeElement !== doc.body) return;
  // A blur handler can move focus into an outer shadow tree while the document still reports body.
  let tree = region.getRootNode();
  while (tree !== doc) {
    const shadow = tree as ShadowRoot;
    if (shadow.activeElement) return;
    tree = shadow.host.getRootNode();
  }
  if (region.contains(button)) {
    button.focus({ preventScroll: true });
    return;
  }

  // Prefer the next surviving session in the previous order, then the nearest predecessor.
  const index = rows.indexOf(button);
  const neighbors = rows.slice(index + 1).concat(rows.slice(0, index).reverse());
  const target = neighbors.find(row => region.contains(row)) ?? region.querySelector('button') ?? region;
  target.focus();
}
