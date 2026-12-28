// Adapter between the neutral contract scenarios and the Angular implementation (Adapter of @teamcode/badgerds-contract).
// It is generic: a component is registered with its contract and a CSS selector per part, at the end of this file.
// The components come from the built package (partial compilation, linked at run time by @angular/compiler).
import '@angular/compiler';
import { Component, EventEmitter, createComponent, reflectComponentType, type ApplicationRef, type ComponentRef, type Type } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import type { Adapter, ComponentContract, EmittedEvent, Handle, JsonValue, Observation, Step } from '@teamcode/badgerds-contract';
import { contract as buttonContract } from '@teamcode/badgerds-contract/components/button';
import { contract as checkboxContract } from '@teamcode/badgerds-contract/components/checkbox';
import { contract as comboboxContract } from '@teamcode/badgerds-contract/components/combobox';
import { contract as iconContract } from '@teamcode/badgerds-contract/components/icon';
import { contract as inputContract } from '@teamcode/badgerds-contract/components/input';
import { contract as radioGroupContract } from '@teamcode/badgerds-contract/components/radio-group';
import { contract as selectContract } from '@teamcode/badgerds-contract/components/select';
import { contract as stateBadgeContract } from '@teamcode/badgerds-contract/components/state-badge';
import { contract as switchContract } from '@teamcode/badgerds-contract/components/switch';
import { eventDetail, focusedPart, performDomStep, readAria, type PartLocator } from '@teamcode/badgerds-contract/dom';
import { BdsButton, BdsCheckbox, BdsCombobox, BdsIcon, BdsInput, BdsRadio, BdsRadioGroup, BdsSelect, BdsStateBadge, BdsSwitch, ICON_GLYPHS, type ComboboxFilter } from '@teamcode/badgerds-angular';
import { AngularFormAdapter, type AngularFormMode } from './forms';

export interface AngularAdapterOptions {
  /** CSS selector of each part of the contract, searched inside the mount container. */
  parts: Record<string, string>;
  /** Reads the component value; the observation has `null` without it. */
  value?: (locate: PartLocator) => JsonValue;
}

type Subscribable = { subscribe(next: (detail: unknown) => void): unknown };

export class AngularAdapter<P extends object> implements Adapter<P> {
  /** The element that holds the component host; `null` when nothing is mounted. */
  container: HTMLElement | null = null;
  private app: ApplicationRef | null = null;
  private ref: ComponentRef<unknown> | null = null;
  private events: EmittedEvent[] = [];

  constructor(
    private readonly component: Type<unknown>,
    private readonly contract: ComponentContract,
    private readonly options: AngularAdapterOptions,
  ) {}

  readonly locate: PartLocator = (part) => {
    const selector = this.options.parts[part];
    if (!selector) throw new Error(`no selector for part "${part}"`);
    return this.container?.querySelector(selector) ?? null;
  };

  async mount(props: P): Promise<Handle> {
    if (this.container) throw new Error('already mounted');
    const selector = reflectComponentType(this.component)?.selector;
    if (!selector) throw new Error('not a standalone component with a selector');
    this.container = document.body.appendChild(document.createElement('div'));
    const host = this.container.appendChild(document.createElement(selector));
    this.app = await createApplication();
    this.ref = createComponent(this.component, { environmentInjector: this.app.injector, hostElement: host });
    this.events = [];
    for (const { name } of this.contract.events) {
      // An output of the component, or else a DOM event that bubbles to the host (e.g. `click` of a button).
      const output = (this.ref.instance as Record<string, Subscribable | undefined>)[name];
      const record = (detail: unknown) => this.events.push({ name, detail: eventDetail(detail) });
      if (typeof output?.subscribe === 'function') output.subscribe(record);
      else host.addEventListener(name, record);
    }
    for (const [name, value] of Object.entries(props)) this.ref.setInput(name, value);
    this.app.attachView(this.ref.hostView);
    await this.settle();
    return {
      unmount: () => {
        this.app?.destroy();
        this.container?.remove();
        this.app = this.ref = this.container = null;
      },
    };
  }

  async act(step: Step): Promise<void> {
    if (step.kind === 'submit' || step.kind === 'reset') throw new Error(`step "${step.kind}" needs a form adapter`);
    if (step.kind !== 'setProps') await performDomStep(step, this.locate);
    else for (const [name, value] of Object.entries(step.props)) this.ref?.setInput(name, value);
    await this.settle();
  }

  observe(): Observation {
    return {
      value: this.options.value?.(this.locate) ?? null,
      focus: focusedPart(this.contract, this.locate),
      aria: readAria(this.contract, this.locate, this.container),
      events: [...this.events],
    };
  }

