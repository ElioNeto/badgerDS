import '@angular/compiler';
import { Component, createComponent, Directive, getDebugNode } from '@angular/core';
import { FormControl, FormGroup, FormsModule, NgForm, ReactiveFormsModule } from '@angular/forms';
import { createApplication } from '@angular/platform-browser';
import { userEvent } from 'vitest/browser';
import { afterEach, expect, it } from 'vitest';
import { BADGER_IMPORTS, BdsRequiredValidator } from 'spike-a-lit-angular';
import type { BdsInput } from 'spike-a-lit/input';

// Attach the wrapper validator without matching Angular's built-in [required] directive.
class BridgeRequired {}

Directive({
  selector: '[bridgeRequired]',
  standalone: true,
  hostDirectives: [{ directive: BdsRequiredValidator, inputs: ['required: bridgeRequired'] }],
})(BridgeRequired);

class FormsFixture {
  group = new FormGroup({ field: new FormControl('', { nonNullable: true }) });
  model = '';
}

Component({
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, BridgeRequired, ...BADGER_IMPORTS],
  template: `
    <form id="reactive" [formGroup]="group">
      <bds-input formControlName="field" bridgeRequired />
    </form>
    <form id="template">
      <bds-input name="field" [(ngModel)]="model" bridgeRequired />
    </form>
  `,
})(FormsFixture);

let dispose: (() => void) | undefined;
afterEach(() => dispose?.());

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
  const element = form.querySelector<BdsInput>('bds-input')!;
  await element.updateComplete;
  if (mode === 'reactive') {
    const { group } = ref.instance;
    return { element, control: group.controls.field, reset: () => group.reset(undefined, { emitEvent: false }) };
  }
  const ngForm = getDebugNode(form)!.injector.get(NgForm);
  return { element, control: ngForm.controls.field!, reset: () => ngForm.resetForm() };
}

for (const mode of ['reactive', 'template'] as const) {
  it(`${mode} programmatic reset clears the element and control independently`, async () => {
    const { element, control, reset } = await mount(mode);
    element.focus();
    await userEvent.keyboard('abc');
    element.blur();
    expect([element.value, element.touched]).toEqual(['abc', true]);
    expect([control.value, control.touched]).toEqual(['abc', true]);

    reset();

    expect([element.value, element.touched]).toEqual(['', false]);
    expect([control.value, control.touched]).toEqual([mode === 'reactive' ? '' : null, false]);
  });

  it(`${mode} required errors come from the element's validity`, async () => {
    const { element, control } = await mount(mode);
    expect([element.value, element.validity.valueMissing]).toEqual(['', true]);
    expect(control.errors).toEqual({ required: true });

    element.focus();
    await userEvent.keyboard('abc');
    expect([element.value, element.validity.valid]).toEqual(['abc', true]);
    expect([control.value, control.valid]).toEqual(['abc', true]);

    // Mutation-detection probe, not intended behaviour: element and model are made to disagree on purpose,
    // so that a validator which stopped reading the element's validity would be caught.
    // An element-side write does not emit input. Validate the host state while the model is still filled.
    element.value = '';
    control.updateValueAndValidity();
    expect([element.value, element.validity.valueMissing]).toEqual(['', true]);
    expect(control.value).toBe('abc');
    expect(control.errors).toEqual({ required: true });
  });
}
