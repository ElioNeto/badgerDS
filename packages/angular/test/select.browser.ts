import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { runScenario, type Scenario } from '@teamcode/badgerds-contract';
import { contract } from '@teamcode/badgerds-contract/components/select';
import { focusRing } from '@teamcode/badgerds-contract/dom';
import { describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { formModes, selectAdapter, selectFormAdapter } from './adapter';
import { expectNoViolations } from './axe';

async function checkAccessibility(adapter: ReturnType<typeof selectAdapter | typeof selectFormAdapter>, scenario: Scenario) {
  const handle = await adapter.mount(scenario.props);
  try {
    for (const step of scenario.steps) await adapter.act(step);
    await expectNoViolations(adapter.container!, { theme: 'dark' });
  } finally {
    await handle.unmount();
  }
}

describe('native select', () => {
  for (const scenario of contract.scenarios) {
    it(scenario.name, async () => {
      expect((await runScenario(selectAdapter(), scenario)).diffs).toEqual([]);
    });
    it(`axe: ${scenario.name}`, () => checkAccessibility(selectAdapter(), scenario));
  }
  for (const scenario of contract.formScenarios!) {
    for (const mode of formModes) {
      it(`${mode}: ${scenario.name}`, async () => {
        expect((await runScenario(selectFormAdapter(mode), scenario)).diffs).toEqual([]);
      });
    }
    it(`axe in a form: ${scenario.name}`, () => checkAccessibility(selectFormAdapter('reactive'), scenario));
  }
});

const options = [
  { value: 'a', label: 'Amber', disabled: false },
  { value: 'b', label: 'Blue', disabled: true },
  { value: 'c', label: 'Green', disabled: false },
];
const props = { label: 'Colour', name: 'colour', placeholder: 'Choose', options };

it('preserves native focus, user edits and the reset default in a standalone form', async () => {
  const adapter = selectAdapter();
  const handle = await adapter.mount({ ...props, value: 'a' });
  const form = document.body.appendChild(document.createElement('form'));
  const before = form.appendChild(document.createElement('button'));
  before.type = 'button';
  form.append(adapter.container!);
  onTestFinished(() => { handle.unmount(); form.remove(); });
  const select = adapter.locate('root') as HTMLSelectElement;
  await expect.element(page.elementLocator(select)).toHaveAccessibleName('Colour');
  before.focus();
  await userEvent.tab();
  expect(document.activeElement).toBe(select);
  expect(focusRing(select)).toEqual({ drawn: true, inset: false, inRoom: true });
  await userEvent.keyboard('{ArrowDown}');
  expect(select.selectedOptions[0]?.textContent).toBe('Green');
  expect([...new FormData(form)]).toEqual([['colour', 'c']]);
  form.reset();
  expect([...new FormData(form)]).toEqual([['colour', 'a']]);
  expect(adapter.observe().events).toEqual([{ name: 'changed', detail: 'c' }]);
});

for (const mode of formModes) {
  it.each([
    { reason: 'no model value', value: null, options },
    { reason: 'no matching option', value: 'c', options: [] },
  ])(`${mode}: enabling a required field with $reason restores its required error`, async (initial) => {
    const adapter = selectFormAdapter(mode);
    const handle = await adapter.mount({ ...props, value: initial.value, options: initial.options, required: true });
    onTestFinished(() => handle.unmount());
    const field = adapter.locate('root') as HTMLSelectElement;
    expect(adapter.control.errors).toEqual({ required: true });
    await adapter.act({ kind: 'setProps', props: { disabled: true } });
    expect(adapter.control.status).toBe('DISABLED');
    expect(field.willValidate).toBe(false);
    await adapter.act({ kind: 'setProps', props: { disabled: false } });
    expect(field.validity.valueMissing).toBe(true);
    expect(adapter.form.checkValidity()).toBe(false);
    expect(adapter.control.errors).toEqual({ required: true });
    expect(adapter.control.parent?.invalid).toBe(true);
    expect(adapter.observe().events).toEqual([]);
  });

  it(`${mode}: a real empty-valued choice after the first option differs from a null model`, async () => {
    const adapter = selectFormAdapter(mode);
    const handle = await adapter.mount({
      label: 'Colour', name: 'colour', options: [options[0], { value: '', label: 'None' }], required: true, value: 'a',
    });
    onTestFinished(() => handle.unmount());
    await adapter.act({ kind: 'press', key: 'End', target: 'root' });
    expect(adapter.control.value).toBe('');
    expect(adapter.control.valid).toBe(true);
    expect(adapter.form.checkValidity()).toBe(true);
    expect([...new FormData(adapter.form)]).toEqual([['colour', '']]);
    adapter.control.setValue(null);
    expect(adapter.control.errors).toEqual({ required: true });
    expect(adapter.form.checkValidity()).toBe(false);
    expect([...new FormData(adapter.form)]).toEqual([]);
    expect(adapter.observe().events).toEqual([{ name: 'changed', detail: '' }]);
  });

  it(`${mode}: an empty required model without a placeholder stays empty through native reset`, async () => {
    const adapter = selectFormAdapter(mode);
    const handle = await adapter.mount({ label: 'Colour', name: 'colour', options, required: true, value: '' });
    onTestFinished(() => handle.unmount());
    const field = adapter.locate('root') as HTMLSelectElement;
    expect(adapter.control.errors).toEqual({ required: true });
    expect(field.validity.valueMissing).toBe(true);
    expect([...new FormData(adapter.form)]).toEqual([]);
    await adapter.act({ kind: 'press', key: 'Home', target: 'root' });
    expect(adapter.control.value).toBe('a');
    expect([...new FormData(adapter.form)]).toEqual([['colour', 'a']]);
    const reset = adapter.form.appendChild(document.createElement('button'));
    reset.type = 'reset';
    reset.click();
    expect(field.validity.valueMissing).toBe(true);
    expect(adapter.control.errors).toEqual({ required: true });
    expect([...new FormData(adapter.form)]).toEqual([]);
    expect(adapter.observe().events).toEqual([{ name: 'changed', detail: 'a' }]);
  });

  it(`${mode}: a model write and option replacement update validity and submission silently`, async () => {
    const adapter = selectFormAdapter(mode);
    const handle = await adapter.mount({ label: 'Colour', name: 'colour', options, required: true, value: 'a' });
    onTestFinished(() => handle.unmount());
    adapter.control.setValue('c');
    expect([...new FormData(adapter.form)]).toEqual([['colour', 'c']]);
    await adapter.act({ kind: 'setProps', props: { options: options.slice(0, 2) } });
    expect(adapter.control.value).toBe('c');
    expect(adapter.control.errors).toEqual({ required: true });
    expect(adapter.form.checkValidity()).toBe(false);
    expect([...new FormData(adapter.form)]).toEqual([]);
    await adapter.act({ kind: 'setProps', props: { options } });
    expect(adapter.control.valid).toBe(true);
    expect([...new FormData(adapter.form)]).toEqual([['colour', 'c']]);
    expect(adapter.observe().events).toEqual([]);
  });

  it(`${mode}: native submit blocks the placeholder, accepts a choice and omits a disabled control`, async () => {
    const adapter = selectFormAdapter(mode);
    const handle = await adapter.mount({ ...props, value: '', required: true });
    onTestFinished(() => handle.unmount());
    adapter.form.noValidate = false;
    const select = adapter.locate('root') as HTMLSelectElement;
    adapter.form.requestSubmit();
    expect(select.validity.valueMissing).toBe(true);
    expect(adapter.observe().form?.submitted).toBeNull();
    await adapter.act({ kind: 'press', key: 'End', target: 'root' });
    adapter.form.requestSubmit();
    expect(adapter.control.value).toBe('c');
    expect(adapter.control.dirty).toBe(true);
    expect(adapter.observe().form?.submitted).toEqual([['colour', 'c']]);
    await adapter.act({ kind: 'setProps', props: { disabled: true } });
    adapter.form.requestSubmit();
    expect(adapter.control.disabled).toBe(true);
    expect(adapter.observe().form?.submitted).toEqual([]);
  });
}

it('standalone: options arriving later resolve the owner value and reordering preserves a user edit', async () => {
  const adapter = selectAdapter();
  const handle = await adapter.mount({ ...props, options: [], value: 'c' });
  onTestFinished(() => handle.unmount());
  await adapter.act({ kind: 'setProps', props: { options } });
  expect(adapter.observe().value).toBe('c');
  await adapter.act({ kind: 'press', key: 'ArrowUp', target: 'root' });
  await adapter.act({ kind: 'setProps', props: { options: [...options].reverse() } });
  expect(adapter.observe().value).toBe('a');
  expect(adapter.observe().events).toEqual([{ name: 'changed', detail: 'a' }]);
});

it.each([undefined, 'unlisted'])('standalone: missing value %s stays unsubmitted through native reset', async value => {
  const adapter = selectAdapter();
  const handle = await adapter.mount({ label: 'Colour', name: 'colour', options, required: true, value });
  const field = adapter.locate('root') as HTMLSelectElement;
  const form = document.body.appendChild(document.createElement('form'));
  form.append(adapter.container!);
  onTestFinished(() => { handle.unmount(); form.remove(); });
  expect([...new FormData(form)]).toEqual([]);
  await adapter.act({ kind: 'press', key: 'End', target: 'root' });
  form.addEventListener('reset', event => event.preventDefault(), { once: true });
  form.reset();
  expect([...new FormData(form)]).toEqual([['colour', 'c']]);
  form.reset();
  expect(field.validity.valueMissing).toBe(true);
  expect([...new FormData(form)]).toEqual([]);
  expect(adapter.observe().events).toEqual([{ name: 'changed', detail: 'c' }]);
});

for (const binding of formModes) {
  it(`${binding}: an authored empty first option remains the native placeholder`, async () => {
    const adapter = selectFormAdapter(binding);
    const handle = await adapter.mount({ label: 'Colour', name: 'colour', required: true, value: 'unlisted',
      options: [{ value: '', label: 'Choose' }, { value: 'a', label: 'Amber' }] });
    onTestFinished(() => handle.unmount());
    const field = adapter.locate('root') as HTMLSelectElement;
    expect(field.selectedOptions[0].text).toBe('Choose');
    expect(field.validity.valueMissing).toBe(true);
    expect([...new FormData(field.form!)]).toEqual([['colour', '']]);
  });

  it.each([undefined, 'unlisted'])(`${binding}: a missing choice (%s) has no form entry and survives reset`, async (value) => {
    const adapter = selectFormAdapter(binding);
    const handle = await adapter.mount({
      label: 'Colour', name: 'colour', options: [{ value: 'a', label: 'Amber' }], required: true,
      ...(value === undefined ? {} : { value }),
    });
    onTestFinished(() => handle.unmount());
    const field = adapter.locate('root') as HTMLSelectElement;
    const form = field.form!;
    const expectEmpty = () => {
      expect(field.value).toBe('');
      expect(field.validity.valueMissing).toBe(true);
      expect([...new FormData(form)]).toEqual([]);
      expect(adapter.observe().form?.valid).toBe(false);
    };
    expectEmpty();
    expect(adapter.observe().events).toEqual([]);
    await adapter.act({ kind: 'press', key: 'Home', target: 'root' });
    expect(form.checkValidity()).toBe(true);
    expect([...new FormData(form)]).toEqual([['colour', 'a']]);
    await adapter.act({ kind: 'reset' });
    expectEmpty();
    expect(adapter.observe().events).toEqual([{ name: 'changed', detail: 'a' }]);
    await adapter.act({ kind: 'setProps', props: { required: false } });
    expect(form.checkValidity()).toBe(true);
    expect(adapter.observe().form?.valid).toBe(true);
    expect([...new FormData(form)]).toEqual([]);
  });
}
