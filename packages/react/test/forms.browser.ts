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
import { Checkbox, Switch } from '../src/index';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Renders `element` inside a native form and returns the form. */
function render<P extends object>(component: ComponentType<P>, props: P) {
  const form = document.body.appendChild(document.createElement('form'));
  const root = createRoot(form);
  flushSync(() => root.render(createElement(component, props)));
  cleanups.push(() => (flushSync(() => root.unmount()), form.remove()));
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

  it('calls onBlur when focus leaves the box, which a form library reads as touched', async () => {
    const onBlur = vi.fn();
    const { form } = render(Control, { label: 'Option', onBlur });
    form.querySelector('input')!.focus();
    form.querySelector('input')!.blur();
    expect(onBlur).toHaveBeenCalledTimes(1);
  });
});
