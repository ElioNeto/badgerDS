// Form adapters of the Angular form controls (Adapter of @teamcode/badgerds-contract), for the form scenarios of a
// contract (`formScenarios`). The control is mounted in a native <form> of an application component, compiled here
// at run time (JIT), through its ControlValueAccessor:
// - `reactive`: `[formGroup]` with `formControlName="field"`; the initial value seeds a non-nullable FormControl, the
//   disabled state is `control.disable()`, and reset is the native form reset (FormGroupDirective resets the group);
// - `template`: `[(ngModel)]` with `[name]` and `[disabled]`; reset is `NgForm.resetForm({ [name]: initial })`, since
//   a bare reset sets template-driven controls to null.
// Touched and validity are the form control's (`touched`, `!invalid`); `submitted` is the native form data at the last
// submit, the same reading as in React.
import { Component, createComponent, getDebugNode, reflectComponentType, signal, type ApplicationRef, type ComponentRef, type Type, type WritableSignal } from '@angular/core';
import { FormControl, FormGroup, FormsModule, NgControl, NgForm, ReactiveFormsModule, type AbstractControl } from '@angular/forms';
import { createApplication } from '@angular/platform-browser';
import type { Adapter, ComponentContract, EmittedEvent, FormObservation, Handle, JsonValue, Observation, Step } from '@teamcode/badgerds-contract';
import { eventDetail, focusedPart, formEntries, performDomStep, readAria, type PartLocator } from '@teamcode/badgerds-contract/dom';
import type { AngularAdapterOptions } from './adapter';

export type AngularFormMode = 'reactive' | 'template';

export interface AngularFormSpec {
  /** Selector of the form control, e.g. `bds-checkbox`. */
  selector: string;
  /** Standalone components the template uses. */
  imports: Type<unknown>[];
  /** Inputs bound from the scenario props (`[label]="p().label"`), besides the value and `disabled`. */
  inputs: string[];
  /** The value prop of the contract (`checked`, `value`): the initial value of the form control. */
  model: string;
  /** Content of the control, e.g. the radios of a group, reading the props as `p()`. */
  content?: string;
}

export interface AngularFormOptions extends AngularAdapterOptions {
  form: AngularFormSpec;
}

/** The application component of a form scenario: its template is built from the spec and the mode. */
interface Fixture {
  p: WritableSignal<Record<string, unknown>>;
  group: FormGroup<{ field: FormControl<unknown> }> | null;
  model: WritableSignal<unknown>;
  disabled: WritableSignal<boolean>;
  events: EmittedEvent[];
  record(name: string, detail: unknown): void;
}

let fixtures = 0;

function fixtureType(spec: AngularFormSpec, contract: ComponentContract, mode: AngularFormMode): Type<Fixture> {
  const inputs = spec.inputs.map((name) => `[${name}]="p().${name}"`).join(' ');
  const outputs = contract.events.map(({ name }) => `(${name})="record('${name}', $event)"`).join(' ');
  const binding = mode === 'reactive' ? 'formControlName="field"' : '[(ngModel)]="model" [disabled]="disabled()"';
  const form = mode === 'reactive' ? '<form [formGroup]="group!">' : '<form>';
  const template = `${form}<${spec.selector} ${binding} ${inputs} ${outputs}>${spec.content ?? ''}</${spec.selector}></form>`;

  class FormFixture implements Fixture {
    // Signals, so a change marks the (OnPush by default) fixture for the next change detection.
    p = signal<Record<string, unknown>>({});
    group: Fixture['group'] = null;
    model = signal<unknown>(null);
    disabled = signal(false);
    events: EmittedEvent[] = [];
    record(name: string, detail: unknown): void {
      this.events.push({ name, detail: eventDetail(detail) });
    }
  }
  // One selector per compiled fixture: Angular derives the component id from the selector and the template.
  fixtures += 1;
  Component({ selector: `bds-test-form-${fixtures}`, imports: [mode === 'reactive' ? ReactiveFormsModule : FormsModule, ...spec.imports], template })(FormFixture);
  return FormFixture;
}

