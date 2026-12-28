// Visual snapshot of the icon: every glyph in the three sizes, mounted through the package adapter. The same file
// runs in packages/angular; each package keeps its own Linux baseline.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '../../src/base.css';
import { prepareVisualPage } from '@teamcode/badgerds-contract/visual-page';
import { iconNames, stateIconNames } from '@teamcode/badgerds-contract/components/icon';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { iconAdapter } from '../../test/adapter';

const handles: { unmount(): unknown }[] = [];
beforeAll(() => prepareVisualPage());
afterAll(async () => {
  for (const handle of handles) await handle.unmount();
});

describe('icon visual', () => {
  it('matches the Linux baseline: every glyph in sm, md and lg', async () => {
    const grid = document.body.appendChild(document.createElement('div'));
    grid.style.cssText = 'display: grid; gap: var(--space-3); padding: var(--space-4); inline-size: max-content';
    // One row per size and group (the generic glyphs, then the agent-state ones), so every row fits the viewport.
    const stateNames: readonly string[] = Object.values(stateIconNames);
    const groups = [iconNames.filter((name) => !stateNames.includes(name)), iconNames.filter((name) => stateNames.includes(name))];
    for (const size of ['sm', 'md', 'lg']) {
      for (const names of groups) {
        const row = grid.appendChild(document.createElement('div'));
        row.style.cssText = 'display: flex; align-items: center; gap: var(--space-2)';
        for (const name of names) {
          const adapter = iconAdapter();
          handles.push(await adapter.mount({ name, size } as never));
          row.append(adapter.container!);
        }
      }
    }
    await expect.element(page.elementLocator(grid)).toMatchScreenshot('icon-glyphs');
  });
});
