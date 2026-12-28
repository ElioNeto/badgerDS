import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import { expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { selectAdapter as angular, selectFormAdapter as angularForm } from '../../angular/test/adapter';
import angularCss from '../../angular/src/select/select.css?raw';
import { selectAdapter as react, selectFormAdapter as reactForm } from '../../react/test/adapter';
import reactCss from '../../react/src/select/select.css?raw';
import { contract } from '../src/components/select.contract';
import { choice } from '../src/scenarios/selection';
import { selectionParity } from './selection-parity';

selectionParity(contract, { react, angular, reactForm, angularForm, reactCss, angularCss });

for (const [binding, create] of Object.entries({
  'React controlled': () => reactForm('controlled'), 'React uncontrolled': () => reactForm('uncontrolled'),
  'Angular reactive': () => angularForm('reactive'), 'Angular template': () => angularForm('template'),
})) {
  it(`${binding}: a disabled option selected by the owner satisfies required and is omitted from submission`, async () => {
    const adapter = create();
    const handle = await adapter.mount({ ...choice, value: 'b', required: true });
    onTestFinished(() => handle.unmount());
    const field = adapter.locate('root') as HTMLSelectElement;
    expect(field.value).toBe('b');
    expect(field.selectedOptions[0].disabled).toBe(true);
    expect(field.willValidate).toBe(true);
    expect(field.form!.checkValidity()).toBe(true);
    expect(adapter.observe().form?.valid).toBe(true);
    expect([...new FormData(field.form!)]).toEqual([]);

    const enabled = choice.options.map(option => ({ ...option, disabled: false }));
    await adapter.act({ kind: 'setProps', props: { options: enabled } });
    expect(field.selectedOptions[0].disabled).toBe(false);
    expect([...new FormData(field.form!)]).toEqual([[choice.name, 'b']]);
    expect(adapter.observe().events).toEqual([]);
  });
}

for (const [framework, create] of Object.entries({ React: react, Angular: angular })) {
  it(`${framework}: the named native select shows the placeholder and typeahead uses option labels`, async () => {
    const adapter = create();
    const handle = await adapter.mount({ ...choice, value: '' });
    onTestFinished(() => handle.unmount());
    const select = adapter.locate('root') as HTMLSelectElement;
    expect(select).toBeInstanceOf(HTMLSelectElement);
    await expect.element(page.elementLocator(select)).toHaveAccessibleName(choice.label);
    expect(select.selectedOptions[0]?.label).toBe(choice.placeholder);
    expect(Array.from(select.options).find(option => option.value === 'b')?.disabled).toBe(true);
    select.focus();
    await userEvent.keyboard('g');
    expect(select.selectedOptions[0]?.label).toBe('Green');
    expect(select.value).toBe('c');
  });
}

for (const [binding, create] of Object.entries({
  'React controlled': () => reactForm('controlled'), 'React uncontrolled': () => reactForm('uncontrolled'),
  'Angular reactive': () => angularForm('reactive'), 'Angular template': () => angularForm('template'),
})) {
  it(`${binding}: an authored empty first option remains the native placeholder`, async () => {
    const adapter = create();
    const handle = await adapter.mount({ label: 'Colour', name: 'colour', required: true, value: 'unlisted',
      options: [{ value: '', label: 'Choose' }, { value: 'a', label: 'Amber' }] });
    onTestFinished(() => handle.unmount());
    const field = adapter.locate('root') as HTMLSelectElement;
    expect(field.selectedOptions[0].text).toBe('Choose');
    expect(field.validity.valueMissing).toBe(true);
    expect([...new FormData(field.form!)]).toEqual([['colour', '']]);
  });

  it.each([undefined, 'unlisted'])(`${binding}: a missing choice (%s) has no form entry and survives reset`, async (value) => {
    const adapter = create();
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
