import {
  APP_ID, ChangeDetectionStrategy, Component, Directive, DOCUMENT, ElementRef, ViewEncapsulation,
  afterRenderEffect, booleanAttribute, computed, forwardRef, inject, input, linkedSignal, output,
  signal, viewChild, type OnChanges, type SimpleChanges,
} from '@angular/core';
import {
  NG_VALIDATORS, NG_VALUE_ACCESSOR, RequiredValidator,
  type AbstractControl, type ControlValueAccessor, type ValidationErrors, type Validator,
} from '@angular/forms';
import type { SelectOption } from '../select/index';

export type ComboboxFilter = (query: string, option: SelectOption) => boolean;

const byLabel: ComboboxFilter = (query, option) => option.label.toLowerCase().includes(query.toLowerCase());
type Popup = { query: string | null; active: string | null };
let nextId = 0;

function navigationIndex(key: string, current: number, count: number): number | undefined {
  switch (key) {
    case 'Home': return 0;
    case 'End': return count - 1;
    case 'ArrowDown': return Math.min(current + 1, count - 1);
    case 'ArrowUp': return current < 0 ? count - 1 : Math.max(current - 1, 0);
    default: return undefined;
  }
}

// Runs after the native fields are reset, and only if the form's reset was accepted.
@Directive({ selector: 'bds-combobox-reset' })
class ComboboxReset {
  constructor() {
    const view = inject(ElementRef<HTMLElement>).nativeElement.ownerDocument.defaultView;
    const tag = 'bds-combobox-reset';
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

/** Editable choice with a listbox popup. Only a committed option participates in form submission. */
@Component({
  selector: 'bds-combobox',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { style: 'display: contents' },
  imports: [ComboboxReset],
  styleUrl: './combobox.css',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => BdsCombobox), multi: true },
    { provide: NG_VALIDATORS, useExisting: forwardRef(() => BdsCombobox), multi: true },
    { provide: RequiredValidator, useExisting: forwardRef(() => BdsCombobox) },
  ],
  template: `<div class="bds-combobox">
    <label class="bds-combobox__label" [htmlFor]="id">{{ label() }}</label>
    <span class="bds-focus-room">
      <input #field [id]="id" type="text" role="combobox" autocomplete="off"
        class="bds-combobox__control bds-control bds-focus" aria-autocomplete="list"
        [attr.placeholder]="placeholder() ?? null" [attr.aria-expanded]="open()"
        [attr.aria-controls]="open() ? listId : null" [attr.aria-activedescendant]="activeId()"
        [attr.aria-required]="required() || null"
        (keydown)="keyDown($event)" (click)="openPopup()" (input)="edit(field.value)" (blur)="blur()" />
    </span>
    <input #submission type="hidden" class="bds-combobox__submission" [attr.name]="name() ?? null" />
    @if (open()) {
      <ul role="listbox" [attr.aria-label]="label()" [id]="listId" class="bds-combobox__listbox">
        @for (option of matches(); track option.value; let index = $index) {
          <li role="option" [id]="optionId(index)" [attr.data-value]="option.value"
            class="bds-combobox__option" [attr.data-active]="index === activeIndex() || null"
            [attr.aria-selected]="index === activeIndex()" [attr.aria-disabled]="option.disabled || null"
            (mousedown)="$event.preventDefault()" (click)="commit(option)">{{ option.label }}</li>
        }
      </ul>
    }
    <div class="bds-combobox__status" aria-live="polite">{{ open() && !matches().length ? noResultsText() : '' }}</div>
  </div>
  <bds-combobox-reset hidden (bds-combobox-reset)="restoreOnReset()" />`,
})
export class BdsCombobox implements ControlValueAccessor, Validator, OnChanges {
  readonly label = input.required<string>();
  readonly options = input.required<readonly SelectOption[]>();
  readonly noResultsText = input.required<string>();
  readonly filter = input<ComboboxFilter>();
  readonly placeholder = input<string>();
  readonly value = input<string>();
  readonly name = input<string>();
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly required = input(false, { transform: booleanAttribute });
  readonly changed = output<string>();

