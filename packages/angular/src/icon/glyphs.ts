// Glyphs of the icon: hand-drawn geometric paths on a 24x24 grid, stroked (never filled) with currentColor by
// icon.css. One entry per name of the icon contract, in its order. This file is identical in packages/react and
// packages/angular; the parity suite in packages/contract fails if the two copies differ.

/**
 * The glyph of each agent state (ADR-0002). PROVISIONAL names, pending the author's confirmation: renaming a glyph is
 * its line here (in both copies) plus the same line in icon.contract.ts of packages/contract.
 */
export const STATE_ICON_NAMES = {
  running: 'state-running',
  'awaiting-approval': 'state-awaiting-approval',
  denied: 'state-denied',
  'limit-reached': 'state-limit-reached',
  done: 'state-done',
  'account-switched': 'state-account-switched',
} as const;

/** Every icon name, in the order of the contract: the generic glyphs, then the agent-state ones. */
export const ICON_NAMES = [
  'check',
  'indeterminate',
  'chevron-down',
  'chevron-right',
  'close',
  'info',
  'warning',
  'error',
  'arrow-up',
  'arrow-down',
  'search',
  STATE_ICON_NAMES.running,
  STATE_ICON_NAMES['awaiting-approval'],
  STATE_ICON_NAMES.denied,
  STATE_ICON_NAMES['limit-reached'],
  STATE_ICON_NAMES.done,
  STATE_ICON_NAMES['account-switched'],
] as const;

export type IconName = (typeof ICON_NAMES)[number];

/** The `d` of each path of a glyph. A zero-length segment (`h0.01`) draws a round dot. */
export const ICON_GLYPHS: { readonly [name in IconName]: readonly string[] } = {
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  indeterminate: ['M6 12h12'],
  'chevron-down': ['M6 9l6 6 6-6'],
  'chevron-right': ['M9 6l6 6-6 6'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  info: ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0', 'M12 11v6', 'M12 7.5h0.01'],
  warning: ['M12 3.5L2.5 20h19z', 'M12 10v4.5', 'M12 17.5h0.01'],
  error: ['M8.3 3h7.4L21 8.3v7.4L15.7 21H8.3L3 15.7V8.3z', 'M12 7.5v5.5', 'M12 16.5h0.01'],
  'arrow-up': ['M12 19V5', 'M6 11l6-6 6 6'],
  'arrow-down': ['M12 5v14', 'M6 13l6 6 6-6'],
  search: ['M4 10.5a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0', 'M15.5 15.5L20 20'],
  // Agent states: each has an outer shape of its own (ADR-0002), checked by state-badge.glyphs.browser.ts.
  // running: an open three-quarter arc (a spinner).
  [STATE_ICON_NAMES.running]: ['M12 4a8 8 0 1 1-8 8'],
  // awaiting-approval: an hourglass, two triangles tip to tip.
  [STATE_ICON_NAMES['awaiting-approval']]: ['M7 3h10L7 21h10z'],
  // denied: a full circle crossed by a slash.
  [STATE_ICON_NAMES.denied]: ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0', 'M5.6 5.6l12.8 12.8'],
  // limit-reached: an arrow stopped under a ceiling.
  [STATE_ICON_NAMES['limit-reached']]: ['M4 4h16', 'M12 20V9', 'M7 13l5-5 5 5'],
  // done: a check mark.
  [STATE_ICON_NAMES.done]: ['M4 12.5l5 5L20 6.5'],
  // account-switched: two arrows in opposite directions.
  [STATE_ICON_NAMES['account-switched']]: ['M4 8h15', 'M15 4l4 4-4 4', 'M20 16H5', 'M9 12l-4 4 4 4'],
};
