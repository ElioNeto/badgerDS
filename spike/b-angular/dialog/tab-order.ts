const CANDIDATES = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable=""], [contenteditable="true"]';

export function tabStops(dialog: HTMLDialogElement): HTMLElement[] {
  return [...dialog.querySelectorAll<HTMLElement>(CANDIDATES)].filter(
    (element) =>
      !element.matches(':disabled, [inert], [inert] *, input[type="hidden"]') &&
      element.tabIndex >= 0 &&
      element.getClientRects().length > 0 &&
      getComputedStyle(element).visibility === 'visible',
  );
}

// Tab within the dialog stays native. Wrap where Chromium would move focus to the browser UI.
export function wrapTarget<T>(stops: readonly T[], active: T | null, backwards: boolean): T | null {
  if (!stops.length) return null;
  const edge = backwards ? stops[0] : stops[stops.length - 1];
  if (active !== edge && active !== null && stops.includes(active)) return null;
  return backwards ? stops[stops.length - 1] : stops[0];
}
