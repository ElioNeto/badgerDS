import { afterEach, describe, expect, it } from 'vitest';
import { commands, userEvent } from 'vitest/browser';
import { runScenario, type Adapter, type ComponentContract, type Scenario } from '../src';
import { contract as buttonContract, buttonSizes, buttonVariants } from '../src/components/button.contract';
import { contract as checkboxContract } from '../src/components/checkbox.contract';
import { contract as switchContract } from '../src/components/switch.contract';
import { contract as radioGroupContract } from '../src/components/radio-group.contract';
import { focusRing, type PartLocator } from '../src/dom';

interface BrowserAdapter extends Adapter<object> {
  readonly container: HTMLElement | null;
  readonly locate: PartLocator;
}

interface BrowserSuite {
  createAdapter(): BrowserAdapter;
  expectNoViolations(root: Element, options: { theme: string }): Promise<void>;
}

interface FormSuite<Mode extends string> extends BrowserSuite {
  formModes: readonly [Mode, ...Mode[]];
  createFormAdapter(mode: Mode): BrowserAdapter;
}

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function mount(adapter: BrowserAdapter, props: object) {
  const handle = await adapter.mount(props);
  cleanups.push(() => handle.unmount());
  return adapter;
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

function contractTests(contract: ComponentContract, suite: BrowserSuite) {
  describe(`${contract.name.replaceAll('-', ' ')} contract scenarios`, () => {
    for (const scenario of contract.scenarios) {
      it(scenario.name, async () => {
        expect((await runScenario(suite.createAdapter(), scenario)).diffs).toEqual([]);
      });
    }

    it('every key of the keyboard map is pressed by some scenario', () => {
      const pressed = new Set(contract.scenarios.flatMap((scenario) => scenario.steps)
        .filter((step) => step.kind === 'press').map((step) => step.key));
      for (const { key } of contract.keyboard) expect(pressed).toContain(key);
    });
  });
}

function axeTests(scenarios: Scenario[], createAdapter: () => BrowserAdapter, expectNoViolations: BrowserSuite['expectNoViolations'], inForm = false) {
  for (const scenario of scenarios) {
    it(`has no axe violation${inForm ? ' in a form' : ''}: ${scenario.name} (${scenario.states.join(', ')})`, async () => {
      const adapter = await mount(createAdapter(), scenario.props);
      expect(adapter.locate('root')).not.toBeNull();
      for (const step of scenario.steps) await adapter.act(step);
      await expectNoViolations(adapter.container!, { theme: 'dark' });
    });
  }
}

function formTests<Mode extends string>(contract: ComponentContract, suite: FormSuite<Mode>) {
  contractTests(contract, suite);
  const name = contract.name.replaceAll('-', ' ');
  const scenarios = contract.formScenarios!;
  for (const mode of suite.formModes) {
    describe(`${name} form scenarios, ${mode}`, () => {
      for (const scenario of scenarios) {
        it(scenario.name, async () => {
          expect((await runScenario(suite.createFormAdapter(mode), scenario)).diffs).toEqual([]);
        });
      }
    });
  }

  describe(`${name} accessibility`, () => {
    axeTests(contract.scenarios, suite.createAdapter, suite.expectNoViolations);
    axeTests(scenarios, () => suite.createFormAdapter(suite.formModes[0]), suite.expectNoViolations, true);
  });
}

/** A native form around the button, with a counter of submits (the submit itself is cancelled). */
function formWithCounter() {
  const form = document.body.appendChild(document.createElement('form'));
  const input = form.appendChild(document.createElement('input'));
  input.name = 'field';
  input.setAttribute('aria-label', 'Field');
  const submits: string[] = [];
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submits.push('submit');
  });
  cleanups.push(() => form.remove());
  return { form, input, submits };
}

const tokenPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));

