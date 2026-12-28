import { beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { choice } from '../src/scenarios/selection';
import type { Handle } from '../src/types';
import { prepareVisualPage } from '../src/visual-page';

const defaults = { ...choice, noResultsText: 'No matching colours.' };
export const selectVisual = { kind: 'select', props: choice } as const;
export const comboboxVisual = { kind: 'combobox', props: defaults } as const;

interface SelectionAdapter<Props> {
  container: HTMLElement | null;
  mount(props: Props): Promise<Handle>;
  locate(part: string): Element | null;
}

async function mount<Props>(create: () => SelectionAdapter<Props>, host: HTMLElement, props: Props) {
  const adapter = create();
  const handle = await adapter.mount(props);
  onTestFinished(() => handle.unmount());
  host.append(adapter.container!);
  return adapter;
}

export function selectionVisualSuite<Props extends { label: string }>(
  { kind, props }: { kind: 'select' | 'combobox'; props: Props },
  create: () => SelectionAdapter<Props>,
) {
  describe(`${kind} visual`, () => {
    beforeAll(() => prepareVisualPage());

    it('shows the closed states, including native validation and keyboard focus', async () => {
      const form = document.body.appendChild(document.createElement('form'));
      onTestFinished(() => form.remove());
      form.style.cssText = 'display:grid;grid-template-columns:repeat(2,12rem);gap:var(--space-3) var(--space-4);padding:var(--space-4);inline-size:max-content';
      const states = [
        { label: 'Empty' }, { label: 'Selected', value: 'c' },
        { label: 'Disabled', disabled: true, value: 'a' }, { label: 'Invalid', value: '', required: true },
        { label: 'Required', value: 'a', required: true }, { label: 'Keyboard focus', value: 'a' },
      ];
      const fields: HTMLElement[] = [];
      for (const state of states) {
        const adapter = await mount(create, form, { ...props, ...state });
        fields.push(adapter.locate('root') as HTMLElement);
      }
      // Exercise native :user-invalid without the browser's transient validation balloon.
      form.addEventListener('invalid', event => event.preventDefault(), { capture: true, once: true });
      form.requestSubmit();
      expect(fields[3]!.matches(':user-invalid')).toBe(true);
      fields[4]!.focus();
      await userEvent.tab();
      const focused = fields[5]!;
      expect(focused.matches(':focus-visible')).toBe(true);
      if (kind === 'select') {
        // Native closed-select arrow navigation skips the disabled middle option.
        await userEvent.keyboard('{ArrowDown}');
        expect((focused as HTMLSelectElement).value).toBe('c');
      }
      await expect.element(page.elementLocator(form)).toMatchScreenshot(`${kind}-states`);
    });

    if (kind !== 'combobox') return;
    for (const state of ['expanded', 'filtered', 'no-results'] as const) {
      it(`shows the ${state} popup while keyboard focus stays on the editor`, async () => {
        const frame = document.body.appendChild(document.createElement('div'));
        onTestFinished(() => frame.remove());
        frame.style.cssText = 'box-sizing:border-box;inline-size:16rem;padding:var(--space-4)';
        const adapter = await mount(create, frame, { ...props, value: state === 'expanded' ? 'a' : '' });
        const input = adapter.locate('root') as HTMLInputElement;
        await userEvent.tab();
        if (state === 'expanded') {
          await userEvent.keyboard('{ArrowDown}{End}');
        } else {
          await userEvent.keyboard(state === 'filtered' ? 'gr' : 'zz');
          if (state === 'filtered') await userEvent.keyboard('{End}');
        }
        expect(input.matches(':focus-visible')).toBe(true);
        expect(input.getAttribute('aria-expanded')).toBe('true');
        const listbox = adapter.locate('listbox')!;
        const options = listbox.querySelectorAll('[role="option"]');
        expect(options).toHaveLength({ expanded: 3, filtered: 1, 'no-results': 0 }[state]);
        let popup = listbox;
        if (state === 'no-results') {
          popup = adapter.locate('status')!;
          expect(input.getAttribute('aria-activedescendant')).toBeNull();
          expect(popup.textContent?.trim()).toBe(defaults.noResultsText);
        } else {
          const active = document.getElementById(input.getAttribute('aria-activedescendant')!);
          expect(active).toBe(options[options.length - 1]);
          expect(active?.textContent?.trim()).toBe('Green');
        }
        // The popup is absolutely positioned. Include it and the full focus ring in the element capture.
        const height = Math.ceil(popup.getBoundingClientRect().bottom - frame.getBoundingClientRect().top);
        frame.style.minBlockSize = `calc(${height}px + var(--space-4))`;
        await expect.element(page.elementLocator(frame)).toMatchScreenshot(`combobox-${state}`);
      });
    }
  });
}
