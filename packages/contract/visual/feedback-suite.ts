import { beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { prepareVisualPage } from '../src/visual-page';

export type FeedbackKind = 'banner' | 'skeleton' | 'toast';
export type FeedbackMount = (host: HTMLElement, kind: FeedbackKind) => Promise<() => void>;
export function feedbackVisualSuite(mount: FeedbackMount) {
  describe('feedback visual', () => {
    beforeAll(() => prepareVisualPage());
    for (const kind of ['banner', 'skeleton', 'toast'] as const) {
      it(`${kind} renders its representative state`, async () => {
        const frame = document.body.appendChild(document.createElement('div'));
        frame.style.cssText = 'padding:var(--space-4);width:22rem;min-height:8rem';
        const cleanup = await mount(frame, kind);
        onTestFinished(() => { cleanup(); frame.remove(); });
        await expect.element(page.elementLocator(frame)).toMatchScreenshot(`feedback-${kind}`);
      });
    }
  });
}
