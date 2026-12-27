import '@angular/compiler';
import { Component, createComponent, getDebugNode } from '@angular/core';
import { FormControl, FormGroup, FormsModule, NgForm, ReactiveFormsModule } from '@angular/forms';
import { createApplication } from '@angular/platform-browser';
import { userEvent } from 'vitest/browser';
import { afterEach, expect, it } from 'vitest';
import { BdsInput } from 'spike-b-angular/input';

class FormsFixture {
  readonly group = new FormGroup({ field: new FormControl('', { nonNullable: true }) });
  model = '';
}

Component({
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, BdsInput],
  template: `
    <form id="reactive" [formGroup]="group">
      <bds-input formControlName="field" required />
    </form>
    <form id="template">
      <bds-input name="field" [(ngModel)]="model" required />
    </form>
  `,
})(FormsFixture);

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
});

async function mount(mode: 'reactive' | 'template') {
  const app = await createApplication();
  const host = document.body.appendChild(document.createElement('div'));
  const ref = createComponent(FormsFixture, { environmentInjector: app.injector, hostElement: host });
  dispose = () => {
    ref.destroy();
    app.destroy();
    host.remove();
  };
  app.attachView(ref.hostView);
  await app.whenStable();

  const form = host.querySelector<HTMLFormElement>(`#${mode}`)!;
  const element = form.querySelector<HTMLInputElement & { touched: boolean }>('input')!;
  if (mode === 'reactive') {
    const { group } = ref.instance;
    return { form, element, control: group.controls.field, reset: () => group.reset(undefined, { emitEvent: false }) };
  }
  const ngForm = getDebugNode(form)!.injector.get(NgForm);
  return { form, element, control: ngForm.controls.field!, reset: () => ngForm.resetForm() };
}

for (const mode of ['reactive', 'template'] as const) {
  it(`${mode} programmatic reset clears native value and touch along with the control`, async () => {
    const { form, element, control, reset } = await mount(mode);
    let nativeResets = 0;
    form.addEventListener('reset', () => nativeResets++);
    expect(element.validity.valueMissing).toBe(true);
    expect(control.errors).toEqual({ required: true });

    element.focus();
    await userEvent.keyboard('abc');
    element.blur();
    expect([element.value, element.touched, element.validity.valid]).toEqual(['abc', true, true]);
    expect([control.value, control.touched, control.valid]).toEqual(['abc', true, true]);

    reset();

    expect(nativeResets).toBe(0);
    expect([element.value, element.touched, element.validity.valueMissing]).toEqual(['', false, true]);
    expect([control.value, control.touched, control.errors]).toEqual([mode === 'reactive' ? '' : null, false, { required: true }]);
  });
}
