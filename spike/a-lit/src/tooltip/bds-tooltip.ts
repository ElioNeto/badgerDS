import { LitElement, css, html } from 'lit';
import { define, tokens } from '../shared.js';

/**
 * Tooltip around one trigger (the slotted element). Shows on focus and hover, hides on blur, on mouse
 * leave and on Esc (without moving focus). The bubble is `[role="tooltip"]`, `hidden` when not shown.
 */
export class BdsTooltip extends LitElement {
  static override properties = {
    content: { type: String },
    visible: { state: true },
  };
  static override styles = [
    tokens,
    css`
      :host {
        display: inline-block;
        position: relative;
      }
      [role='tooltip'] {
        position: absolute;
        top: 100%;
        left: 0;
        z-index: 10;
        margin-top: 4px;
        padding: 2px var(--bds-space);
        white-space: nowrap;
        color: var(--bds-color-bg);
        background: var(--bds-color-fg);
        border-radius: var(--bds-radius);
      }
      [role='tooltip'][hidden] {
        display: none;
      }
    `,
  ];
  declare content: string;
  declare visible: boolean;
  #focused = false;
  #hovered = false;

  constructor() {
    super();
    this.content = '';
    this.visible = false;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.addEventListener('focusin', this.#onFocusIn);
    this.addEventListener('focusout', this.#onFocusOut);
    this.addEventListener('mouseenter', this.#onEnter);
    this.addEventListener('mouseleave', this.#onLeave);
  }
  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.removeEventListener('focusin', this.#onFocusIn);
    this.removeEventListener('focusout', this.#onFocusOut);
    this.removeEventListener('mouseenter', this.#onEnter);
    this.removeEventListener('mouseleave', this.#onLeave);
    document.removeEventListener('keydown', this.#onKeydown, true);
  }

  #show(): void {
    this.visible = true;
    document.addEventListener('keydown', this.#onKeydown, true);
  }
  #hide(): void {
    this.visible = false;
    document.removeEventListener('keydown', this.#onKeydown, true);
  }
  #onFocusIn = (): void => {
    this.#focused = true;
    this.#show();
  };
  #onFocusOut = (): void => {
    this.#focused = false;
    if (!this.#hovered) this.#hide();
  };
  #onEnter = (): void => {
    this.#hovered = true;
    this.#show();
  };
  #onLeave = (): void => {
    this.#hovered = false;
    if (!this.#focused) this.#hide();
  };
  #onKeydown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && this.visible) this.#hide();
  };

  // The trigger lives in the light DOM, so an id reference into this shadow root would not resolve:
  // the description goes on the trigger as `aria-description` (spike limitation, see the report).
  #describeTrigger = (): void => {
    const trigger = this.renderRoot.querySelector('slot')?.assignedElements()[0];
    if (!trigger) return;
    if (this.content) trigger.setAttribute('aria-description', this.content);
    else trigger.removeAttribute('aria-description');
  };

  override render() {
    return html`<slot @slotchange=${this.#describeTrigger}></slot>
      <span part="tooltip" role="tooltip" ?hidden=${!this.visible}>${this.content}</span>`;
  }

  protected override updated(): void {
    this.#describeTrigger();
  }
}

define('bds-tooltip', BdsTooltip);
declare global {
  interface HTMLElementTagNameMap {
    'bds-tooltip': BdsTooltip;
  }
}
