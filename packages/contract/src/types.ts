// Framework-neutral contract of a badgerDS component (ADR-0004, approach B). React and Angular implement
// the same contract natively and run the same scenarios through a thin adapter; nothing here imports the
// DOM or a framework, and every value that crosses the adapter is plain JSON so two implementations can
// be compared field by field.

/** A plain JSON value: what an observation, a prop in a scenario or an event detail may hold. */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

/** One public input of the component (a React prop, an Angular input). */
export interface PropSpec {
  name: string;
  /** TypeScript type as written in the public API, e.g. `"sm" | "md" | "lg"`. */
  type: string;
  required: boolean;
  /** Default value when the prop is omitted; absent when there is none. */
  default?: JsonValue;
  description: string;
}

/** One public output of the component (a React callback, an Angular output). */
export interface EventSpec {
  /** Neutral name, e.g. `changed`; each framework maps it to its idiom (`onChanged`, `(changed)`). */
  name: string;
  /** TypeScript type of the payload. */
  payload: string;
  description: string;
}

/** A visual or accessibility state the component can be in (e.g. `disabled`, `invalid`, `focus-visible`). */
export interface StateSpec {
  name: string;
  description: string;
}

/** One key of the keyboard map. */
export interface KeyBinding {
  /** Key as in `KeyboardEvent.key`, with modifiers joined by `+`, e.g. `Enter`, ` `, `Shift+Tab`. */
  key: string;
  /** Named part that must have focus for the binding to apply. */
  target: string;
  /** Observable effect of the key. */
  effect: string;
  /** WAI-ARIA APG pattern the binding follows, e.g. `APG Switch pattern`. */
  apg: string;
}

/**
 * An action of a scenario. `target` is a named part of the component (e.g. `root`, `trigger`,
 * `listbox`), never a selector: each adapter maps part names to its own elements. Without a `target`,
 * `press` and `type` go to the element that has focus.
 */
export type Step =
  | { kind: 'focus'; target: string }
  | { kind: 'blur'; target: string }
  | { kind: 'click'; target: string }
  | { kind: 'press'; key: string; target?: string }
  | { kind: 'type'; text: string; target?: string }
  | { kind: 'setProps'; props: Record<string, JsonValue> };

/** An event emitted by the component. A type alias (not an interface) so it is assignable to JsonValue. */
export type EmittedEvent = { name: string; detail: JsonValue };

/**
 * What an adapter reads from the rendered component. Plain JSON, the same shape in every framework.
 * - `value`: the component value (`null` when the component has none).
 * - `focus`: the named part that has focus, or `null` when focus is outside the component.
 * - `aria`: per named part, the ARIA attributes (and `role`) read from the DOM; `null` means the
 *   attribute is absent on that element. A part that is not rendered is omitted.
 * - `events`: every event emitted since mount, in order.
 */
export interface Observation {
  value: JsonValue;
  focus: string | null;
  aria: Record<string, Record<string, string | null>>;
  events: EmittedEvent[];
}

/**
 * What a scenario expects after its steps. Only the fields given are checked; inside `aria`, only the
 * parts and attributes given. `events`, when given, is the complete ordered list.
 */
export interface Expectation {
  value?: JsonValue;
  focus?: string | null;
  aria?: Record<string, Record<string, string | null>>;
  events?: EmittedEvent[];
}

/** A neutral test case: mount with `props`, run `steps`, compare the observation with `expect`. */
export interface Scenario {
  name: string;
  /** States of the contract this scenario puts the component in. */
  states: string[];
  props: Record<string, JsonValue>;
  steps: Step[];
  expect: Expectation;
}

/** The contract of one component, read by both implementations. */
export interface ComponentContract {
  /** Component name, e.g. `switch`. */
  name: string;
  /** Named parts the steps and observations refer to; `root` is the main interactive element. */
  parts: string[];
  props: PropSpec[];
  events: EventSpec[];
  states: StateSpec[];
  keyboard: KeyBinding[];
  scenarios: Scenario[];
}

/** A mounted component. */
export interface Handle {
  unmount(): void | Promise<void>;
}

/** Thin bridge between the neutral scenarios and one framework implementation. */
export interface Adapter<P = Record<string, JsonValue>> {
  /** Renders the component with `props` (and nothing mounted before stays mounted). */
  mount(props: P): Handle | Promise<Handle>;
  /** Performs one step and settles the framework (change detection, effects) before resolving. */
  act(step: Step): Promise<void>;
  /** Reads the current state of the rendered component. */
  observe(): Observation | Promise<Observation>;
}

/**
 * One difference at `path` (e.g. `value`, `focus`, `aria.root.aria-checked`, `events[0].name`,
 * `events.length`). `undefined` on a side means the field is absent there. Against an expectation, `a` is
 * the expected value and `b` the observed one.
 */
export interface Diff {
  path: string;
  a: JsonValue | undefined;
  b: JsonValue | undefined;
}
