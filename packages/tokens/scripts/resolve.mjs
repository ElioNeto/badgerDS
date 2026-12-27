// A small, independent resolver of an effective token tree: aliases, types and the expected text of every
// value. It does not use Style Dictionary. The gate uses it to check types over the resolved graph of each
// theme, and the output oracle (oracle.mjs) uses it as the reference the emitted files are compared with.
import { forEachToken } from './profile.mjs';

const wholeAlias = /^\{[^{}]+\}$/;
/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A copy of the tree where every token without its own $type gets the $type of its nearest group. The schema
 * only checks a token against its OWN $type, and the resolver needs the type a token inherits.
 * @param {Record<string, unknown>} node
 * @param {unknown} [inherited]
 * @returns {Record<string, unknown>}
 */
export function withInheritedTypes(node, inherited) {
  const type = typeof node.$type === 'string' ? node.$type : inherited;
  /** @type {Record<string, unknown>} */
  const copy = {};
  for (const [key, value] of Object.entries(node)) {
    const isNode = isObject(value) && (key === '$root' || !key.startsWith('$'));
    Object.defineProperty(copy, key, { value: isNode ? withInheritedTypes(/** @type {Record<string, unknown>} */ (value), type) : value, enumerable: true, writable: true, configurable: true });
  }
  if (Object.hasOwn(node, '$value') && type !== undefined && !Object.hasOwn(copy, '$type')) copy.$type = type;
  return copy;
}

const hex2 = (/** @type {number} */ channel) => Math.round(channel * 255).toString(16).padStart(2, '0');

/**
 * The text a value must have in the outputs (the same text for css, json and d.ts).
 * Supported: color (srgb), dimension, duration, fontFamily, number, and untyped strings and numbers.
 * Anything else throws: the oracle fails closed rather than skipping what it cannot verify.
 * @param {string | undefined} type
 * @param {unknown} value
 * @param {string} path
 * @returns {string}
 */
export function formatValue(type, value, path) {
  const unsupported = (/** @type {string} */ why) => {
    throw new Error(`token "${path}": ${why}; the output oracle cannot verify it, so the type is not supported`);
  };
  if (isObject(value) || Array.isArray(value) ? type === undefined : false) return unsupported('an untyped composite value');
  switch (type) {
    case 'color': {
      if (!isObject(value) || value.colorSpace !== 'srgb' || !Array.isArray(value.components) || value.components.length !== 3 || !value.components.every((c) => typeof c === 'number')) {
        return unsupported('only srgb colors with three numeric components are supported');
      }
      const [r, g, b] = /** @type {number[]} */ (value.components);
      const alpha = value.alpha === undefined ? 1 : value.alpha;
      if (typeof alpha !== 'number') return unsupported('the alpha is not a number');
      if (alpha === 1) return `#${hex2(/** @type {number} */ (r))}${hex2(/** @type {number} */ (g))}${hex2(/** @type {number} */ (b))}`;
      return `rgba(${Math.round(/** @type {number} */ (r) * 255)}, ${Math.round(/** @type {number} */ (g) * 255)}, ${Math.round(/** @type {number} */ (b) * 255)}, ${alpha})`;
    }
    case 'dimension': {
      if (!isObject(value) || typeof value.value !== 'number' || typeof value.unit !== 'string') return unsupported('a dimension must be { value, unit }');
      return `${value.value}${value.unit}`;
    }
    case 'duration': {
      if (!isObject(value) || typeof value.value !== 'number') return unsupported('a duration must be { value, unit }');
      if (value.unit === 'ms') return `${value.value / 1000}s`;
      if (value.unit === 's') return `${value.value}s`;
      return unsupported('a duration unit must be ms or s');
    }
    case 'fontFamily': {
      const names = typeof value === 'string' ? [value] : Array.isArray(value) && value.every((n) => typeof n === 'string') ? value : undefined;
      if (!names) return unsupported('a fontFamily must be a string or a list of strings');
      return names.map((name) => (/\s/.test(name) && !/^['"]/.test(name) ? `'${name}'` : name)).join(', ');
    }
    case 'number':
      return typeof value === 'number' ? String(value) : unsupported('a number token must hold a number');
    case undefined:
      return typeof value === 'string' || typeof value === 'number' ? String(value) : unsupported('an untyped value must be a string or a number');
    default:
      return unsupported(`the type "${type}" has no reference formatter`);
  }
}

/**
 * Resolves every token of an effective tree (types already inherited, see withInheritedTypes): follows
 * aliases, checks that a declared type agrees with the type its alias target resolves to (an alias without a
 * type takes the type of its target), and computes the expected text of each value.
 * Throws naming the token. Linear: each token is resolved once.
 * @param {Record<string, unknown>} tree a tree with inherited types materialized
 * @returns {Map<string, { type: string | undefined; value: string }>} by dotted path, in tree order
 */
export function resolveTree(tree) {
  /** @type {Map<string, Record<string, unknown>>} */
  const tokens = new Map();
  forEachToken(tree, (path, node) => {
    tokens.set(path.join('.'), node);
  });
  /** @type {Map<string, { type: string | undefined; value: string }>} */
  const done = new Map();
  /** @type {Set<string>} */
  const active = new Set();
  /** @param {string} path @returns {{ type: string | undefined; value: string }} */
  const resolve = (path) => {
    const known = done.get(path);
    if (known) return known;
    const node = tokens.get(path);
    if (!node) throw new Error(`token "${path}": alias target does not exist`);
    if (active.has(path)) throw new Error(`token "${path}": circular alias`);
    active.add(path);
    const declared = typeof node.$type === 'string' ? node.$type : undefined;
    /** @type {{ type: string | undefined; value: string }} */
    let result;
    const raw = node.$value;
    if (typeof raw === 'string' && wholeAlias.test(raw)) {
      const target = raw.slice(1, -1);
      const resolved = resolve(target);
      if (declared !== undefined && resolved.type !== undefined && declared !== resolved.type) {
        throw new Error(`token "${path}": declared type ${declared} but its alias ${raw} resolves to type ${resolved.type}`);
      }
      result = { type: declared ?? resolved.type, value: resolved.value };
    } else {
      if (JSON.stringify(raw).includes('"{')) throw new Error(`token "${path}": an alias inside a composite value is not supported by the output oracle`);
      result = { type: declared, value: formatValue(declared, raw, path) };
    }
    active.delete(path);
    done.set(path, result);
    return result;
  };
  for (const path of tokens.keys()) resolve(path);
  return new Map([...tokens.keys()].map((path) => [path, /** @type {{ type: string | undefined; value: string }} */ (done.get(path))]));
}
