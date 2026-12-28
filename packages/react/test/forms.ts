// Form adapters of the React form controls (Adapter of @teamcode/badgerds-contract), for the form scenarios of a
// contract (`formScenarios`). The control is mounted in a native <form noValidate>, the way an application holds it:
// - `controlled`: the fixture keeps the value in state (`checked` + `onChanged`) and restores the initial value on the
//   form's reset event;
// - `uncontrolled`: the initial value goes to the default prop (`defaultChecked`) and the DOM keeps the value; the native
//   reset restores it.
// In both, touched is what a form library derives: set by the control's `onBlur`, cleared on reset. Validity is native
// constraint validation (`form.checkValidity()`), and `submitted` is the native form data at the last submit.
import type { Adapter, ComponentContract, EmittedEvent, FormObservation, Handle, Observation, Step } from '@teamcode/badgerds-contract';
import { eventDetail, focusedPart, formEntries, performDomStep, readAria, type PartLocator } from '@teamcode/badgerds-contract/dom';
import { createElement, useState, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import type { ReactAdapterOptions } from './adapter';

type Props = Record<string, unknown>;

export type ReactFormMode = 'controlled' | 'uncontrolled';

export interface ReactFormOptions extends ReactAdapterOptions {
  /** The value prop, its uncontrolled default prop and the event that changes it, e.g. checked / defaultChecked / changed. */
  model: { prop: string; defaultProp: string; event: string };
}

const callbackOf = (event: string) => `on${event.replace(/(^|-)([a-z])/g, (_, __, c: string) => c.toUpperCase())}`;

interface FixtureProps {
  component: ComponentType<Props>;
  props: Props;
  mode: ReactFormMode;
  model: ReactFormOptions['model'];
  initial: unknown;
  events: string[];
  onEvent(name: string, detail: unknown): void;
  onTouched(touched: boolean): void;
}

/** The application side: a native form that holds the control, controlled or uncontrolled. */
function FormFixture({ component, props, mode, model, initial, events, onEvent, onTouched }: FixtureProps) {
  const [value, setValue] = useState(initial);
  const control: Props = { ...props, onBlur: () => onTouched(true) };
  if (mode === 'controlled') control[model.prop] = value;
  else if (initial !== undefined) control[model.defaultProp] = initial;
  for (const name of events) {
    control[callbackOf(name)] = (detail: unknown) => {
      if (mode === 'controlled' && name === model.event) setValue(detail);
      onEvent(name, detail);
    };
  }
  const reset = () => {
    if (mode === 'controlled') setValue(initial);
    onTouched(false);
  };
  return createElement('form', { noValidate: true, onReset: reset }, createElement(component, control));
}

export class ReactFormAdapter<P extends object> implements Adapter<P> {
  container: HTMLElement | null = null;
  private root: Root | null = null;
  private fixture: Omit<FixtureProps, 'props'> | null = null;
  private props: Props = {};
  private events: EmittedEvent[] = [];
  private touched = false;
  private submitted: [string, string][] | null = null;

  constructor(
    private readonly component: ComponentType<P>,
    private readonly contract: ComponentContract,
    private readonly options: ReactFormOptions,
    private readonly mode: ReactFormMode,
  ) {}

  readonly locate: PartLocator = (part) => {
    const selector = this.options.parts[part];
    if (!selector) throw new Error(`no selector for part "${part}"`);
    return this.container?.querySelector(selector) ?? null;
  };

  private get form(): HTMLFormElement {
    const form = this.container?.querySelector('form');
    if (!form) throw new Error('not mounted');
    return form;
  }

  async mount(props: P): Promise<Handle> {
    if (this.container) throw new Error('already mounted');
    const { [this.options.model.prop]: initial, ...rest } = props as Props;
    this.container = document.body.appendChild(document.createElement('div'));
    this.root = createRoot(this.container);
    this.events = [];
    this.touched = false;
    this.submitted = null;
    this.props = rest;
    this.fixture = {
      component: this.component as ComponentType<Props>,
      mode: this.mode,
      model: this.options.model,
      initial,
      events: this.contract.events.map((e) => e.name),
      onEvent: (name, detail) => this.events.push({ name, detail: eventDetail(detail) }),
      onTouched: (touched) => (this.touched = touched),
    };
    this.render();
    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.submitted = formEntries(event.target as HTMLFormElement);
    });
    await this.settle();
    return {
      unmount: () => {
        flushSync(() => this.root?.unmount());
        this.container?.remove();
        this.root = this.container = this.fixture = null;
      },
    };
  }

  async act(step: Step): Promise<void> {
    if (step.kind === 'submit') this.form.requestSubmit();
    else if (step.kind === 'reset') this.form.reset();
    else if (step.kind !== 'setProps') await performDomStep(step, this.locate);
    else {
      if (this.options.model.prop in step.props) throw new Error(`a form scenario sets "${this.options.model.prop}" only as its initial value`);
      Object.assign(this.props, step.props);
      this.render();
    }
    await this.settle();
  }

  observe(): Observation {
    const form: FormObservation = { touched: this.touched, valid: this.form.checkValidity(), submitted: this.submitted };
    return {
      value: this.options.value?.(this.locate) ?? null,
      focus: focusedPart(this.contract, this.locate),
      aria: readAria(this.contract, this.locate, this.container),
      events: [...this.events],
      form,
    };
  }

  private async settle(): Promise<void> {
    await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    flushSync(() => undefined);
  }

  private render(): void {
    flushSync(() => this.root?.render(createElement(FormFixture, { ...this.fixture!, props: { ...this.props } })));
  }
}