  private async settle(): Promise<void> {
    this.app?.tick();
    await this.app?.whenStable();
  }
}

// Registered components.
const comboboxOptions = {
  parts: {
    root: 'input[role="combobox"]', label: '.bds-combobox__label', listbox: '[role="listbox"]',
    'option-a': '[role="option"][data-value="a"]', 'option-b': '[role="option"][data-value="b"]',
    'option-c': '[role="option"][data-value="c"]', status: '.bds-combobox__status',
  },
  // The visible input holds the search query. The named native input holds the committed value.
  value: (locate: PartLocator) => locate('root')!.closest('.bds-combobox')!.querySelector<HTMLInputElement>('input[type="hidden"]')!.value,
};

const valuePrefix: ComboboxFilter = (query, option) => option.value.startsWith(query);
function comboboxInputs({ filterMode, ...inputs }: Record<string, unknown>) {
  return filterMode === 'value-prefix' ? { ...inputs, filter: valuePrefix } : inputs;
}

class ComboboxAdapter extends AngularAdapter<Record<string, unknown>> {
  override mount(props: Record<string, unknown>) { return super.mount(comboboxInputs(props)); }
}
class ComboboxFormAdapter extends AngularFormAdapter<Record<string, unknown>> {
  override mount(props: Record<string, unknown>) { return super.mount(comboboxInputs(props)); }
}

export const comboboxAdapter = () => new ComboboxAdapter(BdsCombobox, comboboxContract, comboboxOptions);
export const comboboxFormAdapter = (mode: AngularFormMode) => new ComboboxFormAdapter(comboboxContract, {
  ...comboboxOptions,
  form: {
    selector: 'bds-combobox', imports: [BdsCombobox], model: 'value',
    inputs: ['label', 'options', 'name', 'placeholder', 'required', 'noResultsText', 'filter'],
  },
}, mode);

export const selectParts = { root: 'select.bds-select__control', label: '.bds-select__label' };
export const selectValue = (locate: PartLocator): JsonValue => (locate('root') as HTMLSelectElement | null)?.value ?? null;
export const selectAdapter = () => new AngularAdapter(BdsSelect, selectContract, { parts: selectParts, value: selectValue });
export const selectFormAdapter = (mode: AngularFormMode) => new AngularFormAdapter(selectContract, {
  parts: selectParts, value: selectValue,
  form: { selector: 'bds-select', imports: [BdsSelect], model: 'value', inputs: ['label', 'options', 'name', 'placeholder', 'required'] },
}, mode);

export const inputParts = { root: 'input.bds-input__control', label: '.bds-input__label' };
export const inputValue = (locate: PartLocator): JsonValue => (locate('root') as HTMLInputElement | null)?.value ?? null;
export const inputAdapter = () => new AngularAdapter(BdsInput, inputContract, { parts: inputParts, value: inputValue });
export const inputFormAdapter = (mode: AngularFormMode) => new AngularFormAdapter(inputContract, {
  parts: inputParts,
  value: inputValue,
  form: {
    selector: 'bds-input', imports: [BdsInput], model: 'value',
    inputs: ['label', 'name', 'type', 'invalid', 'describedBy', 'required', 'readOnly'],
  },
}, mode);

export const iconAdapter = () => new AngularAdapter(BdsIcon, iconContract, { parts: { root: 'svg' } });
export const stateBadgeAdapter = () => new AngularAdapter(BdsStateBadge, stateBadgeContract, { parts: stateBadgeParts, value: stateBadgeValue });

/** Parts of the state badge, the same selectors in both packages. */
export const stateBadgeParts = { root: '.bds-state-badge', icon: '.bds-state-badge svg', label: '.bds-state-badge__label' };

/** The name of the glyph whose paths the svg draws, or `null` when it draws none of them. */
const drawnGlyph = (svg: Element | null): string | null => {
  const drawn = JSON.stringify([...(svg?.querySelectorAll('path') ?? [])].map((path) => path.getAttribute('d')));
  return Object.entries(ICON_GLYPHS).find(([, paths]) => JSON.stringify(paths) === drawn)?.[0] ?? null;
};

/** The value of the state badge: its state (data-state), the glyph it draws and the text of its label. */
export const stateBadgeValue = (locate: PartLocator): JsonValue => ({
  state: locate('root')?.getAttribute('data-state') ?? null,
  glyph: drawnGlyph(locate('icon')),
  label: locate('label')?.textContent ?? null,
});

