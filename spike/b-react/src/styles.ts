// Minimal spike CSS. Every color, radius and spacing default is declared once, as a neutral --bds-*
// variable on :root (zero specificity, so any ancestor can override); rules only read the variables.
// No fonts, no brand colors. Injected once per document when a component module loads (the package
// is marked as side-effectful).
export const css = `
:where(:root) {
  --bds-color-text: CanvasText;
  --bds-color-surface: Canvas;
  --bds-color-border: GrayText;
  --bds-color-focus: Highlight;
  --bds-color-backdrop: color-mix(in srgb, CanvasText 40%, transparent);
  --bds-border-width: 1px;
  --bds-focus-width: 2px;
  --bds-focus-offset: 1px;
  --bds-disabled-opacity: 0.6;
  --bds-radius: 4px;
  --bds-space: 0.25rem 0.5rem;
}
.bds-button, .bds-input, .bds-dialog, .bds-tooltip-bubble { color: var(--bds-color-text); background: var(--bds-color-surface); border: var(--bds-border-width) solid var(--bds-color-border); border-radius: var(--bds-radius); }
.bds-button, .bds-input, .bds-tooltip-bubble { padding: var(--bds-space); }
.bds-button, .bds-input { font: inherit; }
.bds-input:focus-visible, .bds-button:focus-visible { outline: var(--bds-focus-width) solid var(--bds-color-focus); outline-offset: var(--bds-focus-offset); }
.bds-input:disabled, .bds-button:disabled { opacity: var(--bds-disabled-opacity); }
.bds-dialog::backdrop { background: var(--bds-color-backdrop); }
.bds-tooltip { position: relative; display: inline-block; }
.bds-tooltip-bubble { position: absolute; top: 100%; left: 0; z-index: 1; white-space: nowrap; }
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
