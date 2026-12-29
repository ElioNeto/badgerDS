import { beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { prepareVisualPage } from '../src/visual-page';

export const tableProps = {
  caption: 'Team members',
  columns: [{ key: 'name', label: 'Name', sortable: true }, { key: 'role', label: 'Role', sortable: true }, { key: 'team', label: 'Team' }],
  rows: [{ id: 'a', cells: { name: 'Alex', role: 'Engineer', team: 'Platform' } }, { id: 'b', cells: { name: 'Mira', role: 'Designer', team: 'Product' } }],
  sort: { key: 'name', direction: 'ascending' as const },
};
export function tableVisualSuite(mount: (host: HTMLElement) => Promise<() => void>) {
  describe('table visual', () => {
    beforeAll(() => prepareVisualPage());
    it('shows a sorted native table', async () => {
      const frame = document.body.appendChild(document.createElement('div'));
      frame.style.cssText = 'padding:var(--space-4);width:24rem';
      const cleanup = await mount(frame);
      onTestFinished(() => { cleanup(); frame.remove(); });
      expect(frame.querySelector('[aria-sort=ascending]')).not.toBeNull();
      await expect.element(page.elementLocator(frame)).toMatchScreenshot('table-sorted');
    });
  });
}
