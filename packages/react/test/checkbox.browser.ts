// Checkbox, React implementation. The same suite runs in packages/angular (only the import block differs): every
// contract scenario through the adapter, every form scenario through each form binding of the package, axe in every
// scenario, the keyboard map, the tab order, the focus ring in .bds-focus-room, the target size and forced colors.
// What only one framework does with forms (controlled props, ControlValueAccessor) is in forms.browser.ts.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { runScenario } from '@teamcode/badgerds-contract';
import { contract } from '@teamcode/badgerds-contract/components/checkbox';
import { focusRing } from '@teamcode/badgerds-contract/dom';
import { commands, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it } from 'vitest';
import { checkboxAdapter, checkboxFormAdapter, formModes } from './adapter';
import { expectNoViolations } from './axe';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Mounts the checkbox through the adapter and returns its input and label; unmounted after the test. */
async function mountCheckbox(props: Record<string, unknown>) {
  const adapter = checkboxAdapter();
  const handle = await adapter.mount(props as never);
  cleanups.push(() => handle.unmount());
  const input = adapter.locate('root') as HTMLInputElement;
  expect(input).not.toBeNull();
  return { adapter, input, label: input.closest('label')! };
}

/** A focusable element before and after the mount point, to walk the tab order. */
function around(element: Element) {
  const before = document.createElement('button');
  const after = document.createElement('button');
  before.textContent = 'Before';
  after.textContent = 'After';
  element.before(before);
  element.after(after);
  cleanups.push(() => {
    before.remove();
    after.remove();
  });
  return { before, after };
}

describe('checkbox contract scenarios', () => {
  for (const scenario of contract.scenarios) {
    it(scenario.name, async () => {
      expect((await runScenario(checkboxAdapter(), scenario)).diffs).toEqual([]);
    });
  }

  it('every key of the keyboard map is pressed by some scenario', () => {
    const pressed = new Set(contract.scenarios.flatMap((s) => s.steps.flatMap((step) => (step.kind === 'press' ? [step.key] : []))));
    for (const { key } of contract.keyboard) expect(pressed).toContain(key);
  });
});

for (const mode of formModes) {
  describe(`checkbox form scenarios, ${mode}`, () => {
    for (const scenario of contract.formScenarios!) {
      it(scenario.name, async () => {
        expect((await runScenario(checkboxFormAdapter(mode), scenario)).diffs).toEqual([]);
      });
    }
  });
}

describe('checkbox accessibility', () => {
  for (const scenario of contract.scenarios) {
    it(`has no axe violation: ${scenario.name} (${scenario.states.join(', ')})`, async () => {
      const { adapter } = await mountCheckbox(scenario.props);
      for (const step of scenario.steps) await adapter.act(step);
      await expectNoViolations(adapter.container!, { theme: 'dark' });
    });
  }

  for (const scenario of contract.formScenarios!) {
    it(`has no axe violation in a form: ${scenario.name}`, async () => {
      const adapter = checkboxFormAdapter(formModes[0]);
      const handle = await adapter.mount(scenario.props as never);
      cleanups.push(() => handle.unmount());
      for (const step of scenario.steps) await adapter.act(step);
      await expectNoViolations(adapter.container!, { theme: 'dark' });
    });
  }

  it('is in the tab order and leaves it when disabled', async () => {
    for (const [props, focusable] of [[{}, true], [{ disabled: true }, false]] as const) {
      const { adapter, input } = await mountCheckbox({ label: 'Option', ...props });
      const { before, after } = around(adapter.container!);
      before.focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(focusable ? input : after);
    }
  });

  for (const checked of [false, true]) {
    it(`draws the focus ring of the ${checked ? 'checked' : 'unchecked'} box on keyboard focus, offset and inside .bds-focus-room`, async () => {
      const { adapter, input } = await mountCheckbox({ label: 'Option', checked });
      const { before } = around(adapter.container!);
      before.focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(input);
      expect(focusRing(input)).toEqual({ drawn: true, inset: false, inRoom: true });
    });
  }

  it('the label is the target: at least 24px in both axes (WCAG 2.5.8), and the box with its room is too', async () => {
    const { input, label } = await mountCheckbox({ label: 'Ok' });
    for (const element of [label, input.closest('.bds-focus-room')!]) {
      const box = element.getBoundingClientRect();
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
    }
  });

  it('shows the check glyph when checked and the indeterminate glyph when mixed, never both', async () => {
    const visibleGlyphs = (label: Element) =>
      [...label.querySelectorAll('svg')]
        .filter((svg) => getComputedStyle(svg).visibility === 'visible')
        .map((svg) => svg.closest<HTMLElement>('[data-glyph]')!.dataset.glyph);
    expect(visibleGlyphs((await mountCheckbox({ label: 'A' })).label)).toEqual([]);
    expect(visibleGlyphs((await mountCheckbox({ label: 'B', checked: true })).label)).toEqual(['check']);
    expect(visibleGlyphs((await mountCheckbox({ label: 'C', checked: true, indeterminate: true })).label)).toEqual(['indeterminate']);
    expect(visibleGlyphs((await mountCheckbox({ label: 'D', indeterminate: true })).label)).toEqual(['indeterminate']);
  });

  it('keeps the box border and the glyph visible in forced colors', async () => {
    await commands.emulateForcedColors('active');
    cleanups.push(() => commands.emulateForcedColors('none'));
    const { input, label } = await mountCheckbox({ label: 'Option', checked: true });
    const canvas = getComputedStyle(document.body).backgroundColor;
    const style = getComputedStyle(input);
    expect(style.borderTopStyle).toBe('solid');
    expect(style.borderTopColor).not.toBe(canvas);
    const glyph = label.querySelector('[data-glyph="check"] path')!;
    expect(getComputedStyle(glyph).stroke).not.toBe(canvas);
    expect(getComputedStyle(glyph).stroke).not.toBe(style.backgroundColor);
  });
});
