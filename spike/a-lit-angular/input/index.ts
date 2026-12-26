import { booleanAttribute, Directive, ElementRef, forwardRef, inject, Injector, Input } from '@angular/core';
import { NG_VALIDATORS, NG_VALUE_ACCESSOR, NgControl, Validators } from '@angular/forms';
import type { AbstractControl, ControlValueAccessor, ValidationErrors, Validator } from '@angular/forms';
import 'spike-a-lit/input';
import type { BdsInput } from 'spike-a-lit/input';

@Directive({
  selector: 'bds-input',
  standalone: true,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => BdsInputAccessor), multi: true }],
  host: { '(input)': 'handleInput()', '(blur)': 'handleBlur()' },
})
export class BdsInputAccessor implements ControlValueAccessor {
  private readonly element = inject<ElementRef<BdsInput>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(value: string | null | undefined): void {
    const text = value ?? '';
    this.element.value = text;

    // Angular marks the control untouched before writing a reset value, even with emitEvent: false.
    // Resolve NgControl here, after its value accessors have been injected.
    const control = this.injector.get(NgControl, null, { self: true })?.control;
    if (!control?.touched) {
      this.element.touched = false;
      // If a native reset initiated the Angular reset, the browser calls formResetCallback next.
      this.element.defaultValue = text;
    }
  }

  registerOnChange(callback: (value: string) => void): void {
    this.onChange = callback;
  }

  registerOnTouched(callback: () => void): void {
    this.onTouched = callback;
  }

  setDisabledState(disabled: boolean): void {
    this.element.disabled = disabled;
  }

  handleInput(): void {
    this.onChange(this.element.value);
  }

  handleBlur(): void {
    this.onTouched();
  }
}

@Directive({
  selector: 'bds-input[required]',
  standalone: true,
  providers: [{ provide: NG_VALIDATORS, useExisting: forwardRef(() => BdsRequiredValidator), multi: true }],
})
export class BdsRequiredValidator implements Validator {
  private readonly element = inject<ElementRef<BdsInput>>(ElementRef).nativeElement;
  private onValidatorChange: () => void = () => {};

  @Input({ transform: booleanAttribute })
  set required(required: boolean) {
    this.element.required = required;
    this.onValidatorChange();
  }

  validate(control: AbstractControl): ValidationErrors | null {
    return this.element.required ? Validators.required(control) : null;
  }

  registerOnValidatorChange(callback: () => void): void {
    this.onValidatorChange = callback;
  }
}
