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
import { checkboxFormAdapter, switchFormAdapter } from './adapter';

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
