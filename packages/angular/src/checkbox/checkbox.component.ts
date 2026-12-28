import { ChangeDetectionStrategy, Component, ViewEncapsulation, booleanAttribute, computed, effect, forwardRef, input, linkedSignal, output, signal } from '@angular/core';
import { NG_VALIDATORS, NG_VALUE_ACCESSOR, type AbstractControl, type ControlValueAccessor, type ValidationErrors, type Validator } from '@angular/forms';
import { BdsIcon } from '../icon/icon.component';

/**
 * A native checkbox with its label. Click (box or label) and Space toggle it (APG Checkbox pattern). Standalone it
 * follows the `checked` input and keeps the user's toggles (`(changed)` reports them, `[(checked)]`-style binding is
 * `[checked]` plus `(changed)`); in a form it is a ControlValueAccessor (`formControlName`, `formControl`, `ngModel`)
 * whose value is the checked boolean, and a Validator: with `required` an unchecked box is a `required` error. The host
 * has `display: contents`, so the checkbox lays out exactly as the React `<Checkbox>` does.
 */
@Component({
  selector: 'bds-checkbox',
  imports: [BdsIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // checkbox.css is shared word for word with the React package, so it is global (class selectors), not emulated.
  encapsulation: ViewEncapsulation.None,
  styleUrl: './checkbox.css',
  host: { style: 'display: contents' },
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => BdsCheckbox), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => BdsCheckbox), multi: true },
  ],
  template: `<label class="bds-checkbox"><span class="bds-focus-room bds-checkbox__box"><input
    #box
    type="checkbox"
    class="bds-checkbox__input bds-control bds-focus"
    [attr.name]="name() ?? null"
    [defaultChecked]="state()"
    [checked]="state()"
    [indeterminate]="mixed()"
    [disabled]="isDisabled()"
    [required]="required()"
    (change)="toggle(box.checked)"
    (blur)="onTouched()"
  /><span class="bds-checkbox__glyph" data-glyph="check"><bds-icon name="check" size="sm" /></span><span class="bds-checkbox__glyph" data-glyph="indeterminate"><bds-icon name="indeterminate" size="sm" /></span></span><span class="bds-checkbox__label">{{ label() }}</span></label>`,
})
export class BdsCheckbox implements ControlValueAccessor, Validator {
  /** Visible label and accessible name. The checkbox has no built-in text. */
  readonly label = input.required<string>();
  /** Checked. Seeds the state; the user's toggles change it and are reported by `changed`. In a form, use the form control. */
  readonly checked = input(false, { transform: booleanAttribute });
  /** Native mixed state; cleared when the user toggles the box. */
  readonly indeterminate = input(false, { transform: booleanAttribute });
  /** Native disabled: not focusable, not submitted, not validated. In a form, disable the form control instead. */
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Must be checked: native required, and a `required` error for the form control while unchecked. */
  readonly required = input(false, { transform: booleanAttribute });
  /** Native name: with it the checked box is submitted as name=on. */
  readonly name = input<string>();
  /** The user toggled the box; the new checked value. Not emitted when the input or the form sets the value. */
  readonly changed = output<boolean>();

  /** Undefined until a forms directive attaches the value accessor. */
  private readonly formValue = signal<boolean | undefined>(undefined);
  protected readonly state = computed(() => this.formValue() ?? this.checked());
  protected readonly mixed = linkedSignal(() => this.indeterminate());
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
    this.mixed.set(false);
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
