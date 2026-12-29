import { beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { prepareVisualPage } from '../src/visual-page';
import { type CompositeKind } from './composite-fixtures';

// A visible part of each fixture must be present before recording a baseline.
const content: Record<CompositeKind, string> = {
  'session-list': 'Build preview',
  transcript: 'The preview is ready.',
  'account-chip': 'Current account: Studio',
  'approval-card': 'Replace the preview?',
  diff: 'Reviewed text',
  'live-terminal': 'Build complete',
  kanban: 'Move to Done',
  'state-indicator': 'Awaiting approval',
};

type Mount = (host: HTMLElement, kind: CompositeKind) => Promise<() => void>;

export function compositeVisualSuite(mount: Mount) {
  async function render(kind: CompositeKind) {
    const frame = document.body.appendChild(document.createElement('div'));
    frame.style.cssText = 'width:100%;padding:var(--space-3);background:var(--color-surface-base)';
    const cleanup = await mount(frame, kind);
    onTestFinished(() => { cleanup(); frame.remove(); });
    const target = page.elementLocator(frame);
    await expect.element(target.getByText(content[kind], { exact: true })).toBeVisible();
    return target;
  }

  describe('orchestration composites', () => {
    beforeAll(() => prepareVisualPage());
    for (const kind of Object.keys(content) as CompositeKind[]) {
      it('renders ' + kind, async () => {
        const target = await render(kind);
        await expect.element(target).toMatchScreenshot('composite-' + kind);
      });
    }
    it('shows the account and keyboard focus in the switch confirmation', async () => {
      const target = await render('account-chip');
      await userEvent.tab();
      await userEvent.keyboard('{ArrowDown}');
      const dialog = target.getByRole('dialog', { name: 'Switch to Workshop?' });
      await expect.element(dialog.getByRole('button', { name: 'Cancel' })).toHaveFocus();
      await expect.element(dialog).toMatchScreenshot('composite-account-chip-confirmation');
    });
  });
}
