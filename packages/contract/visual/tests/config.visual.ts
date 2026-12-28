import { beforeAll, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { prepareVisualPage } from '../../src/visual-page';
import '../../../react/src/base.css';
import '@teamcode/badgerds-tokens/dist/tokens.css';

function mount(): HTMLElement {
  const host = document.createElement('div');
  host.style.cssText = 'padding: var(--space-5)';
  host.innerHTML = '<span class="bds-focus-room"><button type="button" style="padding: var(--space-2) var(--space-4); background-color: var(--color-surface-raised); border: var(--stroke-1) solid var(--input-border)">Snapshot</button></span><p style="font-family: var(--font-family-code)">mono 0123</p>';
  document.body.replaceChildren(host);
  return host;
}

beforeAll(() => prepareVisualPage());

describe('visual config', () => {
  it('matches the committed Linux baseline of a base.css + tokens fragment', async () => {
    const host = mount();
    await expect.element(page.elementLocator(host)).toMatchScreenshot('config-focus-room');
  });

  it('is deterministic and fails on a visual change: a token change alters the pixels, a repeat does not', async () => {
    const host = mount();
    const shot = () => page.elementLocator(host).screenshot({ save: false });
    const first = await shot();
    expect(typeof first).toBe('string');
    expect(first.length).toBeGreaterThan(100);
    expect(await shot()).toBe(first);
    host.style.setProperty('--color-surface-raised', 'Highlight');
    expect(await shot()).not.toBe(first);
  });
});
