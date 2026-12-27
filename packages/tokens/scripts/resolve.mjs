// A small, independent resolver of an effective token tree: aliases, types and the expected text of every
// value. It does not use Style Dictionary. The gate uses it to check types over the resolved graph of each
// theme, and the output oracle (oracle.mjs) uses it as the reference the emitted files are compared with.
//
// Scope of this build (a deliberate limit): the types it can verify are color (sRGB only), dimension (px, rem),
// duration, fontFamily, number, and untyped strings and numbers. Composite types (gradient, shadow, border,
// typography, ...) and colors in other color spaces are rejected, naming the token, as unsupported by this build.
// Failing is the point: a value that cannot be checked is never published.
import { forEachToken } from './profile.mjs';

const wholeAlias = /^\{[^{}]+\}$/;
/** Values that mean something else in CSS and can never be published as a token value. */
export const CSS_WIDE_KEYWORDS = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer']);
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
 * Style Dictionary's fontFamily/css rule, for one family name: trimmed; an unquoted name gets its apostrophes
 * escaped with a backslash; an unquoted name with whitespace is wrapped in single quotes.
 * @param {string} name
 */
function familyName(name) {
  let text = name.trim();
  const quoted = (text.startsWith("'") && text.endsWith("'")) || (text.startsWith('"') && text.endsWith('"'));
  if (!quoted) text = text.replace(/'/g, "\\'");
  return /\s+/.test(text) && !quoted ? `'${text}'` : text;
}

/**
 * The text a value must have in the outputs (the same text for css, json and d.ts; every value is a string).
 * Throws, naming the token, for anything this build does not support or a value that does not fit its type.
 * @param {string | undefined} type
 * @param {unknown} value
 * @param {string} path
 * @returns {string}
 */
export function formatValue(type, value, path) {
  const text = formatText(type, value, path);
  if (CSS_WIDE_KEYWORDS.has(text.trim().toLowerCase())) {
    throw new Error(`token "${path}": the value ${JSON.stringify(text)} is a CSS-wide keyword; a browser would read it as inheritance, not as a value`);
  }
  return text;
}

/** @param {string | undefined} type @param {unknown} value @param {string} path @returns {string} */
function formatText(type, value, path) {
  const unsupported = (/** @type {string} */ why) => {
    throw new Error(`token "${path}": ${why}`);
  };
  const misfit = (/** @type {string} */ why) => unsupported(`its value does not fit the type ${type ?? '(none)'}: ${why}`);
  switch (type) {
    case 'color': {
      if (!isObject(value)) return misfit('a color must be an object');
      if (value.colorSpace !== 'srgb') return unsupported(`the color space ${JSON.stringify(value.colorSpace)} is unsupported by this build (only srgb)`);
      const components = value.components;
      if (!Array.isArray(components) || components.length !== 3 || !components.every((c) => typeof c === 'number' && c >= 0 && c <= 1)) return misfit('srgb needs three numeric components between 0 and 1');
      const alpha = value.alpha === undefined ? 1 : value.alpha;
      if (typeof alpha !== 'number' || !(alpha >= 0 && alpha <= 1)) return misfit('the alpha must be a number between 0 and 1');
      const [r, g, b] = /** @type {number[]} */ (components);
      if (alpha === 1) return `#${hex2(/** @type {number} */ (r))}${hex2(/** @type {number} */ (g))}${hex2(/** @type {number} */ (b))}`;
      return `rgba(${Math.round(/** @type {number} */ (r) * 255)}, ${Math.round(/** @type {number} */ (g) * 255)}, ${Math.round(/** @type {number} */ (b) * 255)}, ${alpha})`;
    }
    case 'dimension': {
      if (!isObject(value) || typeof value.value !== 'number' || !Number.isFinite(value.value) || (value.unit !== 'px' && value.unit !== 'rem')) return misfit('a dimension must be { value: number, unit: "px" | "rem" }');
      return `${value.value}${value.unit}`;
    }
    case 'duration': {
      if (!isObject(value) || typeof value.value !== 'number' || !Number.isFinite(value.value)) return misfit('a duration must be { value: number, unit: "ms" | "s" }');
      if (value.unit === 'ms') return `${value.value / 1000}s`;
      if (value.unit === 's') return `${value.value}s`;
      return misfit('a duration unit must be ms or s');
    }
    case 'fontFamily': {
      /** @type {string[] | undefined} */
      let names;
      if (typeof value === 'string') names = value.includes(',') ? value.split(',').map((part) => part.trim()) : [value];
      else if (Array.isArray(value) && value.every((n) => typeof n === 'string')) names = value;
      if (!names) return misfit('a fontFamily must be a string or a list of strings');
      return names.map(familyName).join(', ');
    }
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? String(value) : misfit('a number token must hold a finite number');
    case undefined:
      if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) return String(value);
      return unsupported('an untyped value must be a string or a number; composite values are unsupported by this build');
    default:
      return unsupported(`the type "${type}" is unsupported by this build`);
  }
}

