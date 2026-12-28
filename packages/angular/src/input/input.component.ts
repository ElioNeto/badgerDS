import {
  ChangeDetectionStrategy, Component, Directive, DOCUMENT, ElementRef, ViewEncapsulation, booleanAttribute,
  afterRenderEffect, computed, effect, forwardRef, inject, input, linkedSignal, output, signal, untracked, viewChild,
} from '@angular/core';
import {
  NG_VALIDATORS, NG_VALUE_ACCESSOR, RequiredValidator,
  type AbstractControl, type ControlValueAccessor, type ValidationErrors, type Validator,
} from '@angular/forms';

export type InputType = 'text' | 'email' | 'password' | 'search' | 'tel' | 'url';

// React and Angular can share a document: either package may register this element first.
// The browser invokes its callback only for an accepted reset, after clearing the preceding input.
@Directive({ selector: 'bds-input-reset' })
class InputResetMarker {
  constructor() {
    const view = inject(ElementRef<HTMLElement>).nativeElement.ownerDocument.defaultView;
    const tag = 'bds-input-reset';
    if (view && !view.customElements.get(tag)) {
      view.customElements.define(tag, class extends view.HTMLElement {
        static readonly formAssociated = true;

        formResetCallback(): void {
          this.dispatchEvent(new view.Event(tag));
        }
      });
    }
  }
}

/** Single-line text entry. The caller supplies the visible label and any descriptions. */
@Component({
  selector: 'bds-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' },
  imports: [InputResetMarker],
  styleUrl: './input.css',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => BdsInput), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => BdsInput), multi: true },
    // The native read-only field is exempt from required, even with [required] on the host.
    { provide: RequiredValidator, useExisting: forwardRef(() => BdsInput) },
  ],
  template: `<label class="bds-input">
    <span class="bds-input__label">{{ label() }}</span>
    <span class="bds-focus-room"><input #field class="bds-input__control bds-control bds-focus"
      [type]="type() || 'text'" [attr.name]="name() ?? null"
      [required]="required()" [disabled]="isDisabled()" [readOnly]="readOnly()"
      [attr.aria-invalid]="invalid() ? 'true' : null" [attr.aria-describedby]="describedBy() || null"
      (input)="edit(field.value)" (blur)="onTouched()" /></span>
  </label>
  <bds-input-reset hidden (bds-input-reset)="restoreOnReset(field)" />`,
})
export class BdsInput implements ControlValueAccessor, Validator {
  readonly label = input.required<string>();
  readonly type = input<InputType>('text');
  readonly name = input<string>();
  readonly value = input<string>();
  readonly invalid = input(false, { transform: booleanAttribute });
  readonly describedBy = input<string>();
  readonly required = input(false, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly readOnly = input(false, { transform: booleanAttribute });
  readonly changed = output<string>();

  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private readonly formValue = signal<string | undefined>(undefined);
  private readonly formDisabled = signal(false);
  // After a standalone edit the native input owns the live value until an owner write or reset.
  // Keep the reset default in the value input, never in the HTML value attribute.
  private readonly standaloneOwnerValue = linkedSignal(() => this.value());
  protected readonly isDisabled = computed(() => this.disabled() || this.formDisabled());

  // Validate the form model synchronously, including writes made before the view renders.
  private readonly validationField = inject(DOCUMENT).createElement('input');
  private onChange: (value: string) => void = () => {};
  protected onTouched: () => void = () => {};
  private onValidatorChange: () => void = () => {};

  constructor() {
    afterRenderEffect({ write: () => {
      // A type change can sanitize the live DOM value even when the owner's string is unchanged.
      this.type();
      const value = this.formValue() ?? this.standaloneOwnerValue();
      const field = this.field()?.nativeElement;
      if (field && value !== undefined && field.value !== value) field.value = value;
    } });
    effect(() => {
      this.required();
      this.readOnly();
      this.type();
      this.isDisabled();
      untracked(() => this.onValidatorChange());
    });
  }

  protected edit(value: string): void {
    if (this.formValue() !== undefined) this.formValue.set(value);
    else this.standaloneOwnerValue.set(undefined);
    this.onChange(value);
    this.changed.emit(value);
  }

  protected restoreOnReset(field: HTMLInputElement): void {
    const model = this.formValue();
    if (model === undefined) this.standaloneOwnerValue.set(this.value());
    field.value = model ?? this.value() ?? '';
  }

  writeValue(value: string | null | undefined): void {
    const text = typeof value === 'string' ? value : '';
    this.formValue.set(text);
    const field = this.field()?.nativeElement;
    if (field && field.value !== text) field.value = text;
  }

  registerOnChange(fn: (value: string) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(disabled: boolean): void { this.formDisabled.set(disabled); }
  registerOnValidatorChange(fn: () => void): void { this.onValidatorChange = fn; }

  validate(control: AbstractControl): ValidationErrors | null {
    if (this.readOnly() || this.isDisabled()) return null;
    const field = this.validationField;
    field.type = this.type() || 'text';
    field.required = this.required();
    field.value = control.value ?? '';
    if (field.validity.valueMissing) return { required: true };
    if (field.validity.typeMismatch) return { [field.type]: true };
    return null;
  }
}
