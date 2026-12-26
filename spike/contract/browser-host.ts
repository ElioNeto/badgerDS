// Host over a real browser (Vitest browser mode, Playwright provider). Used by the clean consumers
// only; the contract tests never import this file. Keys are sent by the browser itself.
import { userEvent } from 'vitest/browser';
import type { FormModelState, FormState, Host, MountOptions } from './scenarios';

/** What a framework harness returns after mounting a fixture into the container. */
export type Mounted = {
  form(): FormModelState;
  unmount(): void | Promise<void>;
};

export type MountFn = (options: MountOptions, container: HTMLElement) => Promise<Mounted>;

export type DomHost = Host & { dispose(): Promise<void> };

type FieldElement = HTMLElement & { value?: string; touched?: boolean; disabled?: boolean; validity?: { valid: boolean } };

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`element #${id} not found in the mounted fixture`);
  return el;
}

/** First match in the document, looking through open shadow roots. */
function deepQuery(selector: string, root: Document | ShadowRoot = document): HTMLElement | null {
  const direct = root.querySelector<HTMLElement>(selector);
  if (direct) return direct;
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (el.shadowRoot) {
      const found = deepQuery(selector, el.shadowRoot);
      if (found) return found;
    }
  }
  return null;
}

/** Parent in the flat tree: slot, then DOM parent, then shadow host. */
function parentOf(node: Node): Node | null {
  return (node as Element).assignedSlot ?? node.parentNode ?? (node as ShadowRoot).host ?? null;
}

/** Effective visibility: exists, no hidden or aria-hidden up the tree, and actually rendered. */
function isVisible(el: HTMLElement | null): boolean {
  if (!el) return false;
  for (let node: Node | null = el; node; node = parentOf(node)) {
    if (node instanceof HTMLElement && (node.hidden || node.hasAttribute('aria-hidden'))) return false;
  }
  const style = getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && el.getClientRects().length > 0;
}

function deepActiveElement(): Element | null {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

function containsDeep(container: Element, target: Element | null): boolean {
  for (let node: Node | null = target; node; node = parentOf(node)) {
    if (node === container) return true;
  }
  return false;
}

const DIALOG = '[role="dialog"], dialog[open]';
const TOOLTIP = '[role="tooltip"]';

export function createDomHost(mountFn: MountFn): DomHost {
  let container: HTMLElement | null = null;
  let mounted: Mounted | null = null;

  async function dispose(): Promise<void> {
    await mounted?.unmount();
    container?.remove();
    mounted = null;
    container = null;
  }

  return {
    async mount(options) {
      await dispose();
      container = document.createElement('div');
      document.body.append(container);
      mounted = await mountFn(options, container);
    },
    async type(id, text) {
      byId(id).focus(); // a disabled element ignores focus, so typing goes nowhere
      await userEvent.keyboard(text);
    },
    async press(key, targetId) {
      if (targetId) byId(targetId).focus();
      await userEvent.keyboard(`{${key}}`);
    },
    async blur(id) {
      byId(id).blur();
    },
    async activeElementId() {
      return deepActiveElement()?.id || null;
    },
    async formState(): Promise<FormState> {
      if (!mounted) throw new Error('nothing mounted');
      const field = document.getElementById('field') as FieldElement | null;
      return {
        element: {
          value: field?.value ?? '',
          touched: field?.touched ?? false,
          valid: field?.validity?.valid ?? false,
          disabled: field?.disabled ?? false,
        },
        form: mounted.form(),
        ui: {
          dialogVisible: isVisible(deepQuery(DIALOG)),
          focusInDialog: (() => {
            const dialog = deepQuery(DIALOG);
            return !!dialog && containsDeep(dialog, deepActiveElement());
          })(),
          tooltipVisible: isVisible(deepQuery(TOOLTIP)),
        },
      };
    },
    dispose,
  };
}
