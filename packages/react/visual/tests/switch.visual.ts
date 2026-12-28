// Visual snapshot of the switch: every visual state of the contract side by side (off, on, disabled off and on, and
// the focus ring in its room), mounted through the package adapter. The same file
// runs in packages/angular; each package keeps its own Linux baseline. Hover is not snapshotted.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { prepareVisualPage } from '@teamcode/badgerds-contract/visual-page';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { switchAdapter } from '../../test/adapter';

const handles: { unmount(): unknown }[] = [];
beforeAll(() => prepareVisualPage());
afterAll(async () => {
  for (const handle of handles) await handle.unmount();
});

const states = [
  { label: 'Off' },
  { label: 'On', checked: true },
  { label: 'Disabled off', disabled: true },
  { label: 'Disabled on', checked: true, disabled: true },
  { label: 'Focused', checked: true },
];

describe('switch visual', () => {
  it('matches the Linux baseline: every state, the last one with keyboard focus', async () => {
    const grid = document.body.appendChild(document.createElement('div'));
    grid.style.cssText = 'display: grid; grid-template-columns: repeat(2, max-content); gap: var(--space-2) var(--space-5); padding: var(--space-4); inline-size: max-content';
    const inputs: HTMLElement[] = [];
    for (const props of states) {
      const adapter = switchAdapter();
      handles.push(await adapter.mount(props as never));
      grid.append(adapter.container!);
      inputs.push(adapter.locate('root') as HTMLElement);
    }
    // A key press first, so the browser treats the focus that follows as keyboard focus (:focus-visible).
    await userEvent.keyboard('{Shift}');
    inputs.at(-1)!.focus();
    expect(inputs.at(-1)!.matches(':focus-visible')).toBe(true);
    await expect.element(page.elementLocator(grid)).toMatchScreenshot('switches');
  });
});
