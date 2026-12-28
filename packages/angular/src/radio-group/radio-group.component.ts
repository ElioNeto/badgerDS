import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  afterRenderEffect,
  booleanAttribute,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
  type OnInit,
  type Signal,
} from '@angular/core';
import { NG_VALIDATORS, NG_VALUE_ACCESSOR, RequiredValidator, type AbstractControl, type ControlValueAccessor, type ValidationErrors, type Validator } from '@angular/forms';

let groups = 0;
function nextGroupName(): string {
  groups += 1;
  return `bds-radio-group-${groups}`;
}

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
    // Forms also matches [required] on the host. Its scalar validator rejects a checked radio whose value is ''.
    { provide: RequiredValidator, useExisting: forwardRef(() => BdsRadioGroup) },
  ],
  template: `<fieldset class="bds-radio-group" role="radiogroup" [attr.aria-required]="required() ? 'true' : null" [disabled]="isDisabled()" (focusout)="leave($event)"><legend class="bds-radio-group__label">{{ label() }}</legend><ng-content /></fieldset>`,
})
export class BdsRadioGroup implements ControlValueAccessor, Validator {
  /** Visible legend and accessible name of the group. The group has no built-in text. */
  readonly label = input.required<string>();
  /** Value of the checked radio (null: none). Seeds the state; the user's selection changes it. In a form, use the form control. */
  readonly value = input<string | null>(null);
  /** Native name of every radio, submitted as name=value. Generated when absent or empty. */
  readonly name = input<string>();
  /** Disables the whole group (native disabled fieldset). In a form, disable the form control instead. */
  readonly disabled = input(false, { transform: booleanAttribute });
  /** A radio must be selected: native required on the radios, and a `required` error for the form control. */
  readonly required = input(false, { transform: booleanAttribute });
  /** The user selected a radio; its value. Not emitted when the input or the form sets the value. */
  readonly changed = output<string>();

  private readonly formValue = signal<string | null | undefined>(undefined);
  /** Value supplied by the owner. In a plain HTML form it is the reset default. */
  readonly selected = computed(() => {
    const model = this.formValue();
    return model === undefined ? this.value() : model;
  });
  private readonly fallbackName = nextGroupName();
  /** The native name the radios share. */
  readonly groupName = computed(() => this.name() || this.fallbackName);
  private readonly formDisabled = signal(false);
  protected readonly isDisabled = computed(() => this.disabled() || this.formDisabled());
  private readonly radios = signal<readonly BdsRadio[]>([]);
  private readonly requiredValues = computed(() => {
    const radios = this.radios();
    // Without an enabled radio there is no candidate for native constraint validation.
    if (!this.required() || !radios.some((radio) => !radio.disabled())) return null;
    // A checked disabled radio satisfies its group, even though FormData omits it.
    return new Set(radios.map((radio) => radio.value()));
  });

  private onChange: (value: string | null) => void = () => {};
  private onTouched: () => void = () => {};
  private onValidatorChange: () => void = () => {};

  constructor() {
    // Angular forms revalidate model writes themselves. Notify them when the validation rules change.
    effect(() => {
      this.requiredValues();
      untracked(() => this.onValidatorChange());
    });
  }

  /** @internal Each radio registers with its nearest group, including radios rendered by a projected component. */
  registerRadio(radio: BdsRadio, lifetime: DestroyRef): void {
    this.radios.update((radios) => [...radios, radio]);
    lifetime.onDestroy(() => this.radios.update((radios) => radios.filter((item) => item !== radio)));
  }

  /** @internal Standalone option edits change the submitted value, while the browser retains checkedness.
   * A forms directive instead owns the value, so an option edit must recheck its match with that model.
   */
  checkedForRender(option: Signal<string>): boolean {
    const model = this.formValue();
    return model === undefined ? this.value() === untracked(option) : model === option();
  }

  /** A radio of the group was selected by the user. */
  select(value: string): void {
    if (this.formValue() !== undefined) this.formValue.set(value);
    this.onChange(value);
    this.changed.emit(value);
  }

  /** Focus left the group (not moving between its radios): touched. */
  protected leave(event: FocusEvent): void {
    if (!(event.currentTarget as Element).contains(event.relatedTarget as Node | null)) this.onTouched();
  }

  writeValue(value: unknown): void {
    this.formValue.set(typeof value === 'string' ? value : null);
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
    const values = this.requiredValues();
    return values && !values.has(control.value) ? { required: true } : null;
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
    [disabled]="disabled()"
    [required]="group.required()"
    (change)="radio.checked && group.select(value())"
  /><svg class="bds-radio__dot" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="4" /></svg></span><span class="bds-radio__label">{{ label() }}</span></label>`,
})
export class BdsRadio implements OnInit {
  protected readonly group = inject(BdsRadioGroup);
  private readonly lifetime = inject(DestroyRef);
  /** The value the group takes when this radio is checked. */
  readonly value = input.required<string>();
  /** Visible label and accessible name. The radio has no built-in text. */
  readonly label = input.required<string>();
  /** Disables this radio only; the arrows skip it. */
  readonly disabled = input(false, { transform: booleanAttribute });

  protected readonly checked = computed(() => this.group.selected() === this.value());
  private readonly radio = viewChild.required<ElementRef<HTMLInputElement>>('radio');

  constructor() {
    // Reapply explicit owner changes to every radio, including when an unmatched value clears
    // a selection made by the browser since the last render.
    afterRenderEffect({
      write: () => {
        this.radio().nativeElement.checked = this.group.checkedForRender(this.value);
      },
    });
  }

  ngOnInit(): void {
    this.group.registerRadio(this, this.lifetime);
  }
}
