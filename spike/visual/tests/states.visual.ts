// Visual states of the spike components: Dialog open, Input focused, Input invalid, Tooltip visible.
// Driven with real keyboard events through the same window.__badger.mount hook the consumers use.
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';

declare const __VARIANT__: string;
type Mount = (options: { mode: string; fixture: string; disabled?: boolean }, container: HTMLElement) => Promise<{ unmount(): void | Promise<void> }>;

function loadBundle(): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.type = 'module';
    script.src = '/main.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load /main.js of the variant page'));
    document.head.append(script);
  });
}

const framework = __VARIANT__.endsWith('angular') ? 'angular' : 'react';
const formMode = framework === 'angular' ? 'angular-reactive' : 'react-uncontrolled';

let container: HTMLElement | undefined;
let unmount: (() => void | Promise<void>) | undefined;

async function mountFixture(fixture: 'form' | 'dialog' | 'tooltip'): Promise<void> {
  const mount = (window as unknown as { __badger?: { mount: Mount } }).__badger?.mount;
  if (!mount) throw new Error('window.__badger.mount is missing: the variant page did not load');
  container = document.createElement('div');
  container.style.cssText = 'position:fixed;inset:0;padding:24px;box-sizing:border-box;background:#1f1f1f';
  document.body.append(container);
  unmount = (await mount({ mode: formMode, fixture }, container)).unmount;
}

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`element #${id} not found in the mounted fixture`);
  return el;
}

function deepQueryAll(selector: string, root: Document | ShadowRoot = document): HTMLElement[] {
  const found = [...root.querySelectorAll<HTMLElement>(selector)];
  for (const el of root.querySelectorAll<HTMLElement>('*')) if (el.shadowRoot) found.push(...deepQueryAll(selector, el.shadowRoot));
  return found;
}

const shown = (selector: string) => deepQueryAll(selector).some((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');

/** The element that really has focus, looking through open shadow roots. */
function deepActive(): Element | null {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

/** True when `target` is `root` or lies inside it, crossing shadow boundaries. */
function containsDeep(root: Element, target: Element | null): boolean {
  for (let node: Node | null = target; node; node = (node as Element).assignedSlot ?? node.parentNode ?? (node as ShadowRoot).host ?? null) if (node === root) return true;
  return false;
}

type Field = HTMLElement & { value?: string; touched?: boolean; validity?: { valid: boolean } };

const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

async function settle(): Promise<void> {
  await document.fonts.ready;
  for (let i = 0; i < 4; i++) await frame();
}

async function capture(name: string): Promise<void> {
  await settle();
  await expect.element(page.elementLocator(container!)).toMatchScreenshot(name);
}

beforeAll(async () => {
  // no caret blink, no running animation or transition: the capture must not depend on timing
  const style = document.createElement('style');
  style.textContent = '*,*::before,*::after{caret-color:transparent!important;animation:none!important;transition:none!important}';
  document.head.append(style);
  await loadBundle();
});

afterEach(async () => {
  await unmount?.();
  container?.remove();
  unmount = undefined;
  container = undefined;
});

describe(__VARIANT__, () => {
  it('dialog-open', async () => {
    await mountFixture('dialog');
    byId('dialog-trigger').focus();
    await userEvent.keyboard('{Enter}');
    await expect.poll(() => shown('[role="dialog"], dialog[open]')).toBe(true);
    await capture('dialog-open');
  });

  it('input-focused', async () => {
    await mountFixture('form');
    byId('field').focus();
    // the image must show the focused state: the real focus is on the field (or inside its shadow root)
    expect(containsDeep(byId('field'), deepActive()), 'focus is on #field').toBe(true);
    await capture('input-focused');
  });

  it('input-invalid', async () => {
    await mountFixture('form');
    byId('field').focus();
    await userEvent.keyboard('a');
    await userEvent.keyboard('{Backspace}');
    byId('field').blur();
    // the image must show the invalid state: touched, empty, and the platform/element validity says invalid
    // (B has no visual mark for it, so the state is asserted, not inferred from the picture)
    const field = byId('field') as Field;
    expect(containsDeep(field, deepActive()), 'focus left #field').toBe(false);
    expect(field.value, 'value is empty').toBe('');
    expect(field.touched, 'field is touched').toBe(true);
    expect(field.validity?.valid, 'required empty field is invalid').toBe(false);
    await capture('input-invalid');
  });

  it('tooltip-visible', async () => {
    await mountFixture('tooltip');
    byId('tooltip-before').focus();
    expect(shown('[role="tooltip"]'), 'tooltip hidden before Tab').toBe(false);
    await userEvent.keyboard('{Tab}');
    await expect.poll(() => shown('[role="tooltip"]')).toBe(true);
    expect(deepActive()?.id, 'focus is on the trigger').toBe('tooltip-trigger');
    await capture('tooltip-visible');
  });
});
