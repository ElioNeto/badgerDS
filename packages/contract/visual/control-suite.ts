import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { Handle } from '../src/types';
import { prepareVisualPage } from '../src/visual-page';

interface VisualAdapter<Props> {
  readonly container: HTMLElement | null;
  mount(props: Props): Promise<Handle>;
  locate(part: string): Element | null;
}

interface ControlVisual<Props> {
  suite: string;
  screenshot: string;
  states: readonly Props[];
  gap: string;
  columnWidth?: string;
  focusPart?: string;
  tabToLast?: boolean;
  testName?: string;
  renderDescriptions?(container: HTMLElement, props: Props): void;
}

export const buttonVisual = {
  suite: 'button visual',
  screenshot: 'buttons',
  gap: 'var(--space-3)',
  tabToLast: true,
  states: [
    { label: 'Primary', variant: 'primary' },
    { label: 'Secondary', variant: 'secondary' },
    { label: 'Small', variant: 'primary', size: 'sm' },
    { label: 'Small', variant: 'secondary', size: 'sm' },
    { label: 'Disabled', variant: 'primary', disabled: true },
    { label: 'Disabled', variant: 'secondary', disabled: true },
    { label: 'Loading', variant: 'primary', loading: true },
    { label: 'Focused', variant: 'primary' },
  ],
} as const;

export const checkboxVisual = {
  suite: 'checkbox visual',
  screenshot: 'checkboxes',
  gap: 'var(--space-2) var(--space-5)',
  states: [
    { label: 'Unchecked' },
    { label: 'Checked', checked: true },
    { label: 'Indeterminate', indeterminate: true },
    { label: 'Disabled', disabled: true },
    { label: 'Disabled checked', checked: true, disabled: true },
    { label: 'Disabled indeterminate', indeterminate: true, disabled: true },
    { label: 'Focused', checked: true },
  ],
} as const;

export const switchVisual = {
  suite: 'switch visual',
  screenshot: 'switches',
  gap: 'var(--space-2) var(--space-5)',
  states: [
    { label: 'Off' },
    { label: 'On', checked: true },
    { label: 'Disabled off', disabled: true },
    { label: 'Disabled on', checked: true, disabled: true },
    { label: 'Focused', checked: true },
  ],
} as const;

export const inputVisual = {
  suite: 'input visual',
  screenshot: 'inputs',
  gap: 'var(--space-2) var(--space-4)',
  columnWidth: '12rem',
  tabToLast: true,
  states: [
    { label: 'Empty (required)', required: true },
    { label: 'Read-only', value: 'Published', readOnly: true },
    { label: 'Disabled', value: 'Unavailable', disabled: true },
    { label: 'Invalid', invalid: true, required: true, describedBy: 'title-error' },
    { label: 'Counted after blur', value: 'Draft', describedBy: 'title-count' },
    { label: 'Focused', describedBy: 'title-hint' },
  ],
  // These descriptions are consumer content, rendered beside the native labelled input.
  renderDescriptions(container: HTMLElement, props: { label: string; describedBy?: string; value?: string }) {
    if (!props.describedBy) return;
    const descriptions: Record<string, string> = {
      'title-hint': 'Use a short title.',
      'title-error': 'Enter a title.',
      'title-count': `${props.value?.length ?? 0} characters`,
    };
    const description = container.appendChild(document.createElement('div'));
    description.id = props.describedBy;
    description.textContent = descriptions[props.describedBy];
  },
} as const;

const options = [
  { value: 'a', label: 'First' },
  { value: 'b', label: 'Second' },
  { value: 'c', label: 'Third' },
];

export const radioGroupVisual = {
  suite: 'radio group visual',
  screenshot: 'radio-groups',
  gap: 'var(--space-4) var(--space-6)',
  focusPart: 'radio-b',
  testName: 'matches the Linux baseline: every state, the checked radio of the last group with keyboard focus',
  states: [
    { label: 'None selected', value: null, options },
    { label: 'Selected, one disabled', value: 'a', options: options.map((o) => (o.value === 'b' ? { ...o, disabled: true } : o)) },
    { label: 'Disabled', value: 'c', disabled: true, options },
    { label: 'Focused', value: 'b', options },
  ],
} as const;

/** Each package mounts its own controls and resolves the screenshot against its own baseline. */
export function controlVisualSuite<Props>(spec: ControlVisual<Props>, createAdapter: () => VisualAdapter<Props>): void {
  describe(spec.suite, () => {
    const handles: Handle[] = [];
    beforeAll(() => prepareVisualPage());
    afterAll(async () => {
      for (const handle of handles) await handle.unmount();
    });

    it(spec.testName ?? 'matches the Linux baseline: every state, the last one with keyboard focus', async () => {
      const grid = document.body.appendChild(document.createElement('div'));
      grid.style.cssText = `display: grid; grid-template-columns: repeat(2, ${spec.columnWidth ?? 'max-content'}); gap: ${spec.gap}; padding: var(--space-4); inline-size: max-content`;
      const targets: HTMLElement[] = [];
      for (const props of spec.states) {
        const adapter = createAdapter();
        handles.push(await adapter.mount(props));
        grid.append(adapter.container!);
        spec.renderDescriptions?.(adapter.container!, props);
        targets.push(adapter.locate(spec.focusPart ?? 'root') as HTMLElement);
      }

      const last = targets.at(-1)!;
      if (spec.tabToLast) {
        targets.at(-2)!.focus();
        await userEvent.tab();
      } else {
        await userEvent.keyboard('{Shift}');
        last.focus();
      }
      expect(last.matches(':focus-visible')).toBe(true);
      await expect.element(page.elementLocator(grid)).toMatchScreenshot(spec.screenshot);
    });
  });
}
