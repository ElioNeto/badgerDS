import { LitElement, css, html } from 'lit';
import { define, deepActiveElement, tokens } from '../shared.js';

const FOCUSABLE =
  'a[href], button, input, select, textarea, bds-input, bds-button, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

/**
 * Modal dialog over the native <dialog> (showModal): top layer, inert page, Esc closes. Focus moves to
 * the first focusable slotted element on open, Tab cycles inside, and focus returns to the element that
 * had it before opening. Emits `close` from the host (the native one does not leave the shadow root).
 */
export class BdsDialog extends LitElement {
  static override properties = { open: { type: Boolean, reflect: true } };
  static override styles = [
    tokens,
    css`
      :host {
        display: contents;
      }
      dialog {
        color: var(--bds-color-fg);
        background: var(--bds-color-bg);
        border: 1px solid var(--bds-color-border);
        border-radius: var(--bds-radius);
        padding: calc(var(--bds-space) * 2);
      }
      dialog::backdrop {
        background: rgb(0 0 0 / 0.4);
      }
    `,
  ];
  declare open: boolean;
  #returnTo: HTMLElement | null = null;

  constructor() {
    super();
    this.open = false;
  }

  get #dialog(): HTMLDialogElement | null {
    return this.renderRoot?.querySelector('dialog') ?? null;
  }

  #focusables(): HTMLElement[] {
    const slot = this.renderRoot.querySelector('slot');
    const roots = (slot?.assignedElements({ flatten: true }) ?? []) as HTMLElement[];
    const found = roots.flatMap((el) => [...(el.matches(FOCUSABLE) ? [el] : []), ...el.querySelectorAll<HTMLElement>(FOCUSABLE)]);
    return found.filter((el) => !el.hasAttribute('disabled') && el.getClientRects().length > 0);
  }

  protected override updated(changed: Map<string, unknown>): void {
    if (!changed.has('open')) return;
    const dialog = this.#dialog;
    if (!dialog) return;
    if (this.open && !dialog.open) {
      this.#returnTo = deepActiveElement();
      dialog.showModal();
      this.#focusables()[0]?.focus();
    } else if (!this.open && dialog.open) {
      dialog.close();
    }
  }

  #onClose = (): void => {
    // Esc (or dialog.close()) closed the native dialog: mirror it and give focus back
    const wasOpen = this.open;
    this.open = false;
    this.#returnTo?.focus();
    this.#returnTo = null;
    if (wasOpen) this.dispatchEvent(new Event('close', { bubbles: true, composed: true }));
  };

  #onKeydown = (e: KeyboardEvent): void => {
    if (e.key !== 'Tab') return;
    const items = this.#focusables();
    if (items.length === 0) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = deepActiveElement();
    if (e.shiftKey && (active === first || !items.includes(active as HTMLElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !items.includes(active as HTMLElement))) {
      e.preventDefault();
      first.focus();
    }
  };

  override render() {
    return html`<dialog part="dialog" role="dialog" aria-modal="true" @close=${this.#onClose} @keydown=${this.#onKeydown}>
      <slot></slot>
    </dialog>`;
  }
}

define('bds-dialog', BdsDialog);
declare global {
  interface HTMLElementTagNameMap {
    'bds-dialog': BdsDialog;
  }
}
