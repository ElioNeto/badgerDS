import { beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { prepareVisualPage } from '../src/visual-page';

export type OverlayMount = (host: HTMLElement, kind: 'tooltip' | 'dialog') => Promise<() => void>;
export function overlayVisualSuite(mount: OverlayMount) {
  describe('overlay visual', () => {
    beforeAll(() => prepareVisualPage());
    for (const kind of ['tooltip', 'dialog'] as const) {
      it(`${kind} is shown with keyboard focus`, async () => {
        const host = document.body.appendChild(document.createElement('div'));
        host.style.cssText = 'padding:var(--space-6);width:22rem;min-height:12rem';
        const cleanup = await mount(host, kind);
        onTestFinished(() => { cleanup(); host.remove(); });
        await userEvent.tab();
        if (kind === 'dialog') await userEvent.keyboard('{Enter}');
        const target = kind === 'dialog' ? host.querySelector('dialog')! : host;
        if (kind === 'tooltip') await expect.element(page.getByRole('tooltip')).toBeVisible();
        else expect((target as HTMLDialogElement).matches(':modal')).toBe(true);
        await expect.element(page.elementLocator(target)).toMatchScreenshot(`overlay-${kind}`);
      });
    }
  });
}
