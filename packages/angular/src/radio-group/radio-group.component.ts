import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { NG_VALIDATORS, NG_VALUE_ACCESSOR, type AbstractControl, type ControlValueAccessor, type ValidationErrors, type Validator } from '@angular/forms';

let groups = 0;

/**
 * A native fieldset with role="radiogroup", named by its legend, that holds `<bds-radio>` children. The radios share one
 * native name, so the browser gives the APG Radio Group keyboard: Tab enters on the checked radio, the arrows move focus
 * and selection, Space selects. Standalone it follows the `value` input and keeps the user's selection (`(changed)`
 * reports it); in a form it is a ControlValueAccessor (`formControlName`, `formControl`, `ngModel`) whose value is the
 * checked radio's value or null, and a Validator: with `required` no selection is a `required` error. The host has
 * `display: contents`, so the group lays out exactly as the React `<RadioGroup>` does.
 */
@Component({
  selector: 'bds-radio-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // radio-group.css is shared word for word with the React package, so it is global (class selectors), not emulated.
  encapsulation: ViewEncapsulation.None,
  styleUrl: './radio-group.css',
  host: { style: 'display: contents' },
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => BdsRadioGroup), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => BdsRadioGroup), multi: true },
  ],
  template: `<fieldset class="bds-radio-group" role="radiogroup" [disabled]="isDisabled()" (focusout)="leave($event)"><legend class="bds-radio-group__label">{{ label() }}</legend><ng-content /></fieldset>`,
})
export class BdsRadioGroup implements ControlValueAccessor, Validator {
  /** Visible legend and accessible name of the group. The group has no built-in text. */
  readonly label = input.required<string>();
  /** Value of the checked radio (null: none). Seeds the state; the user's selection changes it. In a form, use the form control. */
  readonly value = input<string | null>(null);
  /** Native name of every radio, submitted as name=value. Generated when absent, so the radios always form one group. */
  readonly name = input<string>();
  /** Disables the whole group (native disabled fieldset). In a form, disable the form control instead. */
  readonly disabled = input(false, { transform: booleanAttribute });
  /** A radio must be selected: native required on the radios, and a `required` error for the form control. */
  readonly required = input(false, { transform: booleanAttribute });
  /** The user selected a radio; its value. Not emitted when the input or the form sets the value. */
  readonly changed = output<string>();

  /** The checked value, read by the radios: follows the input, the form (writeValue) and the user. */
  readonly selected = linkedSignal<string | null>(() => this.value());
  private readonly fallbackName = `bds-radio-group-${(groups += 1)}`;
  /** The native name the radios share. */
  readonly groupName = computed(() => this.name() ?? this.fallbackName);
  private readonly formDisabled = signal(false);
  protected readonly isDisabled = computed(() => this.disabled() || this.formDisabled());

  private onChange: (value: string | null) => void = () => {};
  private onTouched: () => void = () => {};
  private onValidatorChange: () => void = () => {};

  constructor() {
    // A change of `required` changes the validation result: ask the form control to validate again.
    effect(() => {
      this.required();
      this.onValidatorChange();
    });
  }

  /** A radio of the group was selected by the user. */
  select(value: string): void {
    this.selected.set(value);
    this.onChange(value);
    this.changed.emit(value);
  }

  /** Focus left the group (not moving between its radios): touched. */
  protected leave(event: FocusEvent): void {
    if (!(event.currentTarget as Element).contains(event.relatedTarget as Node | null)) this.onTouched();
  }

  writeValue(value: unknown): void {
    this.selected.set(typeof value === 'string' ? value : null);
  }

  registerOnChange(fn: (value: string | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
  }

  validate(control: AbstractControl): ValidationErrors | null {
    return this.required() && (control.value === null || control.value === undefined) ? { required: true } : null;
  }

  registerOnValidatorChange(fn: () => void): void {
    this.onValidatorChange = fn;
  }
}

/** One native radio of a `<bds-radio-group>`, with its label. The host has `display: contents`. */
@Component({
  selector: 'bds-radio',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' },
  template: `<label class="bds-radio"><span class="bds-focus-room bds-radio__box"><input
    #radio
    type="radio"
    class="bds-radio__input bds-control bds-focus"
    [attr.name]="group.groupName()"
    [value]="value()"
    [defaultChecked]="checked()"
    [checked]="checked()"
    [disabled]="disabled()"
    [required]="group.required()"
    (change)="radio.checked && group.select(value())"
  /><svg class="bds-radio__dot" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="4" /></svg></span><span class="bds-radio__label">{{ label() }}</span></label>`,
})
export class BdsRadio {
  protected readonly group = inject(BdsRadioGroup);
  /** The value the group takes when this radio is checked. */
  readonly value = input.required<string>();
  /** Visible label and accessible name. The radio has no built-in text. */
  readonly label = input.required<string>();
  /** Disables this radio only; the arrows skip it. */
  readonly disabled = input(false, { transform: booleanAttribute });

  protected readonly checked = computed(() => this.group.selected() === this.value());
}
