// Visual snapshot of the button: every state of the contract side by side (variants, sizes, disabled, loading and the
// focus ring in its room), mounted through the package adapter. The same file runs in packages/angular; each package
// keeps its own Linux baseline. Hover is not snapshotted.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { prepareVisualPage } from '@teamcode/badgerds-contract/visual-page';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { buttonAdapter } from '../../test/adapter';

const handles: { unmount(): unknown }[] = [];
beforeAll(() => prepareVisualPage());
afterAll(async () => {
  for (const handle of handles) await handle.unmount();
});

const states = [
  { label: 'Primary', variant: 'primary' },
  { label: 'Secondary', variant: 'secondary' },
  { label: 'Small', variant: 'primary', size: 'sm' },
  { label: 'Small', variant: 'secondary', size: 'sm' },
  { label: 'Disabled', variant: 'primary', disabled: true },
  { label: 'Disabled', variant: 'secondary', disabled: true },
  { label: 'Loading', variant: 'primary', loading: true },
  { label: 'Focused', variant: 'primary' },
];

describe('button visual', () => {
  it('matches the Linux baseline: every state, the last one with keyboard focus', async () => {
    const grid = document.body.appendChild(document.createElement('div'));
    grid.style.cssText = 'display: grid; grid-template-columns: repeat(2, max-content); gap: var(--space-3); padding: var(--space-4); inline-size: max-content';
    const buttons: HTMLElement[] = [];
    for (const props of states) {
      const adapter = buttonAdapter();
      handles.push(await adapter.mount(props as never));
      grid.append(adapter.container!);
      buttons.push(adapter.locate('root') as HTMLElement);
    }
    buttons.at(-2)!.focus();
    await userEvent.tab();
    expect(buttons.at(-1)!.matches(':focus-visible')).toBe(true);
    await expect.element(page.elementLocator(grid)).toMatchScreenshot('buttons');
  });
});
