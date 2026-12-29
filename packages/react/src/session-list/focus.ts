export interface SessionFocus {
  region: HTMLElement;
  button: HTMLButtonElement;
  rows: HTMLButtonElement[];
}

export function captureSessionFocus(region: HTMLElement | null): SessionFocus | null {
  if (!region) return null;
  const doc = region.ownerDocument;
  const root = region.getRootNode();
  // The document exposes the host when focus is inside a shadow tree.
  const active = doc.defaultView && root instanceof doc.defaultView.ShadowRoot
    ? root.activeElement : doc.activeElement;
  if (!active || !region.contains(active)) return null;
  const button = active.closest('button');
  if (!button || button !== active) return null;
  return { region, button, rows: Array.from(region.querySelectorAll('button')) };
}

export function restoreSessionFocus(snapshot: SessionFocus | null): void {
  if (!snapshot) return;
  const { region, button, rows } = snapshot;
  if (!region.isConnected || region.ownerDocument.activeElement !== region.ownerDocument.body) return;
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
