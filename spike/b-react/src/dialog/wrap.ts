// The platform keeps focus inside a modal dialog but lets Tab leave through the browser UI at the
// edges instead of cycling. This is the minimal wrap. The selection and ordering logic is pure (a probe
// supplies the DOM facts), so it can be tested without a browser; the DOM probe is exercised in a real one.

export type TabProbe<T> = {
  tabIndex(el: T): number;
  /** disabled, inert or a hidden input: never a Tab stop. */
  blocked(el: T): boolean;
  /** effectively rendered: no display:none, visibility:hidden or hidden ancestor. */
  visible(el: T): boolean;
};

/** Effectively tabbable candidates in Tab order: positive tabindex first (ascending, stable), then the rest in DOM order. */
export function collectTabStops<T>(candidates: readonly T[], probe: TabProbe<T>): T[] {
  const stops = candidates.filter((el) => probe.tabIndex(el) >= 0 && !probe.blocked(el) && probe.visible(el));
  const positive = stops.filter((el) => probe.tabIndex(el) > 0).sort((a, b) => probe.tabIndex(a) - probe.tabIndex(b));
  return [...positive, ...stops.filter((el) => probe.tabIndex(el) === 0)];
}

/**
 * The element to focus when Tab (or Shift+Tab) would leave the dialog, or null to let the platform move
 * focus. Focus that is not on a stop (outside, or programmatic on a non-stop) is left alone.
 */
export function wrapTarget<T>(stops: readonly T[], active: T | null, shift: boolean): T | null {
  if (active === null || !stops.includes(active)) return null;
  const first = stops[0] as T;
  const last = stops[stops.length - 1] as T;
  if (shift) return active === first ? last : null;
  return active === last ? first : null;
}

const CANDIDATES = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable=""], [contenteditable="true"]';

export function tabStops(dialog: HTMLElement): HTMLElement[] {
  return collectTabStops([...dialog.querySelectorAll<HTMLElement>(CANDIDATES)], {
    tabIndex: (el) => el.tabIndex,
    blocked: (el) => el.matches(':disabled, [inert], [inert] *') || (el instanceof HTMLInputElement && el.type === 'hidden'),
    visible: (el) => el.checkVisibility({ checkVisibilityCSS: true }) && el.getClientRects().length > 0,
  });
}

/** The tab stop that holds focus: the active element itself, else the nearest ancestor (or shadow host) that is a stop. */
export function activeStop(stops: readonly HTMLElement[], active: Element | null): HTMLElement | null {
  for (let node: Node | null = active; node; node = node.parentNode ?? (node as ShadowRoot).host ?? null) {
    if (node instanceof HTMLElement && stops.includes(node)) return node;
  }
  return null;
}
