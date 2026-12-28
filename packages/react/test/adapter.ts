// Adapter between the neutral contract scenarios and the React implementation (Adapter of @teamcode/badgerds-contract).
// It is generic: a component is registered with its contract and a CSS selector per part, at the end of this file.
import type { Adapter, ComponentContract, EmittedEvent, Handle, JsonValue, Observation, Step } from '@teamcode/badgerds-contract';
import { contract as iconContract } from '@teamcode/badgerds-contract/components/icon';
import { focusedPart, performDomStep, readAria, type PartLocator } from '@teamcode/badgerds-contract/dom';
import { createElement, type ComponentType } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { Icon, type IconProps } from '../src/index';

type Props = Record<string, unknown>;

export interface ReactAdapterOptions {
  /** CSS selector of each part of the contract, searched inside the mount container. */
  parts: Record<string, string>;
  /** Reads the component value; the observation has `null` without it. */
  value?: (locate: PartLocator) => JsonValue;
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

  mount(props: P): Handle {
    if (this.container) throw new Error('already mounted');
    this.container = document.body.appendChild(document.createElement('div'));
    this.root = createRoot(this.container);
    this.events = [];
    this.props = { ...(props as Props) };
    for (const { name } of this.contract.events) this.props[callbackOf(name)] = (detail: JsonValue) => this.events.push({ name, detail });
    this.render();
    return {
      unmount: () => {
        flushSync(() => this.root?.unmount());
        this.container?.remove();
        this.root = this.container = null;
      },
    };
  }

  async act(step: Step): Promise<void> {
    if (step.kind !== 'setProps') return performDomStep(step, this.locate);
    Object.assign(this.props, step.props);
    this.render();
  }

  observe(): Observation {
    return {
      value: this.options.value?.(this.locate) ?? null,
      focus: focusedPart(this.contract, this.locate),
      aria: readAria(this.contract, this.locate),
      events: [...this.events],
    };
  }

  private render(): void {
    flushSync(() => this.root?.render(createElement(this.component, this.props as P)));
  }
}

// Registered components.
export const iconAdapter = () => new ReactAdapter<IconProps>(Icon, iconContract, { parts: { root: 'svg' } });
