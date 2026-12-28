import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { runScenario } from '@teamcode/badgerds-contract';
import { contract } from '@teamcode/badgerds-contract/components/combobox';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { Combobox, type ComboboxProps } from '../src';
import { comboboxAdapter, comboboxFormAdapter, formModes } from './adapter';
import { expectNoViolations } from './axe';

const props = {
  label: 'Colour', name: 'colour', placeholder: 'Choose', noResultsText: 'No colours match',
  options: [{ value: 'a', label: 'Amber' }, { value: 'b', label: 'Blue', disabled: true }, { value: 'g', label: 'Green' }],
};
function render(...fields: ComboboxProps[]) {
  const form = document.body.appendChild(document.createElement('form'));
  const root = createRoot(form);
  const update = (...next: ComboboxProps[]) => flushSync(() =>
    root.render(next.map((field, index) => createElement(Combobox, { ...field, key: index }))));
  update(...fields);
  onTestFinished(() => { root.unmount(); form.remove(); });
  return { form, update, input: form.querySelector<HTMLInputElement>('[role="combobox"]')! };
}

for (const scenario of contract.scenarios) {
  it(scenario.name, async () => expect((await runScenario(comboboxAdapter(), scenario)).diffs).toEqual([]));
}
for (const mode of formModes) {
  for (const scenario of contract.formScenarios!) {
    it(`${mode}: ${scenario.name}`, async () => expect((await runScenario(comboboxFormAdapter(mode), scenario)).diffs).toEqual([]));
  }
}

it('announces the supplied empty message and blocks an uncommitted query at native submit', async () => {
  const { form, input } = render({ ...props, required: true });
  const submitted = vi.fn((event: SubmitEvent) => event.preventDefault());
  form.addEventListener('submit', submitted);
  await userEvent.fill(input, 'no match');
  expect(form.querySelector('[aria-live="polite"]')?.textContent).toBe(props.noResultsText);
  expect(input.hasAttribute('aria-activedescendant')).toBe(false);
  expect(new FormData(form).get('colour')).toBe('');
  form.requestSubmit();
  expect(submitted).not.toHaveBeenCalled();
  await expectNoViolations(form, { theme: 'dark' });
  await userEvent.fill(input, 'Gre');
  await userEvent.keyboard('{ArrowDown}{Enter}');
  form.requestSubmit();
  expect(submitted).toHaveBeenCalledOnce();
  expect(new FormData(form).get('colour')).toBe('g');
});

it('lets a controlled owner reject a commit and replace the value silently', async () => {
  const onChanged = vi.fn();
  const { form, input, update } = render({ ...props, value: 'a', onChanged });
  input.focus();
  await userEvent.keyboard('{ArrowDown}{End}{Enter}');
  expect(onChanged.mock.calls).toEqual([['g']]);
  expect(input.value).toBe('Amber');
  expect(new FormData(form).get('colour')).toBe('a');
  update({ ...props, value: 'g', onChanged });
  expect(input.value).toBe('Green');
  expect(onChanged.mock.calls).toEqual([['g']]);
});

it('restores the original form value on reset and respects cancellation while editing', async () => {
  const onChanged = vi.fn();
  const { form, input } = render({ ...props, defaultValue: 'a', onChanged });
  input.focus();
  await userEvent.keyboard('{ArrowDown}{End}{Enter}');
  await userEvent.fill(input, 'Blue');
  form.addEventListener('reset', event => event.preventDefault(), { once: true });
  form.reset();
  await expect.element(page.elementLocator(input)).toHaveValue('Blue');
  expect(new FormData(form).get('colour')).toBe('g');
  form.reset();
  expect(new FormData(form).get('colour')).toBe('a');
  await expect.element(page.elementLocator(input)).toHaveValue('Amber');
  expect(input.getAttribute('aria-expanded')).toBe('false');
  expect(onChanged.mock.calls).toEqual([['g']]);
});

