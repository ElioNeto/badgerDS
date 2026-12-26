// Provisional consumer surface, to be aligned with the spike packages in Tasks 6 and 7: the
// implementation package must export `BADGER_IMPORTS`, an array of standalone components and
// directives providing `<bds-input>` (with ControlValueAccessor, element id `field`),
// `<bds-dialog [open] (closed)>` and `<bds-tooltip content>`. Visibility is read from the real DOM
// by the Host, so dialog and tooltip must render `role="dialog"` and `role="tooltip"`.
import { Component, ViewChild, input, signal } from '@angular/core';
import { AbstractControl, FormControl, FormGroup, FormsModule, NgForm, ReactiveFormsModule, Validators } from '@angular/forms';
import type { FormModelState, MountOptions } from '../contract/scenarios';
import { BADGER_IMPORTS } from './impl';

// Only ENABLED controls go in the payload. FormGroup.value falls back to every control when the whole
// group is disabled, which is exactly the `disabled` scenario with a single control.
const enabledPayload = (group: AbstractControl): Record<string, string> => {
  const controls = (group as FormGroup).controls ?? {};
  return Object.fromEntries(
    Object.entries(controls)
      .filter(([, c]) => c.enabled)
      .map(([k, c]) => [k, String(c.value ?? '')]),
  );
};

@Component({
  selector: 'consumer-harness',
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule, ...BADGER_IMPORTS],
  template: `
    @switch (options().fixture) {
      @case ('form') {
        @if (options().mode === 'angular-reactive') {
          <form id="form" [formGroup]="group" (ngSubmit)="submitReactive()">
            <bds-input id="field" formControlName="field" required />
            <button id="submit" type="submit">submit</button>
            <button id="reset" type="reset">reset</button>
          </form>
        } @else {
          <form id="form" #tpl="ngForm" (ngSubmit)="submitTemplate()">
            <bds-input id="field" name="field" [(ngModel)]="model" [disabled]="!!options().disabled" required />
            <button id="submit" type="submit">submit</button>
            <button id="reset" type="reset">reset</button>
          </form>
        }
      }
      @case ('dialog') {
        <button id="dialog-trigger" type="button" (click)="dialogOpen.set(true)">open</button>
        <bds-dialog [open]="dialogOpen()" (closed)="dialogOpen.set(false)">
          <button id="dialog-first" type="button">first</button>
          <button id="dialog-last" type="button">last</button>
        </bds-dialog>
      }
      @case ('tooltip') {
        <button id="tooltip-before" type="button">before</button>
        <bds-tooltip content="hint">
          <button id="tooltip-trigger" type="button">trigger</button>
        </bds-tooltip>
      }
    }
  `,
})
export class HarnessComponent {
  readonly options = input.required<MountOptions>();
  readonly dialogOpen = signal(false);
  readonly group = new FormGroup({ field: new FormControl('', { nonNullable: true, validators: [Validators.required] }) });
  model = '';
  submitted: Record<string, string> | null = null;
  @ViewChild('tpl') tpl?: NgForm;

  ngOnInit(): void {
    if (this.options().disabled) this.group.controls.field.disable();
  }

  submitReactive(): void {
    this.submitted = enabledPayload(this.group);
  }

  submitTemplate(): void {
    this.submitted = this.tpl ? enabledPayload(this.tpl.form) : {};
  }

  formModel(): FormModelState {
    const reactive = this.options().mode === 'angular-reactive';
    const form = reactive ? this.group : this.tpl?.form;
    const value = reactive ? this.group.getRawValue().field : String(this.tpl?.form.getRawValue()['field'] ?? '');
    return { value, touched: !!form?.touched, valid: !!form?.valid, submitted: this.submitted };
  }
}
