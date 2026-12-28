// Glyphs of the icon: hand-drawn geometric paths on a 24x24 grid, stroked (never filled) with currentColor by
// icon.css. One entry per name of the icon contract, in its order. This file is identical in packages/react and
// packages/angular; the parity suite in packages/contract fails if the two copies differ.

/** Every icon name, in the order of the contract. */
export const ICON_NAMES = ['check', 'indeterminate', 'chevron-down', 'chevron-right', 'close', 'info', 'warning', 'error', 'arrow-up', 'arrow-down', 'search'] as const;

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
};
