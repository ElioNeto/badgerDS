// Visual snapshot of the radio group: every visual state of the contract side by side (no selection, selected with a
// disabled radio, a disabled group, and the focus ring in its room), mounted through the package adapter. The same file
// runs in packages/angular; each package keeps its own Linux baseline. Hover is not snapshotted.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../src/base.css';
import { prepareVisualPage } from '@teamcode/badgerds-contract/visual-page';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { radioGroupAdapter } from '../../test/adapter';

const handles: { unmount(): unknown }[] = [];
beforeAll(() => prepareVisualPage());
afterAll(async () => {
  for (const handle of handles) await handle.unmount();
});

const options = [
  { value: 'a', label: 'First' },
  { value: 'b', label: 'Second' },
  { value: 'c', label: 'Third' },
];

const states = [
  { label: 'None selected', value: null, options },
  { label: 'Selected, one disabled', value: 'a', options: options.map((o) => (o.value === 'b' ? { ...o, disabled: true } : o)) },
  { label: 'Disabled', value: 'c', disabled: true, options },
  { label: 'Focused', value: 'b', options },
];

describe('radio group visual', () => {
  it('matches the Linux baseline: every state, the checked radio of the last group with keyboard focus', async () => {
    const grid = document.body.appendChild(document.createElement('div'));
    grid.style.cssText = 'display: grid; grid-template-columns: repeat(2, max-content); gap: var(--space-4) var(--space-6); padding: var(--space-4); inline-size: max-content';
    let focused: HTMLElement | null = null;
    for (const props of states) {
      const adapter = radioGroupAdapter();
      handles.push(await adapter.mount(props as never));
      grid.append(adapter.container!);
      focused = adapter.locate('radio-b') as HTMLElement;
    }
    // A key press first, so the browser treats the focus that follows as keyboard focus (:focus-visible).
    await userEvent.keyboard('{Shift}');
    focused!.focus();
    expect(focused!.matches(':focus-visible')).toBe(true);
    await expect.element(page.elementLocator(grid)).toMatchScreenshot('radio-groups');
  });
});
