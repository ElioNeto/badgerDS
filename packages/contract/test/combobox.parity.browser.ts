import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import { expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { comboboxAdapter as angular, comboboxFormAdapter as angularForm } from '../../angular/test/adapter';
import angularCss from '../../angular/src/combobox/combobox.css?raw';
import { comboboxAdapter as react, comboboxFormAdapter as reactForm } from '../../react/test/adapter';
import reactCss from '../../react/src/combobox/combobox.css?raw';
import { contract } from '../src/components/combobox.contract';
import { choice } from '../src/scenarios/selection';
import { selectionParity } from './selection-parity';

selectionParity(contract, { react, angular, reactForm, angularForm, reactCss, angularCss });

const field = { ...choice, value: 'a', noResultsText: 'Nothing in this colour list matches.' };
const bindings = {
  'React controlled': () => reactForm('controlled'),
  'React uncontrolled': () => reactForm('uncontrolled'),
  'Angular reactive': () => angularForm('reactive'),
  'Angular template': () => angularForm('template'),
};

/** Resolve the actual ID in the document, independently of the adapter's parity normalization. */
function referencedBy(input: HTMLInputElement, attribute: string): Element {
  const id = input.getAttribute(attribute);
  expect(id).toBeTruthy();
  const matches = input.ownerDocument.querySelectorAll(`#${CSS.escape(id!)}`);
  expect(matches).toHaveLength(1);
  return matches[0]!;
}

it('each mounted instance resolves its own label, listbox and active option', async () => {
  const instances = [
    { adapter: react(), label: 'First colour' },
    { adapter: angular(), label: 'Second colour' },
  ];
  for (const { adapter, label } of instances) {
    const handle = await adapter.mount({ ...field, label });
    onTestFinished(() => handle.unmount());
  }
  for (const { adapter, label } of instances) {
    const input = adapter.locate('root') as HTMLInputElement;
    const editor = page.elementLocator(input);
    await expect.element(editor).toHaveAccessibleName(label);
    await editor.fill('Gre');
    await userEvent.keyboard('{End}');
    const ownedList = referencedBy(input, 'aria-controls');
    expect(ownedList).toBe(adapter.locate('listbox'));
    expect(referencedBy(input, 'aria-activedescendant')).toBe(adapter.locate('option-c'));
    expect(ownedList.contains(adapter.locate('option-c'))).toBe(true);
  }
});

for (const [binding, create] of Object.entries(bindings)) {
  it(`${binding}: search, no results and Escape keep the original form selection`, async () => {
    const adapter = create();
    const handle = await adapter.mount(field);
    onTestFinished(() => handle.unmount());
    const input = adapter.locate('root') as HTMLInputElement;
    const editor = page.elementLocator(input);
    await expect.element(editor).toHaveAccessibleName(field.label);
    await expect.element(editor).toHaveValue('Amber');

    await editor.fill('Gre');
    await userEvent.keyboard('{End}');
    const list = referencedBy(input, 'aria-controls');
    expect(list).toBe(adapter.locate('listbox'));
    expect(list.getAttribute('role')).toBe('listbox');
    const active = referencedBy(input, 'aria-activedescendant');
    expect(list.contains(active)).toBe(true);
    expect(active.getAttribute('role')).toBe('option');
    await expect.element(page.elementLocator(active)).toHaveAccessibleName('Green');
    expect(document.activeElement).toBe(input);
    expect([...new FormData(input.form!)]).toEqual([[field.name, 'a']]);
    expect(adapter.locate('status')?.textContent ?? '').not.toContain(field.noResultsText);

    await editor.fill('zzz');
    await expect.element(editor).toHaveValue('zzz');
    await expect.element(editor).not.toHaveAttribute('aria-activedescendant');
    expect(referencedBy(input, 'aria-controls').querySelectorAll('[role="option"]')).toHaveLength(0);
    const status = adapter.locate('status')!;
    await expect.element(page.elementLocator(status)).toBeVisible();
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent?.trim()).toBe(field.noResultsText);

    await userEvent.keyboard('{Escape}');
    await expect.element(editor).toHaveValue('Amber');
    await expect.element(editor).toHaveAttribute('aria-expanded', 'false');
    await expect.element(editor).not.toHaveAttribute('aria-activedescendant');
    expect(document.activeElement).toBe(input);
    expect([...new FormData(input.form!)]).toEqual([[field.name, 'a']]);
    expect(adapter.observe().events).toEqual([]);
  });

  it(`${binding}: required validation blocks a typed query until the user commits an option`, async () => {
    const adapter = create();
    const handle = await adapter.mount({ ...field, value: '', required: true });
    onTestFinished(() => handle.unmount());
    const input = adapter.locate('root') as HTMLInputElement;
    const form = input.form!;
    form.noValidate = false;
    const submissions: FormData[] = [];
    form.addEventListener('submit', event => {
      event.preventDefault();
      submissions.push(new FormData(form));
    });

    await page.elementLocator(input).fill('Gre');
    expect(form.checkValidity()).toBe(false);
    form.requestSubmit();
    expect(submissions).toHaveLength(0);
    await userEvent.keyboard('{End}{Enter}');
    await expect.element(page.elementLocator(input)).toHaveValue('Green');
    expect(form.checkValidity()).toBe(true);
    form.requestSubmit();
    expect(submissions.map(data => [...data])).toEqual([[[field.name, 'c']]]);
  });
}

for (const [framework, create] of Object.entries({ React: react, Angular: angular })) {
  it(`${framework}: the supplied filter decides which option is offered and committed`, async () => {
    const adapter = create();
    const filter = vi.fn((query: string, option: { value: string }) => query === 'leaf' && option.value === 'c');
    const handle = await adapter.mount({ ...field, value: '', filter });
    onTestFinished(() => handle.unmount());
    const input = adapter.locate('root') as HTMLInputElement;
    const editor = page.elementLocator(input);

    // The default search would accept "Gre" and reject "leaf".
    await editor.fill('Gre');
    expect(referencedBy(input, 'aria-controls').querySelectorAll('[role="option"]')).toHaveLength(0);
    expect(adapter.locate('status')?.textContent?.trim()).toBe(field.noResultsText);
    await editor.fill('leaf');
    expect(filter).toHaveBeenCalledWith('leaf', expect.objectContaining({ value: 'c', label: 'Green' }));
    const options = referencedBy(input, 'aria-controls').querySelectorAll('[role="option"]');
    expect(options).toHaveLength(1);
    await expect.element(page.elementLocator(options[0]!)).toHaveAccessibleName('Green');
    await userEvent.keyboard('{End}{Enter}');
    await expect.element(editor).toHaveValue('Green');
    expect(adapter.observe().events).toEqual([{ name: 'changed', detail: 'c' }]);
  });
}
