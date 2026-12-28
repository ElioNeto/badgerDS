// Adapter between the neutral contract scenarios and the React implementation (Adapter of @teamcode/badgerds-contract).
// It is generic: a component is registered with its contract and a CSS selector per part, at the end of this file.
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
import { createElement, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import {
  Button,
  Checkbox,
  Combobox,
  ICON_GLYPHS,
  Icon,
  Input,
  Radio,
  RadioGroup,
  Select,
  StateBadge,
  Switch,
  type ButtonProps,
  type CheckboxProps,
  type ComboboxProps,
  type IconProps,
  type InputProps,
  type RadioGroupProps,
  type RadioProps,
  type SelectProps,
  type StateBadgeProps,
  type SwitchProps,
} from '../src/index';
import { ReactFormAdapter, type ReactFormMode } from './forms';

type Props = Record<string, unknown>;

export interface ReactAdapterOptions {
  /** CSS selector of each part of the contract, searched inside the mount container. */
  parts: Record<string, string>;
  /** Reads the component value; the observation has `null` without it. */
  value?: (locate: PartLocator) => JsonValue;
  /**
   * The owner of a controlled value: when the scenario gives `prop` (e.g. `checked`), the adapter sets it from the detail
   * of `event` (e.g. `changed`) and renders again, as a parent holding the state does. Without `prop` in the scenario
   * the component stays uncontrolled.
   */
  model?: { prop: string; event: string };
}

/** `changed` -> `onChanged`: the React callback prop of a contract event. */
const callbackOf = (event: string) => `on${event.replace(/(^|-)([a-z])/g, (_, __, c: string) => c.toUpperCase())}`;

export class ReactAdapter<P extends object> implements Adapter<P> {
  /** The element the component renders into; `null` when nothing is mounted. */
  container: HTMLElement | null = null;
  private root: Root | null = null;
  private props: Props = {};
  private events: EmittedEvent[] = [];

  constructor(
    private readonly component: ComponentType<P>,
    private readonly contract: ComponentContract,
    private readonly options: ReactAdapterOptions,
  ) {}

  readonly locate: PartLocator = (part) => {
    const selector = this.options.parts[part];
    if (!selector) throw new Error(`no selector for part "${part}"`);
    return this.container?.querySelector(selector) ?? null;
  };

  async mount(props: P): Promise<Handle> {
    if (this.container) throw new Error('already mounted');
    this.container = document.body.appendChild(document.createElement('div'));
    this.root = createRoot(this.container);
    this.events = [];
    this.props = { ...(props as Props) };
    const model = this.options.model && this.options.model.prop in this.props ? this.options.model : null;
    for (const { name } of this.contract.events) {
      this.props[callbackOf(name)] = (detail: unknown) => {
        this.events.push({ name, detail: eventDetail(detail) });
        if (model?.event === name) {
          this.props[model.prop] = detail;
          this.render();
        }
      };
    }
    this.render();
    await this.settle();
    return {
      unmount: () => {
        flushSync(() => this.root?.unmount());
        this.container?.remove();
        this.root = this.container = null;
      },
    };
  }

  async act(step: Step): Promise<void> {
    if (step.kind === 'submit' || step.kind === 'reset') throw new Error(`step "${step.kind}" needs a form adapter`);
    if (step.kind !== 'setProps') await performDomStep(step, this.locate);
    else {
      Object.assign(this.props, step.props);
      this.render();
    }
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

  /**
   * The counterpart of the Angular adapter's tick + whenStable: lets effects, state updates scheduled by event handlers
   * and a frame run, then flushes what React still has pending, before the next step or the observation.
   */
  private async settle(): Promise<void> {
    await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    flushSync(() => undefined);
  }

  private render(): void {
    flushSync(() => this.root?.render(createElement(this.component, this.props as P)));
  }
}

// Registered components.
type ComboboxFixtureProps = ComboboxProps & { filterMode?: 'value-prefix' };
function ComboboxFixture({ filterMode, filter, ...props }: ComboboxFixtureProps) {
  return createElement(Combobox, { ...props, filter: filterMode === 'value-prefix'
    ? (query, option) => option.value.startsWith(query) : filter });
}
const comboboxOptions = {
  parts: {
    root: '[role="combobox"]', label: '.bds-combobox__label', listbox: '[role="listbox"]',
    'option-a': '[data-value="a"]', 'option-b': '[data-value="b"]', 'option-c': '[data-value="c"]',
    status: '.bds-combobox__status',
  },
  value: (locate: PartLocator) => locate('root')!.closest('.bds-combobox')!.querySelector<HTMLInputElement>('input[hidden]')!.value,
  model: { prop: 'value', defaultProp: 'defaultValue', event: 'changed' },
};
export const comboboxAdapter = () => new ReactAdapter(ComboboxFixture, comboboxContract, comboboxOptions);
export const comboboxFormAdapter = (mode: ReactFormMode) => new ReactFormAdapter(ComboboxFixture, comboboxContract, comboboxOptions, mode);

const selectOptions = {
  parts: { root: 'select.bds-select__control', label: '.bds-select__label' },
  value: (locate: PartLocator) => (locate('root') as HTMLSelectElement).value,
  model: { prop: 'value', defaultProp: 'defaultValue', event: 'changed' },
};
export const selectAdapter = () => new ReactAdapter<SelectProps>(Select, selectContract, selectOptions);
export const selectFormAdapter = (mode: ReactFormMode) => new ReactFormAdapter<SelectProps>(Select, selectContract, selectOptions, mode);

const inputOptions = {
  parts: { root: 'input.bds-input__control', label: '.bds-input__label' },
  value: (locate: PartLocator) => (locate('root') as HTMLInputElement).value,
  model: { prop: 'value', defaultProp: 'defaultValue', event: 'changed' },
};
export const inputAdapter = () => new ReactAdapter<InputProps>(Input, inputContract, inputOptions);
export const inputFormAdapter = (mode: ReactFormMode) => new ReactFormAdapter<InputProps>(Input, inputContract, inputOptions, mode);

export const iconAdapter = () => new ReactAdapter<IconProps>(Icon, iconContract, { parts: { root: 'svg' } });
export const stateBadgeAdapter = () =>
  new ReactAdapter<StateBadgeProps>(StateBadge, stateBadgeContract, { parts: stateBadgeParts, value: stateBadgeValue });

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

export const buttonAdapter = () => new ReactAdapter<ButtonProps>(Button, buttonContract, { parts: buttonParts, value: buttonValue });

/** Parts of the checkbox, the same selectors in both packages. */
export const checkboxParts = { root: 'input.bds-checkbox__input', label: '.bds-checkbox__label' };

/** The value of the checkbox: the native checked and indeterminate state of its input. */
export const checkboxValue = (locate: PartLocator): JsonValue => {
  const input = locate('root') as HTMLInputElement | null;
  return input && { checked: input.checked, indeterminate: input.indeterminate };
};

export const checkboxAdapter = () =>
  new ReactAdapter<CheckboxProps>(Checkbox, checkboxContract, { parts: checkboxParts, value: checkboxValue, model: { prop: 'checked', event: 'changed' } });
export const checkboxFormAdapter = (mode: ReactFormMode) =>
  new ReactFormAdapter<CheckboxProps>(Checkbox, checkboxContract, { parts: checkboxParts, value: checkboxValue, model: { prop: 'checked', defaultProp: 'defaultChecked', event: 'changed' } }, mode);

/** Parts of the switch, the same selectors in both packages. */
export const switchParts = { root: 'input.bds-switch__input', label: '.bds-switch__label' };

/** The value of the switch: the native checked state of its input. */
export const switchValue = (locate: PartLocator): JsonValue => (locate('root') as HTMLInputElement | null)?.checked ?? null;

export const switchAdapter = () =>
  new ReactAdapter<SwitchProps>(Switch, switchContract, { parts: switchParts, value: switchValue, model: { prop: 'checked', event: 'changed' } });
export const switchFormAdapter = (mode: ReactFormMode) =>
  new ReactFormAdapter<SwitchProps>(Switch, switchContract, { parts: switchParts, value: switchValue, model: { prop: 'checked', defaultProp: 'defaultChecked', event: 'changed' } }, mode);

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

/** The group with its `Radio` children, as an application writes it: the contract's `options` prop are the children. */
export type RadioGroupFixtureProps = RadioGroupProps & { options: RadioProps[] };
export function RadioGroupFixture({ options, ...props }: RadioGroupFixtureProps) {
  return createElement(RadioGroup, props, ...options.map((option) => createElement(Radio, { key: option.value, ...option })));
}

export const radioGroupAdapter = () =>
  new ReactAdapter<RadioGroupFixtureProps>(RadioGroupFixture, radioGroupContract, { parts: radioGroupParts, value: radioGroupValue, model: { prop: 'value', event: 'changed' } });
export const radioGroupFormAdapter = (mode: ReactFormMode) =>
  new ReactFormAdapter<RadioGroupFixtureProps>(RadioGroupFixture, radioGroupContract, { parts: radioGroupParts, value: radioGroupValue, model: { prop: 'value', defaultProp: 'defaultValue', event: 'changed' } }, mode);

/** The form bindings a form control is tested in, in this package. */
export const formModes = ['controlled', 'uncontrolled'] as const satisfies readonly ReactFormMode[];
