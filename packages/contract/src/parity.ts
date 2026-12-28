// Field-by-field comparison of two observations and the parity runner: the same scenarios on several adapters (React
// vs Angular), each checked against the expectation and against the first adapter.
import { runScenario, type ScenarioResult } from './harness';
import type { Adapter, ComponentContract, Diff, JsonValue, Observation, Scenario } from './types';

const isObject = (v: JsonValue | undefined): v is { [key: string]: JsonValue } => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Differences between two JSON values. Object key order is ignored; array order is not. Arrays of
 * different length report `<path>.length` and then compare the common prefix.
 */
export function diffJson(path: string, a: JsonValue | undefined, b: JsonValue | undefined): Diff[] {
  if (Array.isArray(a) && Array.isArray(b)) {
    const diffs: Diff[] = [];
    if (a.length !== b.length) diffs.push({ path: `${path}.length`, a: a.length, b: b.length });
    for (let i = 0; i < Math.min(a.length, b.length); i += 1) diffs.push(...diffJson(`${path}[${i}]`, a[i], b[i]));
    return diffs;
  }
  if (isObject(a) && isObject(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
    return keys.flatMap((key) => diffJson(`${path}.${key}`, Object.hasOwn(a, key) ? a[key] : undefined, Object.hasOwn(b, key) ? b[key] : undefined));
  }
  return a === b ? [] : [{ path, a, b }];
}

/** Every observable difference between two observations; `[]` when they match. */
export function compareObservations(a: Observation, b: Observation): Diff[] {
  return [
    ...diffJson('value', a.value, b.value),
    ...diffJson('focus', a.focus, b.focus),
    ...diffJson('aria', a.aria, b.aria),
    ...diffJson('events', a.events, b.events),
    ...diffJson('form', a.form, b.form),
  ];
}

/**
 * An idiomatic difference between implementations, accepted only when documented: in `scenario`, a parity diff at
 * `path` (exactly, or under it) is not a failure. `reason` names where the divergence is documented.
 */
export interface Divergence {
  scenario: string;
  path: string;
  reason: string;
}

/**
 * One failure of a parity run: an adapter missed the scenario expectation (`expectation`), observed something other
 * than the first adapter (`parity`), or a documented divergence no longer happens (`stale-divergence`, adapter `*`).
 */
export interface ParityFailure {
  scenario: string;
  adapter: string;
  kind: 'expectation' | 'parity' | 'stale-divergence';
  diffs: Diff[];
}

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}.`) || path.startsWith(`${prefix}[`);

/** Gives every observation the union of the parts and attributes the others have, `null` where it lacks them. */
function fillMissingAria(observations: Observation[]): void {
  for (const observation of observations) {
    for (const other of observations) {
      for (const [part, attrs] of Object.entries(other.aria)) {
        const own = (observation.aria[part] ??= {});
        for (const name of Object.keys(attrs)) if (!Object.hasOwn(own, name)) own[name] = null;
      }
    }
  }
}

/**
 * Runs every scenario of `contract` on every adapter (named, e.g. `{ react, angular }`), checks each against the
 * expectation and compares each adapter's observation with the first adapter's. `[]` means full parity. With
 * `scenarios` (e.g. `contract.formScenarios` on the form adapters), those run instead of `contract.scenarios`.
 */
export async function runParity(
  contract: ComponentContract,
  adapters: Record<string, Adapter<any>>,
  options: { divergences?: Divergence[]; scenarios?: Scenario[] } = {},
): Promise<ParityFailure[]> {
  const names = Object.keys(adapters);
  if (names.length < 2) throw new Error('runParity needs at least two adapters');
  const divergences = options.divergences ?? [];
  for (const d of divergences) if (!d.reason.trim()) throw new Error(`divergence ${d.scenario} ${d.path} has no reason`);

  const failures: ParityFailure[] = [];
  const used = new Set<Divergence>();
  for (const scenario of options.scenarios ?? contract.scenarios) {
    const results: ScenarioResult[] = [];
    for (const name of names) results.push(await runScenario(adapters[name]!, scenario));
    fillMissingAria(results.map((r) => r.observation));
    names.forEach((name, i) => {
      const result = results[i]!;
      if (result.diffs.length > 0) failures.push({ scenario: scenario.name, adapter: name, kind: 'expectation', diffs: result.diffs });
      if (i === 0) return;
      const diffs = compareObservations(results[0]!.observation, result.observation).filter((diff) => {
        const documented = divergences.find((d) => d.scenario === scenario.name && under(diff.path, d.path));
        if (documented) used.add(documented);
        return !documented;
      });
      if (diffs.length > 0) failures.push({ scenario: scenario.name, adapter: name, kind: 'parity', diffs });
    });
  }
  for (const d of divergences) {
    if (!used.has(d)) failures.push({ scenario: d.scenario, adapter: '*', kind: 'stale-divergence', diffs: [{ path: d.path, a: undefined, b: undefined }] });
  }
  return failures;
}
