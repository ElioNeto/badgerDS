// Adapter between the neutral contract scenarios and the Angular implementation (Adapter of @teamcode/badgerds-contract).
// It is generic: a component is registered with its contract and a CSS selector per part, at the end of this file.
// The components come from the built package (partial compilation, linked at run time by @angular/compiler).
import '@angular/compiler';
import { createComponent, reflectComponentType, type ApplicationRef, type ComponentRef, type Type } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import type { Adapter, ComponentContract, EmittedEvent, Handle, JsonValue, Observation, Step } from '@teamcode/badgerds-contract';
import { contract as iconContract } from '@teamcode/badgerds-contract/components/icon';
import { contract as stateBadgeContract } from '@teamcode/badgerds-contract/components/state-badge';
import { focusedPart, performDomStep, readAria, type PartLocator } from '@teamcode/badgerds-contract/dom';
import { BdsIcon, BdsStateBadge } from '@teamcode/badgerds-angular';

export interface AngularAdapterOptions {
  /** CSS selector of each part of the contract, searched inside the mount container. */
  parts: Record<string, string>;
  /** Reads the component value; the observation has `null` without it. */
  value?: (locate: PartLocator) => JsonValue;
}

type Subscribable = { subscribe(next: (detail: JsonValue) => void): unknown };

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
      (this.ref.instance as Record<string, Subscribable>)[name]!.subscribe((detail) => this.events.push({ name, detail }));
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
export const iconAdapter = () => new AngularAdapter(BdsIcon, iconContract, { parts: { root: 'svg' } });
export const stateBadgeAdapter = () => new AngularAdapter(BdsStateBadge, stateBadgeContract, { parts: stateBadgeParts, value: stateBadgeValue });

/** Parts of the state badge, the same selectors in both packages. */
export const stateBadgeParts = { root: '.bds-state-badge', icon: '.bds-state-badge svg', label: '.bds-state-badge__label' };

/** The value of the state badge: its state (data-state) and the text of its label. */
export const stateBadgeValue = (locate: PartLocator): JsonValue => ({
  state: locate('root')?.getAttribute('data-state') ?? null,
  label: locate('label')?.textContent ?? null,
});
