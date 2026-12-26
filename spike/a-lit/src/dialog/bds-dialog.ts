import { LitElement, css, html } from 'lit';
import { define, deepActiveElement, tokens } from '../shared.js';
import { activeStopIndex, focusWhenReady, isCurrentCandidate, isTabStop, type FocusCandidate } from './tab-order.js';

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
        background: var(--bds-color-backdrop);
      }
    `,
  ];
  declare open: boolean;
  #returnTo: HTMLElement | null = null;
  /** Changes on every open and close, so a pending focus from an earlier opening is ignored. */
  #opening = 0;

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
    const found = roots.flatMap((el) => [el, ...el.querySelectorAll<HTMLElement>('*')]).filter(isTabStop);
    return found.filter((el) => el.getClientRects().length > 0);
  }

  protected override updated(changed: Map<string, unknown>): void {
    if (!changed.has('open')) return;
    const dialog = this.#dialog;
    if (!dialog) return;
    if (this.open && !dialog.open) {
      this.#returnTo = deepActiveElement();
      dialog.showModal();
      const opening = ++this.#opening;
      // a Lit child opened in the same turn has no inner control until its first render
      focusWhenReady(
        this.#focusables()[0] as FocusCandidate | undefined,
        () => opening === this.#opening && this.open && !!this.#dialog?.open,
        (c) => isCurrentCandidate(this.#focusables(), c),
      );
    } else if (!this.open && dialog.open) {
      this.#opening++;
      dialog.close();
    }
  }

  #onClose = (): void => {
    // Esc (or dialog.close()) closed the native dialog: mirror it and give focus back
    this.#opening++;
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
    const at = activeStopIndex(items, deepActiveElement());
    const last = items.length - 1;
    // the active stop is found through the composed tree, so a control inside a delegating host counts
    if (e.shiftKey && (at <= 0)) {
      e.preventDefault();
      items[last]!.focus();
    } else if (!e.shiftKey && (at === -1 || at === last)) {
      e.preventDefault();
      items[0]!.focus();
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
