export interface SessionFocus {
  region: HTMLElement;
  button: HTMLButtonElement;
  rows: HTMLButtonElement[];
}

export function captureSessionFocus(region: HTMLElement | null): SessionFocus | null {
  const button = region?.querySelector<HTMLButtonElement>('button:focus');
  if (!region || !button) return null;
  return { region, button, rows: Array.from(region.querySelectorAll('button')) };
}

export function restoreSessionFocus(snapshot: SessionFocus | null): void {
  if (!snapshot) return;
  const { region, button, rows } = snapshot;
  const doc = region.ownerDocument;
  if (!region.isConnected || !doc.hasFocus() || doc.activeElement !== doc.body) return;
  // A shadow root reports null when removal leaves no focused row.
  const root = region.getRootNode() as Document | ShadowRoot;
  if (root !== doc && root.activeElement) return;
  if (region.contains(button)) {
    button.focus({ preventScroll: true });
    return;
  }

  // Prefer the next surviving session in the previous order, then the nearest predecessor.
  const index = rows.indexOf(button);
  for (let i = index + 1; i < rows.length; i++) {
    const row = rows[i];
    if (region.contains(row)) {
      row.focus();
      return;
    }
  }
  for (let i = index - 1; i >= 0; i--) {
    const row = rows[i];
    if (region.contains(row)) {
      row.focus();
      return;
    }
  }
  const target = region.querySelector('button') ?? region;
  target.focus();
}
