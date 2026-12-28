import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { runScenario } from '@teamcode/badgerds-contract';
import { contract } from '@teamcode/badgerds-contract/components/select';
import { focusRing } from '@teamcode/badgerds-contract/dom';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { Select, type SelectProps } from '../src';
import { formModes, selectAdapter, selectFormAdapter } from './adapter';
import { expectNoViolations } from './axe';

const props = {
  label: 'Colour', name: 'colour', placeholder: 'Choose a colour',
  options: [{ value: 'a', label: 'Amber' }, { value: 'g', label: 'Green' }],
};

function renderSelect(initial: SelectProps) {
  const form = document.body.appendChild(document.createElement('form'));
  const root = createRoot(form);
  const render = (next: SelectProps) => flushSync(() => root.render(createElement(Select, next)));
  render(initial);
  onTestFinished(() => { root.unmount(); form.remove(); });
  return { form, field: form.querySelector('select')!, render };
}

describe('React Select', () => {
  for (const scenario of contract.scenarios) {
    it(scenario.name, async () => {
      expect((await runScenario(selectAdapter(), scenario)).diffs).toEqual([]);
    });
  }
  for (const mode of formModes) {
    for (const scenario of contract.formScenarios!) {
      it(`${mode}: ${scenario.name}`, async () => {
        expect((await runScenario(selectFormAdapter(mode), scenario)).diffs).toEqual([]);
      });
    }
  }

  it('keeps the controlled selection until the owner accepts the change', async () => {
    const onChanged = vi.fn();
    const { field, form, render } = renderSelect({ ...props, value: 'a', onChanged });
    await userEvent.selectOptions(field, 'g');
    expect(onChanged.mock.calls).toEqual([['g']]);
    expect(field.value).toBe('a');
    render({ ...props, value: 'g', onChanged });
    expect(new FormData(form).get('colour')).toBe('g');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('submits an uncontrolled choice and restores the required placeholder on native reset', async () => {
    const onChanged = vi.fn();
    const { field, form } = renderSelect({ ...props, required: true, defaultValue: '', onChanged });
    const submissions: FormDataEntryValue[] = [];
    form.onsubmit = (event) => {
      event.preventDefault();
      submissions.push(...new FormData(form).getAll('colour'));
    };
    expect(field.selectedOptions[0].text).toBe(props.placeholder);
    expect(field.validity.valueMissing).toBe(true);
    form.requestSubmit();
    expect(submissions).toEqual([]);
    await userEvent.selectOptions(field, 'g');
    form.requestSubmit();
    expect(submissions).toEqual(['g']);
    form.reset();
    expect(field.validity.valueMissing).toBe(true);
    expect(onChanged.mock.calls).toEqual([['g']]);
  });

  it('exposes its visible label and shows the keyboard focus outline', async () => {
    const { field, form } = renderSelect(props);
    const select = page.getByRole('combobox', { name: props.label });
    await userEvent.tab();
    await expect.element(select).toHaveFocus();
    expect(focusRing(field)).toEqual({ drawn: true, inset: false, inRoom: true });
    await expectNoViolations(form, { theme: 'dark' });
  });

  it('updates the rendered options and keeps an uncontrolled selection through reordering', async () => {
    const onChanged = vi.fn();
    const { field, render } = renderSelect({ ...props, defaultValue: 'a', onChanged });
    await userEvent.selectOptions(field, 'g');
    render({ ...props, defaultValue: 'a', onChanged, options: [
      { value: 'g', label: 'Green (new)' }, { value: 'a', label: 'Amber', disabled: true },
    ] });
    expect(field.selectedOptions[0].text).toBe('Green (new)');
    expect(field.options[2].disabled).toBe(true);
    expect(onChanged.mock.calls).toEqual([['g']]);
  });

  it.each(['value', 'defaultValue'] as const)('%s resolves a missing option when it arrives and clears a removed option', (binding) => {
    const onChanged = vi.fn();
    const initial = { ...props, placeholder: undefined, [binding]: 'future', required: true, onChanged };
    const { form, field, render } = renderSelect(initial);
    expect([...new FormData(form)]).toEqual([]);
    render({ ...initial, options: [...props.options, { value: 'future', label: 'New' }] });
    expect([...new FormData(form)]).toEqual([['colour', 'future']]);
    render(initial);
    expect(field.validity.valueMissing).toBe(true);
    expect([...new FormData(form)]).toEqual([]);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('distinguishes a chosen empty-valued option from an absent default on native reset', async () => {
    const onChanged = vi.fn();
    const { field, form } = renderSelect({ ...props, placeholder: undefined, required: true, onChanged,
      options: [...props.options, { value: '', label: 'None' }] });
    expect(field.validity.valueMissing).toBe(true);
    field.focus();
    await userEvent.keyboard('{End}');
    expect(field.selectedOptions[0].label).toBe('None');
    expect(form.checkValidity()).toBe(true);
    expect([...new FormData(form)]).toEqual([['colour', '']]);
    form.addEventListener('reset', event => event.preventDefault(), { once: true });
    form.reset();
    expect([...new FormData(form)]).toEqual([['colour', '']]);
    form.reset();
    expect(field.validity.valueMissing).toBe(true);
    expect([...new FormData(form)]).toEqual([]);
    expect(onChanged.mock.calls).toEqual([['']]);
  });

  it.each([
    { required: true, defaultValue: '' },
    { required: true, defaultValue: 'a' },
    { disabled: true, defaultValue: 'g' },
  ])('passes axe with native constraints %o', async (state) => {
    const { form } = renderSelect({ ...props, ...state });
    await expectNoViolations(form, { theme: 'dark' });
  });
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
