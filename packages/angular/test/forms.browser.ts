// What only Angular does with the form controls, beyond the shared form scenarios (run in <name>.browser.ts and in the
// parity suite): the ControlValueAccessor keeps the form control's value, dirty and touched state, reset() restores the
// value and clears touched and dirty, a disabled control is left out of the form value, a value written by the form
// emits no `changed`, and `required` is a `required` error of the control.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { FormControl, FormGroup } from '@angular/forms';
import { userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it } from 'vitest';
import { checkboxAdapter, checkboxFormAdapter, radioGroupAdapter, radioGroupFormAdapter, switchAdapter, switchFormAdapter } from './adapter';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Mounts a control in a form of `mode` through its form adapter; unmounted after the test. */
async function mount<A extends { mount(props: never): Promise<{ unmount(): unknown }> }>(adapter: A, props: Record<string, unknown>) {
  const handle = await adapter.mount(props as never);
  cleanups.push(() => handle.unmount());
  return adapter;
}

for (const [name, formAdapter] of [['checkbox', checkboxFormAdapter], ['switch', switchFormAdapter]] as const) describe(`${name} in Angular forms`, () => {
  it('reactive: the user makes the control dirty and touched, reset() restores the value and clears both', async () => {
    const adapter = await mount(formAdapter('reactive'), { label: 'Option', name: 'option', checked: false });
    const group = adapter.ref!.instance.group!;
    const input = adapter.locate('root') as HTMLInputElement;
    await userEvent.click(input);
    input.blur();
    expect([group.value, adapter.control.dirty, adapter.control.touched]).toEqual([{ field: true }, true, true]);
    group.reset();
    await adapter.act({ kind: 'setProps', props: {} });
    expect([group.value, adapter.control.dirty, adapter.control.touched, input.checked]).toEqual([{ field: false }, false, false, false]);
  });

  it('reactive: a disabled control is left out of the form value and disables the native box', async () => {
    const adapter = await mount(formAdapter('reactive'), { label: 'Option', name: 'option', checked: true });
    // A second, enabled control: a group whose controls are all disabled is itself disabled and reports them all.
    const group = adapter.ref!.instance.group! as unknown as FormGroup<Record<string, FormControl<unknown>>>;
    group.addControl('other', new FormControl('x'));
    adapter.control.disable();
    await adapter.act({ kind: 'setProps', props: {} });
    expect(group.value).toEqual({ other: 'x' });
    expect((adapter.locate('root') as HTMLInputElement).disabled).toBe(true);
    adapter.control.enable();
    await adapter.act({ kind: 'setProps', props: {} });
    expect(group.value).toEqual({ field: true, other: 'x' });
  });

  it('reactive: a value written by the form shows in the box, emits no changed and leaves the control pristine', async () => {
    const adapter = await mount(formAdapter('reactive'), { label: 'Option', name: 'option', checked: false });
    adapter.control.setValue(true);
    await adapter.act({ kind: 'setProps', props: {} });
    expect((adapter.locate('root') as HTMLInputElement).checked).toBe(true);
    expect(adapter.ref!.instance.events).toEqual([]);
    expect(adapter.control.dirty).toBe(false);
  });

  it('required is a required error of the control while unchecked', async () => {
    for (const mode of ['reactive', 'template'] as const) {
      const adapter = await mount(formAdapter(mode), { label: 'Option', name: 'option', checked: false, required: true });
      expect(adapter.control.errors).toEqual({ required: true });
      await userEvent.click(adapter.locate('root')!);
      await adapter.act({ kind: 'setProps', props: {} });
      expect(adapter.control.errors).toBeNull();
      await adapter.act({ kind: 'setProps', props: { required: false } });
      await adapter.act({ kind: 'reset' });
      expect(adapter.control.errors).toBeNull();
    }
  });

  it('template-driven: ngModel follows the user, and resetForm restores the value and clears touched and dirty', async () => {
    const adapter = await mount(formAdapter('template'), { label: 'Option', name: 'option', checked: true });
    const input = adapter.locate('root') as HTMLInputElement;
    await userEvent.click(input);
    input.blur();
    await adapter.act({ kind: 'setProps', props: {} });
    expect([adapter.ref!.instance.model(), adapter.control.dirty, adapter.control.touched]).toEqual([false, true, true]);
    await adapter.act({ kind: 'reset' });
    expect([adapter.ref!.instance.model(), adapter.control.dirty, adapter.control.touched, input.checked]).toEqual([true, false, false, true]);
  });
});