export function buttonTests(suite: BrowserSuite) {
  async function mountButton(props: object, parent?: Element) {
    const adapter = await mount(suite.createAdapter(), props);
    if (parent) parent.append(adapter.container!);
    const button = adapter.locate('root') as HTMLButtonElement;
    expect(button).not.toBeNull();
    return { adapter, button };
  }

  contractTests(buttonContract, suite);
  describe('button accessibility', () => {
    axeTests(buttonContract.scenarios, suite.createAdapter, suite.expectNoViolations);
    it('is in the tab order, also while loading, and leaves it when disabled', async () => {
      for (const [props, focusable] of [[{}, true], [{ loading: true }, true], [{ disabled: true }, false]] as const) {
        const { adapter, button } = await mountButton({ label: 'Save', ...props });
        const { before, after } = around(adapter.container!);
        before.focus();
        await userEvent.tab();
        expect(document.activeElement).toBe(focusable ? button : after);
      }
    });

    for (const variant of buttonVariants) {
      it(`draws the focus ring of the ${variant} button on keyboard focus, offset and inside .bds-focus-room`, async () => {
        const { adapter, button } = await mountButton({ label: 'Save', variant });
        const { before } = around(adapter.container!);
        before.focus();
        await userEvent.tab();
        expect(document.activeElement).toBe(button);
        expect(focusRing(button)).toEqual({ drawn: true, inset: false, inRoom: true });
      });
    }

    for (const [size, token] of Object.entries(buttonSizes)) {
      it(`size ${size} is at least ${token} in both axes, and never below the 24px target (WCAG 2.5.8)`, async () => {
        const { button } = await mountButton({ label: 'Ok', size });
        const box = button.getBoundingClientRect();
        expect(box.height).toBe(tokenPx(token));
        expect(box.width).toBeGreaterThanOrEqual(tokenPx(token));
        expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
      });
    }

    it('keeps the label as the accessible name while loading; the spinner is decorative', async () => {
      const { button } = await mountButton({ label: 'Save', loading: true });
      expect(button.getAttribute('aria-busy')).toBe('true');
      expect(button.hasAttribute('aria-label')).toBe(false);
      expect(button.textContent).toBe('Save');
      const spinner = button.querySelector('svg')!;
      expect(spinner.getAttribute('aria-hidden')).toBe('true');
      expect(spinner.closest('.bds-spin')).not.toBeNull();
    });

    it('keeps a visible border in forced colors', async () => {
      await commands.emulateForcedColors('active');
      cleanups.push(() => commands.emulateForcedColors('none'));
      for (const variant of buttonVariants) {
        const { button } = await mountButton({ label: 'Save', variant });
        const style = getComputedStyle(button);
        expect(style.borderTopStyle).toBe('solid');
        expect(Number.parseFloat(style.borderTopWidth)).toBeGreaterThan(0);
        expect(style.borderTopColor).not.toBe(getComputedStyle(document.body).backgroundColor);
      }
    });
  });

  describe('button in a form', () => {
    it('does not submit by default (type "button")', async () => {
      const { form, submits } = formWithCounter();
      const { button } = await mountButton({ label: 'Save' }, form);
      expect(button.type).toBe('button');
      await userEvent.click(button);
      expect(submits).toEqual([]);
    });

    it('submits with type "submit", by click and by Enter', async () => {
      const { form, submits } = formWithCounter();
      const { button } = await mountButton({ label: 'Save', type: 'submit' }, form);
      await userEvent.click(button);
      button.focus();
      await userEvent.keyboard('{Enter}');
      expect(submits).toEqual(['submit', 'submit']);
    });

    it('does not submit while loading: not by click, not by Enter, not by implicit submission from a field', async () => {
      const { form, input, submits } = formWithCounter();
      const { button } = await mountButton({ label: 'Save', type: 'submit', loading: true }, form);
      await userEvent.click(button);
      button.focus();
      await userEvent.keyboard('{Enter}');
      input.focus();
      await userEvent.keyboard('{Enter}');
      expect(submits).toEqual([]);
    });

    it('a disabled submit button does not submit', async () => {
      const { form, submits } = formWithCounter();
      const { button } = await mountButton({ label: 'Save', type: 'submit', disabled: true }, form);
      button.click();
      expect(submits).toEqual([]);
    });
  });
  return mountButton;
}

async function mountToggle(suite: BrowserSuite, props: object) {
  const adapter = await mount(suite.createAdapter(), props);
  const input = adapter.locate('root') as HTMLInputElement;
  expect(input).not.toBeNull();
  return { adapter, input, label: input.closest('label')! };
}

