// Switch, React implementation. The same suite runs in packages/angular (only the import block differs): every
// contract scenario through the adapter, every form scenario through each form binding of the package, axe in every
// scenario, the keyboard map, the tab order, the focus ring in .bds-focus-room, the target size, the thumb position
// and forced colors. What only one framework does with forms is in forms.browser.ts.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { runScenario } from '@teamcode/badgerds-contract';
import { contract } from '@teamcode/badgerds-contract/components/switch';
import { focusRing } from '@teamcode/badgerds-contract/dom';
import { commands, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it } from 'vitest';
import { formModes, switchAdapter, switchFormAdapter } from './adapter';
import { expectNoViolations } from './axe';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Mounts the switch through the adapter and returns its input, label and thumb; unmounted after the test. */
async function mountSwitch(props: Record<string, unknown>) {
  const adapter = switchAdapter();
  const handle = await adapter.mount(props as never);
  cleanups.push(() => handle.unmount());
  const input = adapter.locate('root') as HTMLInputElement;
  expect(input).not.toBeNull();
  const label = input.closest('label')!;
  return { adapter, input, label, thumb: label.querySelector('.bds-switch__thumb')! };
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

describe('switch contract scenarios', () => {
  for (const scenario of contract.scenarios) {
    it(scenario.name, async () => {
      expect((await runScenario(switchAdapter(), scenario)).diffs).toEqual([]);
    });
  }

  it('every key of the keyboard map is pressed by some scenario', () => {
    const pressed = new Set(contract.scenarios.flatMap((s) => s.steps.flatMap((step) => (step.kind === 'press' ? [step.key] : []))));
    for (const { key } of contract.keyboard) expect(pressed).toContain(key);
  });
});

for (const mode of formModes) {
  describe(`switch form scenarios, ${mode}`, () => {
    for (const scenario of contract.formScenarios!) {
      it(scenario.name, async () => {
        expect((await runScenario(switchFormAdapter(mode), scenario)).diffs).toEqual([]);
      });
    }
  });
}

describe('switch accessibility', () => {
  for (const scenario of contract.scenarios) {
    it(`has no axe violation: ${scenario.name} (${scenario.states.join(', ')})`, async () => {
      const { adapter } = await mountSwitch(scenario.props);
      for (const step of scenario.steps) await adapter.act(step);
      await expectNoViolations(adapter.container!, { theme: 'dark' });
    });
  }

  for (const scenario of contract.formScenarios!) {
    it(`has no axe violation in a form: ${scenario.name}`, async () => {
      const adapter = switchFormAdapter(formModes[0]);
      const handle = await adapter.mount(scenario.props as never);
      cleanups.push(() => handle.unmount());
      for (const step of scenario.steps) await adapter.act(step);
      await expectNoViolations(adapter.container!, { theme: 'dark' });
    });
  }

  it('is in the tab order and leaves it when disabled', async () => {
    for (const [props, focusable] of [[{}, true], [{ disabled: true }, false]] as const) {
      const { adapter, input } = await mountSwitch({ label: 'Option', ...props });
      const { before, after } = around(adapter.container!);
      before.focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(focusable ? input : after);
    }
  });

  for (const checked of [false, true]) {
    it(`draws the focus ring of the ${checked ? 'on' : 'off'} switch on keyboard focus, offset and inside .bds-focus-room`, async () => {
      const { adapter, input } = await mountSwitch({ label: 'Option', checked });
      const { before } = around(adapter.container!);
      before.focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(input);
      expect(focusRing(input)).toEqual({ drawn: true, inset: false, inRoom: true });
    });
  }

  it('the label is the target: at least 24px in both axes (WCAG 2.5.8), and the track with its room is too', async () => {
    const { input, label } = await mountSwitch({ label: 'Ok' });
    for (const element of [label, input.closest('.bds-focus-room')!]) {
      const box = element.getBoundingClientRect();
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
    }
  });

  it('puts the thumb inside the track, at the start when off and at the end when on', async () => {
    for (const checked of [false, true]) {
      const { input, thumb } = await mountSwitch({ label: 'Option', checked });
      const track = input.getBoundingClientRect();
      const box = thumb.getBoundingClientRect();
      expect(box.left).toBeGreaterThan(track.left);
      expect(box.right).toBeLessThan(track.right);
      const atStart = box.left - track.left < track.right - box.right;
      expect(atStart).toBe(!checked);
    }
  });

  it('keeps the track border and the thumb visible in forced colors', async () => {
    await commands.emulateForcedColors('active');
    cleanups.push(() => commands.emulateForcedColors('none'));
    const canvas = getComputedStyle(document.body).backgroundColor;
    for (const checked of [false, true]) {
      const { input, thumb } = await mountSwitch({ label: 'Option', checked });
      const style = getComputedStyle(input);
      expect(style.borderTopStyle).toBe('solid');
      expect(style.borderTopColor).not.toBe(canvas);
      expect(getComputedStyle(thumb).backgroundColor).not.toBe(canvas);
    }
  });
});
