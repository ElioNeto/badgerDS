// Minimal spike CSS: neutral variables with system-color defaults, no fonts, no brand colors.
// Injected once per document when a component module loads (the package is marked as side-effectful).
export const css = `
.bds-button, .bds-input { font: inherit; color: var(--bds-color-text, CanvasText); background: var(--bds-color-surface, Canvas); border: 1px solid var(--bds-color-border, GrayText); border-radius: var(--bds-radius, 4px); padding: var(--bds-space, 0.25rem 0.5rem); }
.bds-input:focus-visible, .bds-button:focus-visible { outline: 2px solid var(--bds-color-focus, Highlight); outline-offset: 1px; }
.bds-input:disabled, .bds-button:disabled { opacity: 0.6; }
.bds-dialog { color: var(--bds-color-text, CanvasText); background: var(--bds-color-surface, Canvas); border: 1px solid var(--bds-color-border, GrayText); border-radius: var(--bds-radius, 4px); }
.bds-dialog::backdrop { background: var(--bds-color-backdrop, color-mix(in srgb, CanvasText 40%, transparent)); }
.bds-tooltip { position: relative; display: inline-block; }
.bds-tooltip-bubble { position: absolute; top: 100%; left: 0; z-index: 1; padding: 0.25rem 0.5rem; white-space: nowrap; color: var(--bds-color-text, CanvasText); background: var(--bds-color-surface, Canvas); border: 1px solid var(--bds-color-border, GrayText); border-radius: var(--bds-radius, 4px); }
.bds-tooltip-bubble[hidden] { display: none; }
`;

const STYLE_ID = 'bds-b-react-styles';

export function injectStyles(doc: Document | undefined = typeof document === 'undefined' ? undefined : document): void {
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = css;
  doc.head.append(style);
}

injectStyles();
