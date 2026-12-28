// Button, React implementation. The same suite runs in packages/angular (only the import block differs): every
// contract scenario through the adapter, axe in every scenario, the keyboard map, the tab order, the focus ring in
// .bds-focus-room, the target size, form submission and forced colors.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { runScenario } from '@teamcode/badgerds-contract';
import { buttonSizes, buttonVariants, contract } from '@teamcode/badgerds-contract/components/button';
import { focusRing } from '@teamcode/badgerds-contract/dom';
import { commands, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it } from 'vitest';
import { buttonAdapter } from './adapter';
import { expectNoViolations } from './axe';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Mounts the button through the adapter (inside `parent` when given) and returns it; unmounted after the test. */
async function mountButton(props: Record<string, unknown>, parent?: Element) {
  const adapter = buttonAdapter();
  const handle = await adapter.mount(props as never);
  cleanups.push(() => handle.unmount());
  if (parent) parent.append(adapter.container!);
  const button = adapter.locate('root') as HTMLButtonElement;
  expect(button).not.toBeNull();
  return { adapter, button };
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

const tokenPx = (name: string) => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));

describe('button contract scenarios', () => {
  for (const scenario of contract.scenarios) {
    it(scenario.name, async () => {
      expect((await runScenario(buttonAdapter(), scenario)).diffs).toEqual([]);
    });
  }

  it('every key of the keyboard map is pressed by some scenario', () => {
    const pressed = new Set(contract.scenarios.flatMap((s) => s.steps.flatMap((step) => (step.kind === 'press' ? [step.key] : []))));
    for (const { key } of contract.keyboard) expect(pressed).toContain(key);
  });
});

describe('button accessibility', () => {
  it('does not propagate a loading activation to an ancestor', async () => {
    const { adapter, button } = await mountButton({ label: 'Save', loading: true });
    let calls = 0;
    button.parentElement!.addEventListener('click', () => { calls += 1; });
    const ancestor = document.createElement('div');
    adapter.container!.before(ancestor);
    ancestor.append(adapter.container!);
    cleanups.push(() => ancestor.remove());
    ancestor.addEventListener('click', () => { calls += 1; });
    await userEvent.click(button);
    expect(calls).toBe(0);
  });

  it('does not propagate a click on content inside a disabled button', async () => {
    const { adapter, button } = await mountButton({ label: 'Save', disabled: true });
    let calls = 0;
    adapter.container!.addEventListener('click', () => { calls += 1; });
    (button.querySelector('.bds-button__label') as HTMLElement).click();
    expect(calls).toBe(0);
  });
  for (const scenario of contract.scenarios) {
    it(`has no axe violation: ${scenario.name} (${scenario.states.join(', ')})`, async () => {
      const { adapter } = await mountButton(scenario.props);
      for (const step of scenario.steps) await adapter.act(step);
      await expectNoViolations(adapter.container!, { theme: 'dark' });
    });
  }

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
