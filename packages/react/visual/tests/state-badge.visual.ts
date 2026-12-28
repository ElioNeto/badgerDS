// Visual snapshot of the state badge: the six agent states, mounted through the package adapter. The same file runs
// in packages/angular; each package keeps its own Linux baseline.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '../../src/base.css';
import { prepareVisualPage } from '@teamcode/badgerds-contract/visual-page';
import { agentStates } from '@teamcode/badgerds-contract/components/state-badge';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { stateBadgeAdapter } from '../../test/adapter';

const handles: { unmount(): unknown }[] = [];
beforeAll(() => prepareVisualPage());
afterAll(async () => {
  for (const handle of handles) await handle.unmount();
});

describe('state badge visual', () => {
  it('matches the Linux baseline: every agent state', async () => {
    const grid = document.body.appendChild(document.createElement('div'));
    grid.style.cssText = 'display: grid; justify-items: start; gap: var(--space-3); padding: var(--space-4); inline-size: max-content';
    for (const [i, state] of agentStates.entries()) {
      const adapter = stateBadgeAdapter();
      handles.push(await adapter.mount({ state, label: `Label ${i + 1}` } as never));
      grid.append(adapter.container!);
    }
    await expect.element(page.elementLocator(grid)).toMatchScreenshot('state-badges');
  });
});
