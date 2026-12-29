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
  if (!region.isConnected || region.ownerDocument.activeElement !== region.ownerDocument.body) return;
  if (region.contains(button)) {
    button.focus({ preventScroll: true });
    return;
  }

  // Prefer the next surviving session in the previous order, then the nearest predecessor.
  const index = rows.indexOf(button);
  const target = rows.find((row, i) => i > index && region.contains(row))
    ?? rows.findLast((row, i) => i < index && region.contains(row))
    ?? region.querySelector('button') ?? region;
  target.focus();
}