/** Parts of the button, the same selectors in both packages. */
export const buttonParts = { root: 'button.bds-button' };

/** The value of the button: the text of its label. */
export const buttonValue = (locate: PartLocator): JsonValue => locate('root')?.querySelector('.bds-button__label')?.textContent ?? null;

export const buttonAdapter = () => new AngularAdapter(BdsButton, buttonContract, { parts: buttonParts, value: buttonValue });

/** Parts of the checkbox, the same selectors in both packages. */
export const checkboxParts = { root: 'input.bds-checkbox__input', label: '.bds-checkbox__label' };

/** The value of the checkbox: the native checked and indeterminate state of its input. */
export const checkboxValue = (locate: PartLocator): JsonValue => {
  const input = locate('root') as HTMLInputElement | null;
  return input && { checked: input.checked, indeterminate: input.indeterminate };
};

export const checkboxAdapter = () => new AngularAdapter(BdsCheckbox, checkboxContract, { parts: checkboxParts, value: checkboxValue });
export const checkboxFormAdapter = (mode: AngularFormMode) =>
  new AngularFormAdapter(
    checkboxContract,
    { parts: checkboxParts, value: checkboxValue, form: { selector: 'bds-checkbox', imports: [BdsCheckbox], inputs: ['label', 'name', 'required', 'indeterminate'], model: 'checked' } },
    mode,
  );

/** Parts of the switch, the same selectors in both packages. */
export const switchParts = { root: 'input.bds-switch__input', label: '.bds-switch__label' };

/** The value of the switch: the native checked state of its input. */
export const switchValue = (locate: PartLocator): JsonValue => (locate('root') as HTMLInputElement | null)?.checked ?? null;

export const switchAdapter = () => new AngularAdapter(BdsSwitch, switchContract, { parts: switchParts, value: switchValue });
export const switchFormAdapter = (mode: AngularFormMode) =>
  new AngularFormAdapter(
    switchContract,
    { parts: switchParts, value: switchValue, form: { selector: 'bds-switch', imports: [BdsSwitch], inputs: ['label', 'name', 'required'], model: 'checked' } },
    mode,
  );

/** Parts of the radio group (three radios, values a, b and c), the same selectors in both packages. */
export const radioGroupParts = {
  root: 'fieldset.bds-radio-group',
  label: '.bds-radio-group__label',
  'radio-a': 'input.bds-radio__input[value="a"]',
  'radio-b': 'input.bds-radio__input[value="b"]',
  'radio-c': 'input.bds-radio__input[value="c"]',
};

/** The value of the radio group: the value of its checked radio, or null. */
export const radioGroupValue = (locate: PartLocator): JsonValue => (locate('root')?.querySelector('input:checked') as HTMLInputElement | null)?.value ?? null;

/** The `<bds-radio>` children of a group, one per option of `list` (the contract's `options` prop). */
const radios = (list: string) => `@for (o of ${list}; track o.value) {<bds-radio [value]="o.value" [label]="o.label" [disabled]="!!o.disabled" />}`;

/** The group with its `<bds-radio>` children, as an application writes it: the contract's `options` prop are the children. */
class RadioGroupFixture {
  label = '';
  value: string | null = null;
  name: string | undefined = undefined;
  disabled = false;
  required = false;
  options: { value: string; label: string; disabled?: boolean }[] = [];
  readonly changed = new EventEmitter<string>();
}
Component({
  selector: 'bds-test-radio-group',
  imports: [BdsRadioGroup, BdsRadio],
  inputs: ['label', 'value', 'name', 'disabled', 'required', 'options'],
  outputs: ['changed'],
  template: `<bds-radio-group [label]="label" [value]="value" [name]="name" [disabled]="disabled" [required]="required" (changed)="changed.emit($event)">${radios('options')}</bds-radio-group>`,
})(RadioGroupFixture);

export const radioGroupAdapter = () => new AngularAdapter(RadioGroupFixture, radioGroupContract, { parts: radioGroupParts, value: radioGroupValue });
export const radioGroupFormAdapter = (mode: AngularFormMode) =>
  new AngularFormAdapter(
    radioGroupContract,
    {
      parts: radioGroupParts,
      value: radioGroupValue,
      form: { selector: 'bds-radio-group', imports: [BdsRadioGroup, BdsRadio], inputs: ['label', 'name', 'required'], model: 'value', content: radios('p().options') },
    },
    mode,
  );

/** The form bindings a form control is tested in, in this package. */
export const formModes = ['reactive', 'template'] as const satisfies readonly AngularFormMode[];
