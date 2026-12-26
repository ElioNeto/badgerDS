// Host over a real browser (Vitest browser mode, Playwright provider). Used by the clean consumers
// only; the contract tests never import this file. Keys are sent by the browser itself.
import { userEvent } from 'vitest/browser';
import { anyVisible, parentOf, type NodeLike, type VisibilityEnv } from './visibility';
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

/** Every match in the document, looking through open shadow roots. */
function deepQueryAll(selector: string, root: Document | ShadowRoot = document): HTMLElement[] {
  const found = [...root.querySelectorAll<HTMLElement>(selector)];
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (el.shadowRoot) found.push(...deepQueryAll(selector, el.shadowRoot));
  }
  return found;
}

const domEnv: VisibilityEnv<HTMLElement> = {
  computedStyle: (el) => getComputedStyle(el),
  rectCount: (el) => el.getClientRects().length,
};

function deepActiveElement(): Element | null {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

function containsDeep(container: Element, target: Element | null): boolean {
  for (let node: NodeLike | null = target as NodeLike | null; node; node = parentOf(node)) {
    if (node === (container as NodeLike)) return true;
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
          // any matching occurrence counts: the first one may be a hidden template or stale copy
          dialogVisible: anyVisible(deepQueryAll(DIALOG), domEnv),
          focusInDialog: deepQueryAll(DIALOG).some((d) => anyVisible([d], domEnv) && containsDeep(d, deepActiveElement())),
          tooltipVisible: anyVisible(deepQueryAll(TOOLTIP), domEnv),
        },
      };
    },
    dispose,
  };
}