function toggleTests(suite: BrowserSuite, control: 'box' | 'switch') {
  it('is in the tab order and leaves it when disabled', async () => {
    for (const [props, focusable] of [[{}, true], [{ disabled: true }, false]] as const) {
      const { adapter, input } = await mountToggle(suite, { label: 'Option', ...props });
      const { before, after } = around(adapter.container!);
      before.focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(focusable ? input : after);
    }
  });

  const [off, on] = control === 'box' ? ['unchecked', 'checked'] : ['off', 'on'];
  for (const checked of [false, true]) {
    const state = checked ? on : off;
    it(`draws the focus ring of the ${state} ${control} on keyboard focus, offset and inside .bds-focus-room`, async () => {
      const { adapter, input } = await mountToggle(suite, { label: 'Option', checked });
      const { before } = around(adapter.container!);
      before.focus();
      await userEvent.tab();
      expect(document.activeElement).toBe(input);
      expect(focusRing(input)).toEqual({ drawn: true, inset: false, inRoom: true });
    });
  }

  it(`the label is the target: at least 24px in both axes (WCAG 2.5.8), and the ${control === 'box' ? 'box' : 'track'} with its room is too`, async () => {
    const { input, label } = await mountToggle(suite, { label: 'Ok' });
    for (const element of [label, input.closest('.bds-focus-room')!]) {
      const box = element.getBoundingClientRect();
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(24);
    }
  });
}

function visibleGlyphs(label: Element) {
  return [...label.querySelectorAll('svg')]
    .filter((svg) => getComputedStyle(svg).visibility === 'visible')
    .map((svg) => svg.closest<HTMLElement>('[data-glyph]')!.dataset.glyph);
}

export function checkboxTests<Mode extends string>(suite: FormSuite<Mode>) {
  formTests(checkboxContract, suite);
  describe('checkbox accessibility', () => {
    toggleTests(suite, 'box');
    it('shows the check glyph when checked and the indeterminate glyph when mixed, never both', async () => {
      expect(visibleGlyphs((await mountToggle(suite, { label: 'A' })).label)).toEqual([]);
      expect(visibleGlyphs((await mountToggle(suite, { label: 'B', checked: true })).label)).toEqual(['check']);
      expect(visibleGlyphs((await mountToggle(suite, { label: 'C', checked: true, indeterminate: true })).label)).toEqual(['indeterminate']);
      expect(visibleGlyphs((await mountToggle(suite, { label: 'D', indeterminate: true })).label)).toEqual(['indeterminate']);
    });

    it('keeps the box border and the glyph visible in forced colors', async () => {
      await commands.emulateForcedColors('active');
      cleanups.push(() => commands.emulateForcedColors('none'));
      const { input, label } = await mountToggle(suite, { label: 'Option', checked: true });
      const canvas = getComputedStyle(document.body).backgroundColor;
      const style = getComputedStyle(input);
      expect(style.borderTopStyle).toBe('solid');
      expect(style.borderTopColor).not.toBe(canvas);
      const glyph = label.querySelector('[data-glyph="check"] path')!;
      expect(getComputedStyle(glyph).stroke).not.toBe(canvas);
      expect(getComputedStyle(glyph).stroke).not.toBe(style.backgroundColor);
    });
  });
}

export function switchTests<Mode extends string>(suite: FormSuite<Mode>) {
  async function mountSwitch(props: object) {
    const toggle = await mountToggle(suite, props);
    return { ...toggle, thumb: toggle.label.querySelector('.bds-switch__thumb')! };
  }

  formTests(switchContract, suite);
  describe('switch accessibility', () => {
    toggleTests(suite, 'switch');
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
}

const options = [
  { value: 'a', label: 'First' },
  { value: 'b', label: 'Second' },
  { value: 'c', label: 'Third' },
];

export function radioGroupTests<Mode extends string>(suite: FormSuite<Mode>) {
  async function mountGroup(props: object) {
    const adapter = await mount(suite.createAdapter(), { label: 'Choice', options, ...props });
    const radios = (['radio-a', 'radio-b', 'radio-c'] as const).map((part) => adapter.locate(part) as HTMLInputElement);
    return { adapter, radios };
  }

  formTests(radioGroupContract, suite);
  describe('radio group accessibility', () => {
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
}
