// The color-blind criterion of ADR-0002 and its accepted exceptions, shared by the token test (color-blind.test.ts)
// and the rendered-badge tests of the component packages (state-badge.glyphs.browser.ts), so the numbers live here once.

/** The threshold of ADR-0002 (ΔE00, a hypothesis without source). Never lowered to make a pair pass. */
export const THRESHOLD = 10;

/** The six agent states, in the order of the tokens; the pairs are built in this order, after the accent. */
export const states = ['running', 'awaiting-approval', 'denied', 'limit-reached', 'done', 'account-switched'] as const;

/**
 * The 8 measurements below the threshold, which belong to 5 distinct pairs (accent/account-switched x2,
 * running/done x1, awaiting-approval/limit-reached x3, denied/limit-reached x1, denied/done x1), ACCEPTED BY THE AUTHOR as documented exceptions on 2026-12-27 (ADR-0002, sections
 * "Exceções" and "Decisão do autor"): `a|b|simulation` -> ΔE00. Conditions: each state keeps its own icon id and
 * label id (WCAG 1.4.1), F2 must prove them rendered (distinct glyph, visible label, check under simulated
 * protanopia/deuteranopia/tritanopia), and the glyph names are still placeholders. The test fails if a listed value changes (more than 0.01), if a pair
 * not listed falls below the threshold, or if a listed pair reaches the threshold (stale entry).
 */
export const knownBelowThreshold: Readonly<Record<string, number>> = {
  'accent|account-switched|protanopia': 0.6561,
  'accent|account-switched|deuteranopia': 5.5946,
  'running|done|tritanopia': 2.9225,
  'awaiting-approval|limit-reached|protanopia': 5.4123,
  'awaiting-approval|limit-reached|deuteranopia': 3.0262,
  'awaiting-approval|limit-reached|tritanopia': 4.7059,
  'denied|limit-reached|tritanopia': 6.2054,
  'denied|done|deuteranopia': 6.8812,
};

/** The 21 pairs: the blue/violet pair (accent, account-switched) first, then the accent with the other states, then the state pairs. */
export function pairs(): [string, string][] {
  const out: [string, string][] = [['accent', 'account-switched']];
  for (const state of states) if (state !== 'account-switched') out.push(['accent', state]);
  for (let i = 0; i < states.length; i += 1) for (let j = i + 1; j < states.length; j += 1) out.push([states[i]!, states[j]!]);
  return out;
}
