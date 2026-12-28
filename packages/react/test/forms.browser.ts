// What only React does with the form controls, beyond the shared form scenarios (run in <name>.browser.ts and in the
// parity suite): a controlled value is the owner's, an uncontrolled one is the DOM's and comes back on reset, `onBlur`
// is what a form library reads as touched, and validation is native constraint validation.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { createElement, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Checkbox, Radio, RadioGroup, Switch } from '../src/index';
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
