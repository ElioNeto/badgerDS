// Spike CSS variables with neutral defaults; the real tokens do not exist yet.
import { css } from 'lit';

export const tokens = css`
  :host {
    --bds-color-fg: CanvasText;
    --bds-color-bg: Canvas;
    --bds-color-border: GrayText;
    --bds-color-focus: Highlight;
    --bds-color-backdrop: color-mix(in srgb, CanvasText 40%, transparent);
    --bds-color-invalid: #b00020;
    --bds-radius: 4px;
    --bds-space: 8px;
  }
`;

/** Deepest active element, looking through open shadow roots. */
export function deepActiveElement(): HTMLElement | null {
  let active = document.activeElement as HTMLElement | null;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement as HTMLElement;
  return active;
}

export function define(tag: string, ctor: CustomElementConstructor): void {
  if (!customElements.get(tag)) customElements.define(tag, ctor);
}