/**
 * Resolves every token of an effective tree (types already inherited, see withInheritedTypes): follows
 * aliases, checks that a declared type agrees with the type its alias target resolves to (an alias without a
 * type takes the type of its target), checks the FINAL literal value against the resulting type, and computes
 * the expected text of each value. Throws naming the token. Linear: each token is resolved once, with no
 * limit on the length of an alias chain other than memory.
 * @param {Record<string, unknown>} tree a tree with inherited types materialized
 * @returns {Map<string, { type: string | undefined; value: string; alias: string | undefined; description: string | undefined }>} by dotted path, in tree order; `alias` is the dotted path of the token this one is a whole-value alias of
 */
export function resolveTree(tree) {
  /** @type {Map<string, Record<string, unknown>>} */
  const tokens = new Map();
  forEachToken(tree, (path, node) => {
    tokens.set(path.join('.'), node);
  });
  /** @type {Map<string, { type: string | undefined; value: string; raw: unknown; alias: string | undefined; description: string | undefined }>} */
  const done = new Map();
  /** @type {Set<string>} */
  const active = new Set();
  /** @param {string} path @returns {{ type: string | undefined; value: string; raw: unknown; alias: string | undefined; description: string | undefined }} */
  const resolve = (path) => {
    const known = done.get(path);
    if (known) return known;
    const node = tokens.get(path);
    if (!node) throw new Error(`token "${path}": alias target does not exist`);
    if (active.has(path)) throw new Error(`token "${path}": circular alias`);
    active.add(path);
    const declared = typeof node.$type === 'string' ? node.$type : undefined;
    const raw = node.$value;
    /** @type {{ type: string | undefined; value: string; raw: unknown; alias: string | undefined; description: string | undefined }} */
    let result;
    if (typeof raw === 'string' && wholeAlias.test(raw)) {
      const target = raw.slice(1, -1);
      const resolved = resolve(target);
      if (declared !== undefined && resolved.type !== undefined && declared !== resolved.type) {
        throw new Error(`token "${path}": declared type ${declared} but its alias ${raw} resolves to type ${resolved.type}`);
      }
      const type = declared ?? resolved.type;
      // the final literal is checked against the type this token ends up with, also when the target has no type
      result = { type, value: formatValue(type, resolved.raw, path), raw: resolved.raw, alias: target, description: typeof node.$description === 'string' ? node.$description : undefined };
    } else {
      if (JSON.stringify(raw).includes('"{')) throw new Error(`token "${path}": an alias inside a composite value is unsupported by this build`);
      result = { type: declared, value: formatValue(declared, raw, path), raw, alias: undefined, description: typeof node.$description === 'string' ? node.$description : undefined };
    }
    active.delete(path);
    done.set(path, result);
    return result;
  };
  for (const path of tokens.keys()) resolve(path);
  return new Map([...tokens.keys()].map((path) => {
    const { type, value, alias, description } = /** @type {{ type: string | undefined; value: string; alias: string | undefined; description: string | undefined }} */ (done.get(path));
    return [path, { type, value, alias, description }];
  }));
}