it('resolves the active ID inside each instance and restores the committed label on Escape', async () => {
  const { form } = render({ ...props, defaultValue: 'a' }, { ...props, label: 'Other' });
  const ids = new Set<string>();
  for (const name of ['Colour', 'Other']) {
    const field = page.getByRole('combobox', { name });
    await userEvent.fill(field, 'Gre');
    await userEvent.keyboard('{ArrowDown}');
    const option = form.querySelector('[role="option"]')!;
    ids.add(option.id);
    await expect.element(field).toHaveAttribute('aria-activedescendant', option.id);
    await expectNoViolations(form, { theme: 'dark' });
    await userEvent.keyboard('{Escape}');
    await expect.element(field).toHaveValue(name === 'Colour' ? 'Amber' : '');
  }
  expect(ids.size).toBe(2);
});

it.each(['ArrowLeft', 'ArrowRight'])('returns to text editing on %s without committing the old suggestion', async key => {
  const onChanged = vi.fn();
  const { form, input } = render({ ...props, defaultValue: 'a', onChanged });
  input.focus();
  await userEvent.keyboard('{ArrowDown}{End}');
  const active = form.querySelector('[aria-selected="true"]')!;
  expect(active.id).toBe(input.getAttribute('aria-activedescendant'));
  expect(active.textContent).toBe('Green');
  expect(new FormData(form).get('colour')).toBe('a');
  input.setSelectionRange(2, 2);
  await userEvent.keyboard(`{${key}}`);
  expect(input.selectionStart).toBe(key === 'ArrowLeft' ? 1 : 3);
  expect(input.hasAttribute('aria-activedescendant')).toBe(false);
  expect(form.querySelector('[aria-selected="true"]')).toBeNull();
  await userEvent.keyboard('{Enter}');
  expect(new FormData(form).get('colour')).toBe('a');
  expect(onChanged).not.toHaveBeenCalled();
});

it.each(['', 'a'])('resets text, popup, validity and submission synchronously to default "%s"', async initial => {
  const { form, input } = render({ ...props, defaultValue: initial, required: true });
  const submissions: FormDataEntryValue[] = [];
  form.onsubmit = event => {
    event.preventDefault();
    submissions.push(...new FormData(form).getAll('colour'));
  };
  input.focus();
  await userEvent.keyboard('{ArrowDown}{End}{Enter}');
  await userEvent.fill(input, 'Gre');
  await userEvent.keyboard('{ArrowDown}');
  // Even a cancelling listener on an ancestor runs before the native reset default action.
  document.addEventListener('reset', event => event.preventDefault(), { once: true });
  form.reset();
  expect(input.value).toBe('Gre');
  expect(input.getAttribute('aria-expanded')).toBe('true');
  expect(form.checkValidity()).toBe(true);
  expect(new FormData(form).get('colour')).toBe('g');
  form.reset();
  form.requestSubmit();
  expect(input.value).toBe(initial ? 'Amber' : '');
  expect(input.getAttribute('aria-expanded')).toBe('false');
  expect(input.hasAttribute('aria-activedescendant')).toBe(false);
  expect(form.querySelector('[role="listbox"]')).toBeNull();
  expect(form.checkValidity()).toBe(Boolean(initial));
  expect(new FormData(form).get('colour')).toBe(initial);
  expect(submissions).toEqual(initial ? ['a'] : []);
});

it('clears a stale validation error before a submit immediately following reset', async () => {
  const { form, input } = render({ ...props, options: [...props.options, { value: '', label: 'None' }],
    defaultValue: 'a', required: true });
  input.focus();
  await userEvent.keyboard('{ArrowDown}{End}{Enter}');
  expect(input.validity.customError).toBe(true);
  let submitted: FormDataEntryValue | null = null;
  form.onsubmit = event => {
    event.preventDefault();
    submitted = new FormData(form).get('colour');
  };
  form.reset();
  form.requestSubmit();
  expect(input.validity.valid).toBe(true);
  expect(input.value).toBe('Amber');
  expect(submitted).toBe('a');
});
