// Field-by-field comparison of two observations, used by the parity tests (React adapter vs Angular
// adapter on the same scenario) and by the harness (expectation vs observation).
import type { Diff, JsonValue, Observation } from './types';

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
  ];
}