  protected readonly id = `${inject(APP_ID)}-bds-combobox-${++nextId}`;
  protected readonly listId = `${this.id}-list`;
  private readonly document = inject(DOCUMENT);
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private readonly submission = viewChild<ElementRef<HTMLInputElement>>('submission');
  private readonly standaloneValue = linkedSignal(() => this.value() ?? '');
  private readonly formValue = signal<string | undefined>(undefined);
  private readonly formDisabled = signal(false);
  private readonly popup = signal<Popup | null>(null);
  private readonly isDisabled = computed(() => this.disabled() || this.formDisabled());
  private readonly committed = computed(() => this.formValue() ?? this.standaloneValue());
  private readonly selection = computed(() => this.optionFor(this.committed()));
  protected readonly open = computed(() => !this.isDisabled() && this.popup() !== null);
  private readonly query = computed(() => this.open() ? this.popup()?.query ?? null : null);
  private readonly text = computed(() => this.query() ?? this.selection()?.label ?? '');
  protected readonly matches = computed(() => {
    const query = this.query();
    const filter = this.filter() ?? byLabel;
    return query === null ? this.options() : this.options().filter((option) => filter(query, option));
  });
  protected readonly activeIndex = computed(() => this.open()
    ? this.matches().findIndex((option) => !option.disabled && option.value === this.popup()?.active)
    : -1);
  protected readonly activeId = computed(() => this.activeIndex() < 0 ? null : this.optionId(this.activeIndex()));

  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};
  private onValidatorChange: () => void = () => {};

  constructor() {
    afterRenderEffect({ write: () => this.syncFields() });
    afterRenderEffect({ write: () => {
      const id = this.activeId();
      if (id) this.document.getElementById(id)?.scrollIntoView({ block: 'nearest' });
    } });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['value'] || changes['disabled']) this.popup.set(null);
    if (changes['options'] || changes['required'] || changes['disabled']) this.onValidatorChange();
  }

  protected optionId(index: number): string { return `${this.id}-option-${index}`; }

  protected openPopup(): void {
    if (!this.isDisabled() && !this.open()) this.popup.set({ query: null, active: null });
  }

  protected edit(query: string): void {
    if (this.isDisabled()) return;
    this.popup.set({ query, active: null });
    this.syncFields();
  }

  protected blur(): void {
    this.closePopup();
    this.onTouched();
  }

  protected commit(option: SelectOption): void {
    if (this.isDisabled() || option.disabled) return;
    const changed = this.committed() !== option.value;
    if (this.formValue() === undefined) this.standaloneValue.set(option.value);
    else this.formValue.set(option.value);
    this.closePopup();
    if (changed) {
      this.onChange(option.value);
      this.changed.emit(option.value);
    }
  }

  protected keyDown(event: KeyboardEvent): void {
    if (this.isDisabled() || event.isComposing) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      // Return to text editing without intercepting the browser's caret movement.
      const popup = this.popup();
      if (popup && popup.active !== null) this.popup.set({ ...popup, active: null });
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (this.open() && event.key === 'Escape') {
      event.preventDefault();
      this.closePopup();
      return;
    }
    if (this.open() && event.key === 'Enter') {
      event.preventDefault();
      const active = this.matches()[this.activeIndex()];
      if (active) this.commit(active);
      return;
    }
    if (!this.open() && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const enabled = this.matches().filter((option) => !option.disabled);
    const current = enabled.findIndex((option) => option.value === this.popup()?.active);
    const next = navigationIndex(event.key, current, enabled.length);
    if (next === undefined) return;
    event.preventDefault();
    this.popup.set({ query: this.query(), active: enabled[next]?.value ?? null });
  }

  protected restoreOnReset(): void {
    if (this.formValue() === undefined) this.standaloneValue.set(this.value() ?? '');
    this.closePopup();
  }

  writeValue(value: unknown): void {
    this.formValue.set(typeof value === 'string' ? value : '');
    this.closePopup();
  }

  registerOnChange(fn: (value: string) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
    this.closePopup();
  }
  registerOnValidatorChange(fn: () => void): void { this.onValidatorChange = fn; }

  validate(control: AbstractControl): ValidationErrors | null {
    // Forms skip disabled controls and revalidate on enable before notifying the value accessor.
    return this.required() && !this.disabled() && !this.optionFor(control.value)?.value ? { required: true } : null;
  }

  private optionFor(value: unknown): SelectOption | undefined {
    return this.options().find((option) => !option.disabled && option.value === value);
  }

  private closePopup(): void {
    this.popup.set(null);
    this.syncFields();
  }

  private syncFields(): void {
    const field = this.field()?.nativeElement;
    const submission = this.submission()?.nativeElement;
    if (!field || !submission) return;
    const submitted = this.selection()?.value ?? '';
    const text = this.text();
    const disabled = this.isDisabled();
    const missing = this.required() && !submitted;
    field.disabled = disabled;
    submission.disabled = disabled;
    if (field.value !== text) field.value = text;
    submission.value = submitted;
    field.required = missing;

    // With an unmatched query, native required sees text. Use its localized missing-value message
    // to keep the form invalid while leaving the query out of the submission.
    let message = '';
    if (missing && text) {
      const empty = this.document.createElement('input');
      empty.required = true;
      message = empty.validationMessage;
    }
    field.setCustomValidity(message);
  }
}