describe('plain HTML form reset without Angular forms directives', () => {
  function nativeForm(container: HTMLElement) {
    const form = document.body.appendChild(document.createElement('form'));
    form.append(container);
    cleanups.push(() => form.remove());
    return form;
  }

  for (const [name, makeAdapter] of [['checkbox', checkboxAdapter], ['switch', switchAdapter]] as const) {
    for (const checked of [true, false]) {
      it(`resets the ${name} to ${checked} and the next toggle still works`, async () => {
        const adapter = await mount(makeAdapter(), { label: 'Option', name: 'choice', checked });
        const form = nativeForm(adapter.container!);
        const input = adapter.locate('root') as HTMLInputElement;
        await adapter.act({ kind: 'click', target: 'root' });
        expect(input.checked).toBe(!checked);
        form.reset();
        expect(input.checked).toBe(checked);
        expect(new FormData(form).has('choice')).toBe(checked);
        await adapter.act({ kind: 'click', target: 'root' });
        expect(input.checked).toBe(!checked);
        expect(adapter.observe().events.map((event) => event.detail)).toEqual([!checked, !checked]);
      });
    }
  }

  it('keeps the browser selection when a selected radio changes its value in place', async () => {
    const second = { value: 'b', label: 'Second' };
    const options = [{ value: 'a', label: 'First' }, second];
    const adapter = await mount(radioGroupAdapter(), { label: 'Choice', name: 'choice', required: true, options });
    const form = nativeForm(adapter.container!);
    const radio = adapter.locate('radio-b') as HTMLInputElement;
    expect(form.checkValidity()).toBe(false);
    await adapter.act({ kind: 'click', target: 'radio-b' });
    expect(new FormData(form).get('choice')).toBe('b');

    second.value = 'c';
    await adapter.act({ kind: 'setProps', props: { options: [...options] } });
    expect(adapter.locate('radio-c')).toBe(radio);
    expect(radio.checked).toBe(true);
    expect(form.checkValidity()).toBe(true);
    expect([...new FormData(form)]).toEqual([['choice', 'c']]);

    form.reset();
    expect(radio.checked).toBe(false);
    expect(form.checkValidity()).toBe(false);
    expect([...new FormData(form)]).toEqual([]);
    expect(adapter.observe().events.map((event) => event.detail)).toEqual(['b']);
  });

  for (const value of ['a', null]) {
    it(`resets the radios to ${value} and respects the next owner update`, async () => {
      const options = [{ label: 'First', value: 'a' }, { label: 'Second', value: 'b' }];
      const adapter = await mount(radioGroupAdapter(), { label: 'Choice', name: 'choice', options, value });
      const form = nativeForm(adapter.container!);
      await adapter.act({ kind: 'click', target: 'radio-b' });
      expect(new FormData(form).get('choice')).toBe('b');
      form.reset();
      expect(new FormData(form).get('choice')).toBe(value);
      await adapter.act({ kind: 'click', target: 'radio-b' });
      expect(adapter.observe().events.map((event) => event.detail)).toEqual(['b', 'b']);
      await adapter.act({ kind: 'setProps', props: { value: value === null ? 'a' : null } });
      expect(new FormData(form).get('choice')).toBe(value === null ? 'a' : null);
    });
  }
});