export class AngularFormAdapter<P extends object> implements Adapter<P> {
  container: HTMLElement | null = null;
  /** The application component, to reach the group or the model in a test. */
  ref: ComponentRef<Fixture> | null = null;
  private app: ApplicationRef | null = null;
  private initial: unknown = undefined;
  private submitted: [string, string][] | null = null;
  private readonly fixture: Type<Fixture>;

  constructor(
    private readonly contract: ComponentContract,
    private readonly options: AngularFormOptions,
    readonly mode: AngularFormMode,
  ) {
    this.fixture = fixtureType(options.form, contract, mode);
  }

  readonly locate: PartLocator = (part) => {
    const selector = this.options.parts[part];
    if (!selector) throw new Error(`no selector for part "${part}"`);
    return this.container?.querySelector(selector) ?? null;
  };

  /** The native form element. */
  get form(): HTMLFormElement {
    const form = this.container?.querySelector('form');
    if (!form) throw new Error('not mounted');
    return form;
  }

  /** The form control bound to the component (by `formControlName` or `ngModel`). */
  get control(): AbstractControl {
    const host = this.container?.querySelector(this.options.form.selector);
    const control = host && getDebugNode(host)?.injector.get(NgControl).control;
    if (!control) throw new Error('no form control');
    return control;
  }

  get ngForm(): NgForm {
    return getDebugNode(this.form)!.injector.get(NgForm);
  }

  async mount(props: P): Promise<Handle> {
    if (this.container) throw new Error('already mounted');
    const { [this.options.form.model]: initial, disabled, ...rest } = props as Record<string, unknown>;
    this.initial = initial;
    this.submitted = null;
    this.container = document.body.appendChild(document.createElement('div'));
    const host = this.container.appendChild(document.createElement(reflectComponentType(this.fixture)!.selector));
    this.app = await createApplication();
    this.ref = createComponent(this.fixture, { environmentInjector: this.app.injector, hostElement: host });
    const fixture = this.ref.instance;
    fixture.p.set(rest);
    if (this.mode === 'reactive') {
      fixture.group = new FormGroup({ field: new FormControl<unknown>({ value: initial ?? null, disabled: disabled === true }, { nonNullable: true }) });
    } else {
      fixture.model.set(initial ?? null);
      fixture.disabled.set(disabled === true);
    }
    this.app.attachView(this.ref.hostView);
    await this.settle();
    this.form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.submitted = formEntries(event.target as HTMLFormElement);
    });
    return {
      unmount: () => {
        this.app?.destroy();
        this.container?.remove();
        this.app = this.ref = this.container = null;
      },
    };
  }

  async act(step: Step): Promise<void> {
    if (step.kind === 'submit') this.form.requestSubmit();
    else if (step.kind === 'reset') {
      if (this.mode === 'reactive') this.form.reset();
      else this.ngForm.resetForm({ [this.ref!.instance.p()['name'] as string]: this.initial ?? null });
    } else if (step.kind !== 'setProps') await performDomStep(step, this.locate);
    else this.setProps(step.props);
    await this.settle();
  }

  observe(): Observation {
    const form: FormObservation = { touched: this.control.touched, valid: !this.control.invalid, submitted: this.submitted };
    return {
      value: this.options.value?.(this.locate) ?? null,
      focus: focusedPart(this.contract, this.locate),
      aria: readAria(this.contract, this.locate, this.container),
      events: [...this.ref!.instance.events],
      form,
    };
  }

  private setProps(props: Record<string, JsonValue>): void {
    const fixture = this.ref!.instance;
    const { disabled, ...rest } = props;
    if (this.options.form.model in rest) throw new Error(`a form scenario sets "${this.options.form.model}" only as its initial value`);
    if (disabled !== undefined) {
      if (this.mode === 'template') fixture.disabled.set(disabled === true);
      else if (disabled === true) this.control.disable();
      else this.control.enable();
    }
    fixture.p.update((p) => ({ ...p, ...rest }));
  }

  private async settle(): Promise<void> {
    this.app?.tick();
    await this.app?.whenStable();
    // Template-driven forms register and write their controls in a microtask after the first change detection.
    await Promise.resolve();
    this.app?.tick();
    await this.app?.whenStable();
  }
}
