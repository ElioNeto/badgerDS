import { LitElement, css, html } from 'lit';
import { define, tokens } from '../shared.js';

/** Button that also submits or resets its form, because it is form-associated. */
export class BdsButton extends LitElement {
  static formAssociated = true;
  static override shadowRootOptions: ShadowRootInit = { mode: 'open', delegatesFocus: true };
  static override properties = {
    type: { type: String, reflect: true },
    disabled: { type: Boolean, reflect: true },
  };
  static override styles = [
    tokens,
    css`
      :host {
        display: inline-block;
      }
      button {
        font: inherit;
        color: var(--bds-color-fg);
        background: var(--bds-color-bg);
        border: 1px solid var(--bds-color-border);
        border-radius: var(--bds-radius);
        padding: calc(var(--bds-space) / 2) var(--bds-space);
        cursor: pointer;
      }
      button:focus-visible {
        outline: 2px solid var(--bds-color-focus);
        outline-offset: 2px;
      }
      button:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
    `,
  ];
  declare type: 'button' | 'submit' | 'reset';
  declare disabled: boolean;
  readonly #internals = this.attachInternals();

  constructor() {
    super();
    this.type = 'button';
    this.disabled = false;
  }

  #onClick = (): void => {
    if (this.disabled) return;
    const form = this.#internals.form;
    if (this.type === 'submit') form?.requestSubmit();
    else if (this.type === 'reset') form?.reset();
  };

  override render() {
    return html`<button part="button" type="button" ?disabled=${this.disabled} @click=${this.#onClick}><slot></slot></button>`;
  }
}

define('bds-button', BdsButton);
declare global {
  interface HTMLElementTagNameMap {
    'bds-button': BdsButton;
  }
}
