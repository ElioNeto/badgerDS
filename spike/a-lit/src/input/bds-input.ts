import { LitElement, css, html } from 'lit';
import { define, tokens } from '../shared.js';

/**
 * Text input, form-associated through ElementInternals: submits `name=value`, reports validity
 * (required), resets through `formResetCallback`, follows `disabled` and `formDisabledCallback`.
 * The state lives on the element (`value`, `touched`, `validity`), so a host framework can mirror it
 * but never has to be the source of truth.
 */
export class BdsInput extends LitElement {
  static formAssociated = true;
  static override shadowRootOptions: ShadowRootInit = { mode: 'open', delegatesFocus: true };
  static override properties = {
    name: { type: String, reflect: true },
    type: { type: String, reflect: true },
    placeholder: { type: String },
    required: { type: Boolean, reflect: true, noAccessor: true },
    disabled: { type: Boolean, reflect: true },
    touched: { type: Boolean, reflect: true },
    defaultValue: { type: String, attribute: 'default-value' },
  };
  static override styles = [
    tokens,
    css`
      :host {
        display: inline-block;
      }
      input {
        box-sizing: border-box;
        width: 100%;
        font: inherit;
        color: var(--bds-color-fg);
        background: var(--bds-color-bg);
        border: 1px solid var(--bds-color-border);
        border-radius: var(--bds-radius);
        padding: calc(var(--bds-space) / 2) var(--bds-space);
      }
      input:focus-visible {
        outline: 2px solid var(--bds-color-focus);
        outline-offset: 1px;
      }
      input:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
      :host([touched]:invalid) input {
        border-color: var(--bds-color-invalid);
      }
    `,
  ];

  declare name: string;
  declare type: string;
  declare placeholder: string;
  declare disabled: boolean;
  declare touched: boolean;
  declare defaultValue: string;
  #value = '';
  #required = false;
  #fieldsetDisabled = false;
  readonly #internals = this.attachInternals();

  constructor() {
    super();
    this.name = '';
    this.type = 'text';
    this.placeholder = '';
    this.disabled = false;
    this.touched = false;
    this.defaultValue = '';
    // an untouched named field still submits `name=`, and starts with the right validity
    this.#internals.setFormValue('');
    this.#syncValidity();
  }

  get required(): boolean {
    return this.#required;
  }
  set required(next: boolean) {
    const old = this.#required;
    this.#required = !!next;
    this.#syncValidity();
    this.requestUpdate('required', old);
  }

  get value(): string {
    return this.#value;
  }
  set value(next: string) {
    const old = this.#value;
    this.#value = next == null ? '' : String(next);
    this.#internals.setFormValue(this.#value);
    this.#syncValidity();
    this.requestUpdate('value', old);
  }

  get form(): HTMLFormElement | null {
    return this.#internals.form;
  }
  get validity(): ValidityState {
    this.#syncValidity();
    return this.#internals.validity;
  }
  get validationMessage(): string {
    this.#syncValidity();
    return this.#internals.validationMessage;
  }
  get willValidate(): boolean {
    return this.#internals.willValidate;
  }
  checkValidity(): boolean {
    this.#syncValidity();
    return this.#internals.checkValidity();
  }
  reportValidity(): boolean {
    this.#syncValidity();
    return this.#internals.reportValidity();
  }
  override focus(options?: FocusOptions): void {
    if (this.#isDisabled) return;
    this.#field?.focus(options);
  }
  override blur(): void {
    this.#field?.blur();
  }

  get #isDisabled(): boolean {
    return this.disabled || this.#fieldsetDisabled;
  }
  get #field(): HTMLInputElement | null {
    return this.renderRoot?.querySelector('input') ?? null;
  }

  // Synchronous on purpose: reading validity right after a property change must not wait for a render.
  #syncValidity(): void {
    if (this.required && this.#value === '') {
      this.#internals.setValidity({ valueMissing: true }, 'Fill in this field.', this.#field ?? undefined);
    } else {
      this.#internals.setValidity({});
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.#value === '' && this.defaultValue !== '') this.value = this.defaultValue;
    this.#syncValidity();
  }

  protected override willUpdate(): void {
    this.#syncValidity();
  }

  // Form lifecycle callbacks
  formResetCallback(): void {
    this.value = this.defaultValue;
    this.touched = false;
  }
  formDisabledCallback(disabled: boolean): void {
    this.#fieldsetDisabled = disabled;
    this.requestUpdate();
  }
  formStateRestoreCallback(state: string): void {
    this.value = state;
  }

  #onInput = (e: Event): void => {
    this.value = (e.target as HTMLInputElement).value;
    this.#syncValidity();
    // the native `input` event is composed and reaches the host retargeted: nothing to re-dispatch
  };
  #onChange = (): void => {
    // the native `change` event does not cross the shadow boundary
    this.dispatchEvent(new Event('change', { bubbles: true }));
  };
  #onBlur = (): void => {
    this.touched = true;
  };
  #onKeydown = (e: KeyboardEvent): void => {
    if (e.key === 'Enter' && !e.defaultPrevented) this.#internals.form?.requestSubmit();
  };

  override render() {
    return html`<input
      part="input"
      .value=${this.#value}
      type=${this.type}
      placeholder=${this.placeholder}
      ?required=${this.required}
      ?disabled=${this.#isDisabled}
      @input=${this.#onInput}
      @change=${this.#onChange}
      @blur=${this.#onBlur}
      @keydown=${this.#onKeydown}
    />`;
  }
}

define('bds-input', BdsInput);
declare global {
  interface HTMLElementTagNameMap {
    'bds-input': BdsInput;
  }
}
