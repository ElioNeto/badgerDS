// What only React does with the form controls, beyond the shared form scenarios (run in <name>.browser.ts and in the
// parity suite): a controlled value is the owner's, an uncontrolled one is the DOM's and comes back on reset, `onBlur`
// is what a form library reads as touched, and validation is native constraint validation.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { createElement, useState, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { page, userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Checkbox, Input, Radio, RadioGroup, Switch, type InputProps } from '../src/index';
import { CountedInput } from './counted-input';
import { RadioGroupFixture, type RadioGroupFixtureProps } from './adapter';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Renders `element` inside a native form and returns the form. */
function render<P extends object>(component: ComponentType<P>, props: P) {
  const form = document.body.appendChild(document.createElement('form'));
  const root = createRoot(form);
  flushSync(() => root.render(createElement(component, props)));
  cleanups.push(() => {
    flushSync(() => root.unmount());
    form.remove();
  });
  return {
    form,
    rerender: (next: P) => flushSync(() => root.render(createElement(component, next))),
  };
}

describe('input in React forms', () => {
  it('lets a controlled owner reject an edit or replace its value silently', async () => {
    const onChanged = vi.fn();
    const props = { label: 'Title', name: 'title', value: '', onChanged };
    const { form, rerender } = render(Input, props);
    const field = form.querySelector('input')!;
    await userEvent.type(field, 'a');
    expect(onChanged.mock.calls).toEqual([['a']]);
    expect(field.value).toBe('');
    rerender({ ...props, value: 'Approved' });
    expect(field.value).toBe('Approved');
    expect(new FormData(form).get('title')).toBe('Approved');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('validates an uncontrolled email before submit and restores its default on native reset', async () => {
    const onChanged = vi.fn();
    const { form } = render(Input, { label: 'Email', name: 'email', type: 'email', required: true,
      defaultValue: 'a@b.test', onChanged });
    const field = form.querySelector('input')!;
    const submitted: FormDataEntryValue[] = [];
    form.onsubmit = (event) => {
      event.preventDefault();
      submitted.push(...new FormData(form).getAll('email'));
    };
    await userEvent.clear(field);
    expect(field.validity.valueMissing).toBe(true);
    form.requestSubmit();
    await userEvent.type(field, 'invalid');
    expect(field.validity.typeMismatch).toBe(true);
    form.requestSubmit();
    expect(submitted).toEqual([]);
    const edits = onChanged.mock.calls.length;
    form.reset();
    expect(field.value).toBe('a@b.test');
    form.requestSubmit();
    expect(submitted).toEqual(['a@b.test']);
    expect(onChanged).toHaveBeenCalledTimes(edits);
  });

  function expectPrivatePassword(form: HTMLFormElement, field: HTMLInputElement, value: string) {
    expect(field.value).toBe(value);
    expect(field.getAttribute('value')).toBeNull();
    expect(form.outerHTML).not.toContain(value);
    expect(new FormData(form).get('password')).toBe(value);
  }

  it('keeps an uncontrolled password out of markup and restores its private default synchronously', async () => {
    const onChanged = vi.fn();
    const props = { label: 'Password', name: 'password', type: 'password', defaultValue: 'initial-secret', onChanged } as const;
    const { form, rerender } = render<InputProps>(Input, props);
    const field = form.querySelector('input')!;
    expectPrivatePassword(form, field, 'initial-secret');
    await userEvent.fill(field, 'edited-secret');
    expectPrivatePassword(form, field, 'edited-secret');
    rerender({ ...props, defaultValue: 'replacement-secret' });
    expectPrivatePassword(form, field, 'edited-secret');
    expect(form.outerHTML).not.toContain('replacement-secret');
    form.addEventListener('reset', (event) => event.preventDefault(), { once: true });
    form.reset();
    expectPrivatePassword(form, field, 'edited-secret');
    form.reset();
    expectPrivatePassword(form, field, 'replacement-secret');
    expect(onChanged.mock.calls).toEqual([['edited-secret']]);
  });

  for (const initialType of ['password', 'text'] as const) {
    it(`preserves a focused uncontrolled password when toggling from ${initialType} and back`, async () => {
      const onBlur = vi.fn();
      const onChanged = vi.fn();
      const props = { label: 'Password', name: 'password', type: initialType, defaultValue: 'initial-secret', onBlur, onChanged };
      const { form, rerender } = render<InputProps>(Input, props);
      const field = form.querySelector('input')!;
      expectPrivatePassword(form, field, 'initial-secret');
      await userEvent.fill(field, 'edited-secret');
      expect(document.activeElement).toBe(field);

      const alternateType = initialType === 'password' ? 'text' : 'password';
      for (const type of [alternateType, initialType] as const) {
        rerender({ ...props, type });
        expect(form.querySelector('input')).toBe(field);
        expect(field.type).toBe(type);
        expect(document.activeElement).toBe(field);
        expectPrivatePassword(form, field, 'edited-secret');
        expect(form.outerHTML).not.toContain('initial-secret');
      }

      form.reset();
      expectPrivatePassword(form, field, 'initial-secret');
      expect(onChanged.mock.calls).toEqual([['edited-secret']]);
      expect(onBlur).not.toHaveBeenCalled();
    });
  }

  it('keeps a controlled password out of markup on accepted edits, rejected edits and reset', async () => {
    const onChanged = vi.fn();
    function ControlledPassword({ type }: { type: 'password' | 'text' }) {
      const [value, setValue] = useState('initial-secret');
      return createElement(Input, {
        label: 'Password', name: 'password', type, value,
        onChanged: (next) => {
          onChanged(next);
          if (next !== 'rejected-secret') setValue(next);
        },
      });
    }

    const { form, rerender } = render(ControlledPassword, { type: 'password' });
    const field = form.querySelector('input')!;
    expectPrivatePassword(form, field, 'initial-secret');
    const mutations: MutationRecord[] = [];
    const observer = new MutationObserver((records) => mutations.push(...records));
    observer.observe(field, { attributes: true, attributeFilter: ['value'], attributeOldValue: true });
    cleanups.push(() => observer.disconnect());

    await userEvent.fill(field, 'accepted-secret');
    expectPrivatePassword(form, field, 'accepted-secret');
    await userEvent.fill(field, 'rejected-secret');
    expectPrivatePassword(form, field, 'accepted-secret');
    for (const type of ['text', 'password'] as const) {
      rerender({ type });
      expect(form.querySelector('input')).toBe(field);
      expect(field.type).toBe(type);
      expect(document.activeElement).toBe(field);
      expectPrivatePassword(form, field, 'accepted-secret');
    }
    form.reset();
    expectPrivatePassword(form, field, 'accepted-secret');
    expect(onChanged.mock.calls).toEqual([['accepted-secret'], ['rejected-secret']]);
    expect([...mutations, ...observer.takeRecords()]).toEqual([]);
  });

  it('resets reordered password fields through a native reset button without adding form data', async () => {
    function PasswordFields({ names }: { names: string[] }) {
      return [
        ...names.map((name) => createElement(Input, {
          key: name, label: name, name, type: 'password', defaultValue: `${name}-secret`,
        })),
        createElement('button', { key: 'reset', type: 'reset' }, 'Reset'),
      ];
    }

    const { form, rerender } = render(PasswordFields, { names: ['first', 'second'] });
    rerender({ names: ['second', 'first'] });
    const fields = form.querySelectorAll('input');
    for (const field of fields) await userEvent.fill(field, 'edited-secret');
    await userEvent.click(form.querySelector('button')!);
    expect([...new FormData(form)]).toEqual([['second', 'second-secret'], ['first', 'first-secret']]);
    expect([...fields].map((field) => field.getAttribute('value'))).toEqual([null, null]);
    expect(form.outerHTML).not.toContain('-secret');
  });

  it('updates the count description while typing and announces the settled count once on blur', async () => {
    const { form } = render(CountedInput, {});
    const field = page.getByRole('textbox', { name: 'Title' });
    const status = form.querySelector('[role="status"]')!;
    const messages: string[] = [];
    const observer = new MutationObserver(() => messages.push(status.textContent!));
    observer.observe(status, { childList: true, characterData: true, subtree: true });
    cleanups.push(() => observer.disconnect());
    await userEvent.type(field, 'abc');
    await expect.element(field).toHaveAccessibleDescription('3 characters');
    expect(messages).toEqual([]);
    await userEvent.tab();
    await expect.poll(() => messages).toEqual(['3 characters']);
  });
});

for (const [name, Control] of [['checkbox', Checkbox], ['switch', Switch]] as const) describe(`${name} in React forms`, () => {
  it('controlled: the owner holds the value; a toggle the owner does not accept is undone', async () => {
    const onChanged = vi.fn();
    const { form, rerender } = render(Control, { label: 'Option', checked: false, onChanged });
    const input = form.querySelector('input')!;
    await userEvent.click(input);
    expect(onChanged).toHaveBeenCalledWith(true);
    expect(input.checked).toBe(false);
    rerender({ label: 'Option', checked: true, onChanged });
    expect(input.checked).toBe(true);
  });

  it('uncontrolled: defaultChecked is the initial value, the DOM keeps the toggles and the form reset restores it', async () => {
    const { form } = render(Control, { label: 'Option', defaultChecked: true, name: 'option' });
    const input = form.querySelector('input')!;
    await userEvent.click(input);
    expect(input.checked).toBe(false);
    form.reset();
    expect(input.checked).toBe(true);
    expect([...new FormData(form)]).toEqual([['option', 'on']]);
  });

  it('required is native constraint validation: valueMissing until checked', async () => {
    const { form } = render(Control, { label: 'Option', required: true });
    const input = form.querySelector('input')!;
    expect(input.validity.valueMissing).toBe(true);
    await userEvent.click(input);
    expect(input.validity.valid).toBe(true);
  });

  it('calls onBlur when focus leaves the box, which a form library reads as touched', () => {
    const onBlur = vi.fn();
    const { form } = render(Control, { label: 'Option', onBlur });
    form.querySelector('input')!.focus();
    form.querySelector('input')!.blur();
    expect(onBlur).toHaveBeenCalledTimes(1);
  });
});

function EditableRadioGroup({ second }: { second: string }) {
  return createElement(RadioGroup, { label: 'Choice', name: 'choice', required: true },
    createElement(Radio, { label: 'First', value: 'a' }),
    createElement(Radio, { label: 'Second', value: second }),
  );
}

describe('radio group in React forms', () => {
  const options = [
    { value: 'a', label: 'First' },
    { value: 'b', label: 'Second' },
  ];

  it('controlled: the owner holds the value; a selection the owner does not accept is undone', async () => {
    const onChanged = vi.fn();
    const { form, rerender } = render<RadioGroupFixtureProps>(RadioGroupFixture, { label: 'Choice', options, value: 'a', onChanged });
    const [a, b] = [...form.querySelectorAll('input')];
    await userEvent.click(b!);
    expect(onChanged).toHaveBeenCalledWith('b');
    expect([a!.checked, b!.checked]).toEqual([true, false]);
    rerender({ label: 'Choice', options, value: null, onChanged });
    expect([a!.checked, b!.checked]).toEqual([false, false]);
  });

  it('uncontrolled: defaultValue is the initial value, the DOM keeps the selection and the form reset restores it', async () => {
    const { form } = render(RadioGroupFixture, { label: 'Choice', options, defaultValue: 'b', name: 'choice' });
    await userEvent.click(form.querySelector('input[value="a"]')!);
    expect([...new FormData(form)]).toEqual([['choice', 'a']]);
    form.reset();
    expect([...new FormData(form)]).toEqual([['choice', 'b']]);
  });

  it('required is native constraint validation on the radios: valueMissing until one is selected', async () => {
    const { form } = render(RadioGroupFixture, { label: 'Choice', options, required: true });
    const a = form.querySelector('input')!;
    expect(a.validity.valueMissing).toBe(true);
    await userEvent.click(a);
    expect(form.checkValidity()).toBe(true);
  });

  it('keeps the browser selection when a selected radio changes its value in place', async () => {
    const { form, rerender } = render(EditableRadioGroup, { second: 'b' });
    const radio = form.querySelector<HTMLInputElement>('input[value="b"]')!;
    expect(form.checkValidity()).toBe(false);
    await userEvent.click(radio);
    expect(new FormData(form).get('choice')).toBe('b');
    rerender({ second: 'c' });
    expect(form.querySelector('input[value="c"]')).toBe(radio);
    expect(radio.checked).toBe(true);
    expect(form.checkValidity()).toBe(true);
    expect([...new FormData(form)]).toEqual([['choice', 'c']]);
    form.reset();
    expect(radio.checked).toBe(false);
    expect(form.checkValidity()).toBe(false);
    expect([...new FormData(form)]).toEqual([]);
  });

  it('blocks native form submission while the required group is empty', async () => {
    const { form } = render(RadioGroupFixture, { label: 'Choice', options, required: true });
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    form.addEventListener('submit', onSubmit);
    form.requestSubmit();
    expect(onSubmit).not.toHaveBeenCalled();
    await userEvent.click(form.querySelector('input')!);
    form.requestSubmit();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('calls onBlur when focus leaves the group, not when it moves between its radios', async () => {
    const onBlur = vi.fn();
    const { form } = render(RadioGroupFixture, { label: 'Choice', options, value: 'a', onBlur });
    form.querySelector('input')!.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(onBlur).not.toHaveBeenCalled();
    (document.activeElement as HTMLElement).blur();
    expect(onBlur).toHaveBeenCalledTimes(1);
  });
});
