import { booleanAttribute, Component, ElementRef, forwardRef, inject, Injector, input, signal, ViewChild } from '@angular/core';
import { NG_VALUE_ACCESSOR, NgControl, type ControlValueAccessor } from '@angular/forms';

@Component({
  selector: 'bds-input',
  standalone: true,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => BdsInput), multi: true }],
  // Labels and DOM queries should target the native input.
  host: { '[attr.id]': 'null' },
  template: `
    <input #field [attr.id]="id()" [attr.name]="name()" [required]="required()" [disabled]="disabled() || formDisabled()"
      (input)="handleInput(field.value)" (blur)="handleBlur()" />
  `,
  styles: `
    input {
      font: inherit;
      color: var(--bds-color-text, CanvasText);
      background: var(--bds-color-surface, Canvas);
      border: 1px solid var(--bds-color-border, GrayText);
      border-radius: var(--bds-radius, 4px);
      padding: var(--bds-space, 0.25rem 0.5rem);
    }
    input:focus-visible {
      outline: 2px solid var(--bds-color-focus, Highlight);
      outline-offset: 1px;
    }
    input:disabled { opacity: 0.6; }
  `,
})
export class BdsInput implements ControlValueAccessor {
  readonly id = input<string>();
  readonly name = input<string>();
  readonly required = input(false, { transform: booleanAttribute });
  protected readonly disabled = input(false, { transform: booleanAttribute });
  private readonly injector = inject(Injector);
  private field?: HTMLInputElement;
  private value = '';
  protected readonly formDisabled = signal(false);
  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};

  @ViewChild('field', { static: true })
  set nativeInput(ref: ElementRef<HTMLInputElement>) {
    const field = ref.nativeElement;
    this.field = field;
    field.disabled = this.formDisabled() || this.disabled();
    this.writeFieldValue();
    // Expose the control's live state on the native element for DOM consumers.
    Object.defineProperty(field, 'touched', {
      configurable: true,
      get: () => this.injector.get(NgControl, null, { self: true })?.control?.touched ?? false,
    });
  }

  writeValue(value: string | null | undefined): void {
    this.value = value ?? '';
    this.writeFieldValue();
  }

  registerOnChange(callback: (value: string) => void): void {
    this.onChange = callback;
  }

  registerOnTouched(callback: () => void): void {
    this.onTouched = callback;
  }

  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
    if (this.field) this.field.disabled = disabled || this.disabled();
  }

  protected handleInput(value: string): void {
    this.onChange(value);
  }

  protected handleBlur(): void {
    this.onTouched();
  }

  private writeFieldValue(): void {
    if (!this.field) return;
    // Angular's reset handler writes first. The browser then resets to this same value.
    this.field.defaultValue = this.value;
    this.field.value = this.value;
  }
}