describe('radio group in Angular forms', () => {
  const props = { label: 'Choice', name: 'choice', options: [{ value: 'a', label: 'First' }, { value: 'b', label: 'Second' }] };

  it('reactive: the value is the checked radio; reset() restores it and clears touched and dirty', async () => {
    const adapter = await mount(radioGroupFormAdapter('reactive'), { ...props, value: 'a' });
    const group = adapter.ref!.instance.group!;
    await userEvent.click(adapter.locate('radio-b')!);
    (document.activeElement as HTMLElement).blur();
    await adapter.act({ kind: 'setProps', props: {} });
    expect([group.value, adapter.control.dirty, adapter.control.touched]).toEqual([{ field: 'b' }, true, true]);
    group.reset();
    await adapter.act({ kind: 'setProps', props: {} });
    expect([group.value, adapter.control.dirty, adapter.control.touched, (adapter.locate('radio-a') as HTMLInputElement).checked]).toEqual([{ field: 'a' }, false, false, true]);
  });

  it('reactive: a value written by the form checks its radio and emits no changed; null clears the group', async () => {
    const adapter = await mount(radioGroupFormAdapter('reactive'), { ...props, value: null });
    adapter.control.setValue('b');
    await adapter.act({ kind: 'setProps', props: {} });
    expect((adapter.locate('radio-b') as HTMLInputElement).checked).toBe(true);
    adapter.control.setValue(null);
    await adapter.act({ kind: 'setProps', props: {} });
    expect(adapter.locate('root')!.querySelector('input:checked')).toBeNull();
    expect(adapter.ref!.instance.events).toEqual([]);
  });

  it('reactive: a disabled control disables the fieldset and is left out of the form value', async () => {
    const adapter = await mount(radioGroupFormAdapter('reactive'), { ...props, value: 'a' });
    const group = adapter.ref!.instance.group! as unknown as FormGroup<Record<string, FormControl<unknown>>>;
    group.addControl('other', new FormControl('x'));
    adapter.control.disable();
    await adapter.act({ kind: 'setProps', props: {} });
    expect(group.value).toEqual({ other: 'x' });
    expect((adapter.locate('root') as HTMLFieldSetElement).disabled).toBe(true);
  });

  it('required is a required error of the control while nothing is selected', async () => {
    for (const mode of ['reactive', 'template'] as const) {
      const adapter = await mount(radioGroupFormAdapter(mode), { ...props, value: null, required: true });
      expect(adapter.control.errors).toEqual({ required: true });
      await userEvent.click(adapter.locate('radio-a')!);
      await adapter.act({ kind: 'setProps', props: {} });
      expect(adapter.control.errors).toBeNull();
    }
  });

  for (const mode of ['reactive', 'template'] as const) {
    it(`${mode}: required follows the projected radio group without changing the model`, async () => {
      const adapter = await mount(radioGroupFormAdapter(mode), { ...props, value: 'c', required: true });
      const option = { value: 'c', label: 'Third' };
      expect(adapter.control.errors).toEqual({ required: true });

      await adapter.act({ kind: 'setProps', props: { options: [...props.options, option] } });
      expect(adapter.control.valid).toBe(true);
      expect(new FormData(adapter.form).get('choice')).toBe('c');

      const radio = adapter.locate('radio-c');
      option.value = 'renamed';
      await adapter.act({ kind: 'setProps', props: { options: [...props.options, option] } });
      expect(adapter.form.querySelector('input[value="renamed"]')).toBe(radio);
      expect(adapter.control.errors).toEqual({ required: true });
      expect(adapter.control.value).toBe('c');
      expect(adapter.form.checkValidity()).toBe(false);
      expect(new FormData(adapter.form).has('choice')).toBe(false);
      option.value = 'c';
      await adapter.act({ kind: 'setProps', props: { options: [...props.options, option] } });
      expect(adapter.control.valid).toBe(true);

      await adapter.act({ kind: 'setProps', props: { options: [...props.options, { ...option, disabled: true }] } });
      expect(adapter.control.valid).toBe(true);
      expect(new FormData(adapter.form).has('choice')).toBe(false);

      await adapter.act({ kind: 'setProps', props: { options: [option] } });
      expect(adapter.control.valid).toBe(true);
      await adapter.act({ kind: 'setProps', props: { options: [] } });
      expect(adapter.control.valid).toBe(true);
      await adapter.act({ kind: 'setProps', props: { options: props.options } });
      expect(adapter.control.errors).toEqual({ required: true });
      await adapter.act({ kind: 'setProps', props: { required: false } });
      expect(adapter.control.valid).toBe(true);
      expect(adapter.control.value).toBe('c');
      expect(adapter.control.pristine).toBe(true);
      expect(adapter.ref!.instance.events).toEqual([]);
    });
  }

  it('template-driven: ngModel follows the user, and resetForm restores the value', async () => {
    const adapter = await mount(radioGroupFormAdapter('template'), { ...props, value: 'a' });
    await userEvent.click(adapter.locate('radio-b')!);
    await adapter.act({ kind: 'setProps', props: {} });
    expect(adapter.ref!.instance.model()).toBe('b');
    await adapter.act({ kind: 'reset' });
    expect([adapter.ref!.instance.model(), adapter.control.dirty, (adapter.locate('radio-a') as HTMLInputElement).checked]).toEqual(['a', false, true]);
  });
});
