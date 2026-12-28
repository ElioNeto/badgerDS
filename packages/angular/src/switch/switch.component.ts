import { ChangeDetectionStrategy, Component, ViewEncapsulation, booleanAttribute, computed, effect, forwardRef, input, output, signal } from '@angular/core';
import { NG_VALIDATORS, NG_VALUE_ACCESSOR, type AbstractControl, type ControlValueAccessor, type ValidationErrors, type Validator } from '@angular/forms';

/**
 * A native checkbox with role="switch" and its label. Click (track or label) and Space toggle it (APG Switch pattern).
 * Standalone it follows the `checked` input and keeps the user's toggles (`(changed)` reports them); in a form it is a
 * ControlValueAccessor (`formControlName`, `formControl`, `ngModel`) whose value is the on/off boolean, and a Validator:
 * with `required` a switch that is off is a `required` error. The host has `display: contents`, so the switch lays out
 * exactly as the React `<Switch>` does.
 */
@Component({
  selector: 'bds-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // switch.css is shared word for word with the React package, so it is global (class selectors), not emulated.
  encapsulation: ViewEncapsulation.None,
  styleUrl: './switch.css',
  host: { style: 'display: contents' },
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => BdsSwitch), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => BdsSwitch), multi: true },
  ],
  template: `<label class="bds-switch"><span class="bds-focus-room bds-switch__box"><input
    #track
    type="checkbox"
    role="switch"
    class="bds-switch__input bds-control bds-focus"
    [attr.name]="name() ?? null"
    [defaultChecked]="state()"
    [checked]="state()"
    [disabled]="isDisabled()"
    [required]="required()"
    (change)="toggle(track.checked)"
    (blur)="onTouched()"
  /><span class="bds-switch__thumb"></span></span><span class="bds-switch__label">{{ label() }}</span></label>`,
})
export class BdsSwitch implements ControlValueAccessor, Validator {
  /** Visible label and accessible name. The switch has no built-in text. */
  readonly label = input.required<string>();
  /** On. Seeds the state; the user's toggles change it and are reported by `changed`. In a form, use the form control. */
  readonly checked = input(false, { transform: booleanAttribute });
  /** Native disabled: not focusable, not submitted, not validated. In a form, disable the form control instead. */
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Must be on: native required, and a `required` error for the form control while off. */
  readonly required = input(false, { transform: booleanAttribute });
  /** Native name: with it an on switch is submitted as name=on. */
  readonly name = input<string>();
  /** The user toggled the switch; the new value. Not emitted when the input or the form sets the value. */
  readonly changed = output<boolean>();

  /** Undefined until a forms directive attaches the value accessor. */
  private readonly formValue = signal<boolean | undefined>(undefined);
  protected readonly state = computed(() => this.formValue() ?? this.checked());
  private readonly formDisabled = signal(false);
  protected readonly isDisabled = computed(() => this.disabled() || this.formDisabled());

  private onChange: (checked: boolean) => void = () => {};
  protected onTouched: () => void = () => {};
  private onValidatorChange: () => void = () => {};

  constructor() {
    // A change of `required` changes the validation result: ask the form control to validate again.
    effect(() => {
      this.required();
      this.onValidatorChange();
    });
  }

  protected toggle(checked: boolean): void {
    // Without a form directive the browser owns checkedness and resets it to the input's default.
    if (this.formValue() !== undefined) this.formValue.set(checked);
    this.onChange(checked);
    this.changed.emit(checked);
  }

  writeValue(value: unknown): void {
    this.formValue.set(value === true);
  }

  registerOnChange(fn: (checked: boolean) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
  }

  validate(control: AbstractControl): ValidationErrors | null {
    return this.required() && control.value !== true ? { required: true } : null;
  }

  registerOnValidatorChange(fn: () => void): void {
    this.onValidatorChange = fn;
  }
}
