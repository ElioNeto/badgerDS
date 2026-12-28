import { beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { prepareVisualPage } from '../src/visual-page';

export type NavigationMount = (host: HTMLElement, kind: 'tabs' | 'menu') => Promise<() => void>;
export const tabs = [{ value: 'one', label: 'First', content: 'First panel' }, { value: 'two', label: 'Second', content: 'Second panel' }, { value: 'three', label: 'Third', content: 'Third panel' }];
export const items = [{ value: 'edit', label: 'Edit' }, { value: 'copy', label: 'Copy', disabled: true }, { value: 'archive', label: 'Archive' }];

export function navigationVisualSuite(mount: NavigationMount) {
  describe('navigation visual', () => {
    beforeAll(() => prepareVisualPage());
    for (const kind of ['tabs', 'menu'] as const) {
      it(`${kind} shows keyboard focus and selection`, async () => {
        const frame = document.body.appendChild(document.createElement('div'));
        frame.style.cssText = 'padding:var(--space-4);width:22rem;min-height:14rem';
        const cleanup = await mount(frame, kind);
        onTestFinished(() => { cleanup(); frame.remove(); });
        await userEvent.tab();
        await userEvent.keyboard('{ArrowDown}');
        if (kind === 'tabs') await userEvent.keyboard('{ArrowRight}');
        else await new Promise(resolve => requestAnimationFrame(resolve));
        await expect.element(page.elementLocator(frame)).toMatchScreenshot(`navigation-${kind}`);
      });
    }
  });
}
