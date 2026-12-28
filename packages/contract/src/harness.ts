// Runs one neutral scenario against one adapter and checks the result against the scenario expectation.
import { diffJson } from './parity';
import type { Adapter, Diff, Expectation, JsonValue, Observation, Scenario } from './types';

export interface ScenarioResult {
  scenario: string;
  /** Snapshot of the observation after the last step (a deep copy, plain JSON). */
  observation: Observation;
  /** Differences between `scenario.expect` (side `a`) and the observation (side `b`); `[]` when it passes. */
  diffs: Diff[];
}

/** Throws a TypeError naming `path` when `value` is not plain JSON (undefined, function, NaN, class instance...). */
function assertJson(value: unknown, path: string): asserts value is JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (typeof value === 'number') {
    if (Number.isFinite(value)) return;
    throw new TypeError(`${path} is not JSON: non-finite number`);
  }
  if (Array.isArray(value)) {
    value.forEach((item, i) => assertJson(item, `${path}[${i}]`));
    return;
  }
  if (typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    for (const [key, item] of Object.entries(value)) assertJson(item, `${path}.${key}`);
    return;
  }
  throw new TypeError(`${path} is not JSON: ${typeof value === 'object' ? 'not a plain object' : typeof value}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertAria(aria: unknown): void {
  if (!isRecord(aria)) throw new TypeError('observation.aria must be an object');
  for (const [part, attrs] of Object.entries(aria)) {
    if (!isRecord(attrs)) throw new TypeError(`observation.aria.${part} must be an object`);
    for (const [name, value] of Object.entries(attrs)) {
      if (value !== null && typeof value !== 'string') throw new TypeError(`observation.aria.${part}.${name} must be a string or null`);
    }
  }
}

function assertForm(form: unknown): void {
  if (!isRecord(form)) throw new TypeError('observation.form must be an object');
  if (typeof form.touched !== 'boolean') throw new TypeError('observation.form.touched must be a boolean');
  if (typeof form.valid !== 'boolean') throw new TypeError('observation.form.valid must be a boolean');
  const entries = form.submitted;
  if (entries === null) return;
  const isPair = (entry: unknown) => Array.isArray(entry) && entry.length === 2 && entry.every((item) => typeof item === 'string');
  if (!Array.isArray(entries) || !entries.every(isPair)) throw new TypeError('observation.form.submitted must be null or a list of [name, value] strings');
}

/** Validates the shape of an observation and returns a deep copy, so the adapter cannot change it later. */
function snapshot(observation: Observation): Observation {
  assertJson(observation, 'observation');
  const { focus, aria, events } = observation as Partial<Observation>;
  if (!('value' in observation)) throw new TypeError('observation.value is missing');
  if (focus !== null && typeof focus !== 'string') throw new TypeError('observation.focus must be a part name or null');
  assertAria(aria);
  if (!Array.isArray(events)) throw new TypeError('observation.events must be an array');
  events.forEach((e, i) => {
    if (typeof e?.name !== 'string' || !('detail' in e)) throw new TypeError(`observation.events[${i}] must be { name, detail }`);
  });
  if ('form' in observation) assertForm(observation.form);
  return JSON.parse(JSON.stringify(observation)) as Observation;
}

/** Differences between an expectation and an observation, limited to what the expectation states. */
export function checkExpectation(expect: Expectation, observation: Observation): Diff[] {
  const diffs: Diff[] = [];
  if ('value' in expect) diffs.push(...diffJson('value', expect.value, observation.value));
  if ('focus' in expect) diffs.push(...diffJson('focus', expect.focus, observation.focus));
  for (const [part, attrs] of Object.entries(expect.aria ?? {})) {
    const observed = Object.hasOwn(observation.aria, part) ? observation.aria[part] : undefined;
    for (const [name, value] of Object.entries(attrs)) {
      diffs.push(...diffJson(`aria.${part}.${name}`, value, observed && Object.hasOwn(observed, name) ? observed[name] : undefined));
    }
  }
  if ('events' in expect) diffs.push(...diffJson('events', expect.events, observation.events));
  for (const [name, value] of Object.entries(expect.form ?? {})) {
    diffs.push(...diffJson(`form.${name}`, value as JsonValue, observation.form?.[name as keyof typeof observation.form]));
  }
  return diffs;
}

/** Mounts with `scenario.props`, runs every step in order, observes once and always unmounts. */
export async function runScenario<P>(adapter: Adapter<P>, scenario: Scenario): Promise<ScenarioResult> {
  const handle = await adapter.mount(scenario.props as P);
  let observation: Observation;
  try {
    for (const step of scenario.steps) await adapter.act(step);
    observation = snapshot(await adapter.observe());
  } finally {
    await handle.unmount();
  }
  return { scenario: scenario.name, observation, diffs: checkExpectation(scenario.expect, observation) };
}
