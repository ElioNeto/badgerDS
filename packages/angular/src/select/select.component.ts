import {
  ChangeDetectionStrategy, Component, ElementRef, ViewEncapsulation, booleanAttribute, computed,
  forwardRef, input, output, signal, viewChild, type AfterViewChecked, type OnChanges, type SimpleChanges,
} from '@angular/core';
import {
  NG_VALIDATORS, NG_VALUE_ACCESSOR, RequiredValidator,
  type AbstractControl, type ControlValueAccessor, type ValidationErrors, type Validator,
} from '@angular/forms';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/** A native single-select. Its visible label, option labels and optional placeholder come from the caller. */
@Component({
  selector: 'bds-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' },
  styleUrl: './select.css',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => BdsSelect), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => BdsSelect), multi: true },
    { provide: RequiredValidator, useExisting: forwardRef(() => BdsSelect) },
  ],
  template: `<label class="bds-select">
    <span class="bds-select__label">{{ label() }}</span>
    <span class="bds-focus-room"><select #field class="bds-select__control bds-control bds-focus"
      [attr.name]="name() ?? null" [disabled]="isDisabled()" [required]="required()"
      (change)="choose(field.value)" (blur)="onTouched()">
      @if (placeholder() !== undefined) { <option value="">{{ placeholder() }}</option> }
      @else if (implicitEmptyOption()) { <option value="" hidden disabled></option> }
      @for (option of options(); track $index) {
        <option [value]="option.value" [disabled]="option.disabled === true">{{ option.label }}</option>
      }
    </select></span>
  </label>`,
})
export class BdsSelect implements ControlValueAccessor, Validator, OnChanges, AfterViewChecked {
  readonly label = input.required<string>();
  readonly options = input.required<readonly SelectOption[]>();
  readonly placeholder = input<string>();
  /** A missing or unmatched value shows the empty choice. Without an authored placeholder
   * (including an empty-valued first option), this submits no entry and fails native required. */
  readonly value = input<string>();
  readonly name = input<string>();
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly required = input(false, { transform: booleanAttribute });
  readonly changed = output<string>();

  private readonly field = viewChild<ElementRef<HTMLSelectElement>>('field');
  private readonly formDisabled = signal(false);
  protected readonly isDisabled = computed(() => this.disabled() || this.formDisabled());
  private inForm = false;
  protected readonly implicitEmptyOption = computed(() => this.placeholder() === undefined && this.options()[0]?.value !== '');
  private formValue: string | null = null;
  private pendingValue: string | null | undefined;
  private selectionPending = false;
  private onChange: (value: string) => void = () => {};
  protected onTouched: () => void = () => {};
  private onValidatorChange: () => void = () => {};

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['options'] || changes['placeholder'] || changes['value']) {
      // Capture the live standalone choice before Angular reuses option nodes for a new list.
      const field = this.field()?.nativeElement;
      const selected = field?.selectedOptions[0];
      let standalone = this.value();
      if (selected && !selected.defaultSelected && !changes['value']) {
        standalone = selected.hidden ? undefined : selected.value;
      }
      this.pendingValue = this.inForm ? this.formValue : standalone;
      this.selectionPending = true;
    }
    if (changes['options'] || changes['placeholder'] || changes['required'] || changes['disabled']) {
      this.onValidatorChange();
    }
  }

  ngAfterViewChecked(): void {
    if (this.selectionPending) {
      this.syncSelection(this.pendingValue);
      this.selectionPending = false;
    }
  }

  private indexFor(value: unknown): number {
    const hasPlaceholder = this.placeholder() !== undefined;
    if (hasPlaceholder && value === '') return 0;
    const options = this.options();
    const match = options.findIndex((option) => option.value === value);
    if (match >= 0) return match + Number(hasPlaceholder || this.implicitEmptyOption());
    return 0;
  }

  private syncSelection(value: string | null | undefined): void {
    const field = this.field()?.nativeElement;
    if (!field) return;
    const resetIndex = this.indexFor(this.inForm ? this.formValue : this.value());
    for (const option of field.options) option.defaultSelected = option.index === resetIndex;
    field.selectedIndex = this.indexFor(value);
  }

  protected choose(value: string): void {
    if (this.inForm) this.formValue = value;
    this.onChange(value);
    this.changed.emit(value);
  }

  writeValue(value: unknown): void {
    this.inForm = true;
    this.formValue = typeof value === 'string' ? value : null;
    this.pendingValue = this.formValue;
    // Forms can write synchronously during reset, before the browser uses the options' defaults.
    this.syncSelection(this.formValue);
  }

  registerOnChange(fn: (value: string) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(disabled: boolean): void { this.formDisabled.set(disabled); }
  registerOnValidatorChange(fn: () => void): void { this.onValidatorChange = fn; }

  validate(control: AbstractControl): ValidationErrors | null {
    // Angular skips disabled controls and validates on enable before notifying the value accessor.
    // Only the component's explicit disabled input can independently exempt this field.
    if (!this.required() || this.disabled()) return null;
    const index = this.indexFor(control.value);
    // For a single-select only the first option can be the empty-valued placeholder label option.
    return index === 0 ? { required: true } : null;
  }
}
