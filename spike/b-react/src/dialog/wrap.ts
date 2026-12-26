// The platform keeps focus inside a modal dialog but lets Tab leave through the browser UI at the
// edges instead of cycling. This is the minimal wrap: pure, so it needs no browser to test.

/** The element to focus when Tab (or Shift+Tab) would leave the dialog, or null to let the platform move focus. */
export function wrapTarget<T>(stops: readonly T[], active: T | null, shift: boolean): T | null {
  if (stops.length === 0) return null;
  const first = stops[0] as T;
  const last = stops[stops.length - 1] as T;
  if (shift) return active === first || active === null || !stops.includes(active) ? last : null;
  return active === last || active === null || !stops.includes(active) ? first : null;
}

const CANDIDATES = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable=""], [contenteditable="true"]';

/** Elements Tab can land on, in DOM order (positive tabindex ordering is not modelled). */
export function tabStops(dialog: HTMLElement): HTMLElement[] {
  return [...dialog.querySelectorAll<HTMLElement>(CANDIDATES)].filter(
    (el) =>
      !el.matches(':disabled, [inert] *, [inert]') &&
      !(el instanceof HTMLInputElement && el.type === 'hidden') &&
      el.tabIndex >= 0 &&
      el.getClientRects().length > 0,
  );
}
