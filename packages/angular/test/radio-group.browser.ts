// Radio group, Angular implementation. The same suite runs in packages/react (only the import block differs): every
// contract scenario through the adapter, every form scenario through each form binding of the package, axe in every
// scenario, the keyboard map, the tab order of the group, the focus ring in .bds-focus-room, the target size, the dot
// and forced colors. What only one framework does with forms is in forms.browser.ts.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { runScenario } from '@teamcode/badgerds-contract';
import { contract } from '@teamcode/badgerds-contract/components/radio-group';
import { focusRing } from '@teamcode/badgerds-contract/dom';
import { commands, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it } from 'vitest';
import { formModes, radioGroupAdapter, radioGroupFormAdapter } from './adapter';
import { expectNoViolations } from './axe';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const options = [
  { value: 'a', label: 'First' },
  { value: 'b', label: 'Second' },
  { value: 'c', label: 'Third' },
];

/** Mounts a group of three radios through the adapter and returns them; unmounted after the test. */
async function mountGroup(props: Record<string, unknown>) {
  const adapter = radioGroupAdapter();
  const handle = await adapter.mount({ label: 'Choice', options, ...props } as never);
  cleanups.push(() => handle.unmount());
  const radios = (['radio-a', 'radio-b', 'radio-c'] as const).map((part) => adapter.locate(part) as HTMLInputElement);
  return { adapter, radios };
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

describe('radio group contract scenarios', () => {
  for (const scenario of contract.scenarios) {
    it(scenario.name, async () => {
      expect((await runScenario(radioGroupAdapter(), scenario)).diffs).toEqual([]);
    });
  }

  it('every key of the keyboard map is pressed by some scenario', () => {
    const pressed = new Set(contract.scenarios.flatMap((s) => s.steps.flatMap((step) => (step.kind === 'press' ? [step.key] : []))));
    for (const { key } of contract.keyboard) expect(pressed).toContain(key);
  });
});

for (const mode of formModes) {
  describe(`radio group form scenarios, ${mode}`, () => {
    for (const scenario of contract.formScenarios!) {
      it(scenario.name, async () => {
        expect((await runScenario(radioGroupFormAdapter(mode), scenario)).diffs).toEqual([]);
      });
    }
  });
}

describe('radio group accessibility', () => {
  for (const scenario of contract.scenarios) {
    it(`has no axe violation: ${scenario.name} (${scenario.states.join(', ')})`, async () => {
      const { adapter } = await mountGroup(scenario.props);
      for (const step of scenario.steps) await adapter.act(step);
      await expectNoViolations(adapter.container!, { theme: 'dark' });
    });
  }

  for (const scenario of contract.formScenarios!) {
    it(`has no axe violation in a form: ${scenario.name}`, async () => {
      const adapter = radioGroupFormAdapter(formModes[0]);
      const handle = await adapter.mount(scenario.props as never);
      cleanups.push(() => handle.unmount());
      for (const step of scenario.steps) await adapter.act(step);
      await expectNoViolations(adapter.container!, { theme: 'dark' });
    });
  }

  it('Tab enters on the checked radio and the next Tab leaves the group; Shift+Tab comes back to it (APG)', async () => {
    const { adapter, radios } = await mountGroup({ value: 'b' });
    const { before, after } = around(adapter.container!);
    before.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(radios[1]);
    await userEvent.tab();
    expect(document.activeElement).toBe(after);
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(radios[1]);
  });

  it('Tab enters on the first radio when none is checked, and skips a disabled group', async () => {
    for (const [props, expected] of [[{ value: null }, 0], [{ value: 'a', disabled: true }, -1]] as const) {
      const { adapter, radios } = await mountGroup(props);
      const { before, after } = around(adapter.container!);
      before.focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(expected < 0 ? after : radios[expected]);
    }
  });

  for (const value of [null, 'a']) {
    it(`draws the focus ring of ${value ? 'the checked' : 'an unchecked'} radio on keyboard focus, offset and inside .bds-focus-room`, async () => {
      const { adapter, radios } = await mountGroup({ value });
      const { before } = around(adapter.container!);
      before.focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(radios[0]);
      expect(focusRing(radios[0]!)).toEqual({ drawn: true, inset: false, inRoom: true });
    });
  }

  it('each label is a target of at least 24px in both axes (WCAG 2.5.8), and so is the circle with its room', async () => {
    const { radios } = await mountGroup({});
    for (const radio of radios) {
      for (const element of [radio.closest('label')!, radio.closest('.bds-focus-room')!]) {
        const box = element.getBoundingClientRect();
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
      }
    }
  });

  it('shows the dot of the checked radio only', async () => {
    const { radios } = await mountGroup({ value: 'b' });
    const dots = radios.map((radio) => getComputedStyle(radio.parentElement!.querySelector('svg')!).visibility);
    expect(dots).toEqual(['hidden', 'visible', 'hidden']);
  });

  it('keeps the circle border and the dot visible in forced colors', async () => {
    await commands.emulateForcedColors('active');
    cleanups.push(() => commands.emulateForcedColors('none'));
    const canvas = getComputedStyle(document.body).backgroundColor;
    const { radios } = await mountGroup({ value: 'a' });
    const style = getComputedStyle(radios[0]!);
    expect(style.borderTopStyle).toBe('solid');
    expect(style.borderTopColor).not.toBe(canvas);
    expect(getComputedStyle(radios[0]!.parentElement!.querySelector('svg circle')!).fill).not.toBe(canvas);
  });
});
