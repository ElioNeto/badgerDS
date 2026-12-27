// Profile rules that the 2025.10 schema does NOT enforce. The schema (validate.mjs) checks the format;
// this module checks what the project adopts on top of it. Adapted from spike/dtcg-rehearsal/profile.ts
// and extended with the Task 13 requirements of spike/dtcg-rehearsal/README.md (section C).
// It rejects, naming the token path:
//   - project-reserved root names `resolutionOrder`, `sets` and `modifiers`: they are Resolver Module
//     names, and the profile has no Resolver;
//   - `$ref` (JSON Pointer) anywhere, including inside a value: aliases are written as "{group.token}";
//   - `$extends` in any form: group inheritance is not supported, because Style Dictionary 5.8.1 builds the
//     group without the inherited tokens;
//   - custom extensions: `$extensions` must be absent or empty at EVERY node, `$root` included, and absent
//     inside `$value` (objects and lists held by a value);
//   - an alias to a token that has non-empty `$extensions` (reported at the alias, across files, along
//     alias chains), a missing alias target and a circular alias, each naming the token, following every edge including composite
//     values (gradients, shadows): see assertProfileSet;
//   - an array where a group or a token is expected (arrays are only valid inside `$value`);
//   - a `$` property that is not one of $type, $value, $description, $deprecated, $extensions, $root
//     (and $schema at the root);
//   - metadata policy: `$description` is a string and `$deprecated` a boolean or a string; each text is a
//     single line of at most 400 characters, with no control or separator character and no "*/" (the
//     generated CSS never carries it, and a description must not be able to break out of a comment);
//   - a backslash, a control character (C0, U+007F, C1) or a line/paragraph separator (U+2028, U+2029) in a
//     name or in a string value, including strings inside lists: the native TypeScript literal serializer
//     only escapes double quotes, so such a string breaks the .d.ts output or changes its meaning;
//   - an alias embedded in other text ("prefix-{a}"): Style Dictionary would interpolate it. An alias must
//     be the whole string. A brace that is not part of a whole alias is rejected too.
// Not rejected on purpose: pointer-like text ("#/a") in a string value is a plain string and stays literal
// in every output (test "pointer-like text"). Style Dictionary 5.8.1 silently drops a `$ref` token, which is
// why this runs before the build.

/** `$extensions` keys that are allowed. Empty on purpose: the profile has no custom extensions. */
export const allowedExtensionKeys = /** @type {readonly string[]} */ ([]);

const resolverRootKeys = ['resolutionOrder', 'sets', 'modifiers'];
const knownProperties = ['$type', '$value', '$description', '$deprecated', '$extensions', '$root'];
const maxMetadataLength = 400;
/** Names that cannot be stored as plain own properties (`__proto__` is a setter) or that shadow object machinery. */
export const unsafeKeys = ['__proto__', 'constructor', 'prototype'];
const wholeAlias = /^\{[^{}]+\}$/;

/** Control or separator: C0, U+007F, C1, U+2028, U+2029, by code point. */
const isControl = (/** @type {number} */ c) => c <= 0x1f || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029;
/** Backslash plus control or separator. */
const isUnsafe = (/** @type {number} */ c) => c === 0x5c || isControl(c);
const hasCode = (/** @type {string} */ text, /** @type {(c: number) => boolean} */ test) => [...text].some((ch) => test(/** @type {number} */ (ch.codePointAt(0))));

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
/** @param {string[]} path */
const where = (path) => (path.length > 0 ? path.join('.') : '(root)');
/**
 * @param {string} label
 * @param {string[]} path
 * @param {string} message
 * @returns {never}
 */
const fail = (label, path, message) => {
  throw new Error(`${label}: profile violation at token "${where(path)}": ${message}`);
};

/**
 * Throws, naming the token (or group) path, when the document breaks a profile rule.
 * @param {unknown} document
 * @param {string} [label]
 */
export function assertProfile(document, label = 'tokens') {
  if (!isObject(document)) throw new Error(`${label}: profile violation: the document must be an object`);
  for (const key of resolverRootKeys) {
    if (Object.hasOwn(document, key)) throw new Error(`${label}: profile violation: "${key}" is a name reserved by the profile at the root (Resolver Module names; the profile has no Resolver)`);
  }
  walk(document, [], label);
}

/**
 * The effective tree of an ordered list of documents: groups merge key by key, but a TOKEN (a node with
 * $value) of a later document replaces the earlier node wholesale. Nothing is ever merged inside $value or
 * $extensions, so a theme cannot combine fields of two tokens that are each valid alone.
 * Also returns the document (label) and layer each effective token came from.
 * @param {{ label: string; layer?: string; document: unknown }[]} entries
 * @returns {{ tree: Record<string, unknown>; tokens: Map<string, { node: Record<string, unknown>; label: string; layer?: string }> }}
 */
export function mergeEffective(entries) {
  /** @type {Record<string, unknown>} */
  const tree = {};
  /** @type {Map<Record<string, unknown>, { label: string; layer?: string }>} */
  const origin = new Map();
  /** @param {Record<string, unknown>} into @param {Record<string, unknown>} from @param {{ label: string; layer?: string }} source */
  const mergeInto = (into, from, source) => {
    for (const [key, value] of Object.entries(from)) {
      const current = Object.hasOwn(into, key) ? into[key] : undefined;
      if (isObject(value) && isObject(current) && !Object.hasOwn(value, '$value') && !Object.hasOwn(current, '$value')) {
        mergeInto(current, value, source);
        continue;
      }
      const copy = structuredClone(value);
      Object.defineProperty(into, key, { value: copy, enumerable: true, writable: true, configurable: true });
      forEachToken({ [key]: copy }, (_path, node) => origin.set(node, source));
    }
  };
  for (const { label, layer, document } of entries) if (isObject(document)) mergeInto(tree, document, { label, layer });
  /** @type {Map<string, { node: Record<string, unknown>; label: string; layer?: string }>} */
  const tokens = new Map();
  forEachToken(tree, (path, node) => tokens.set(path.join('.'), { node, label: origin.get(node)?.label ?? 'tokens', layer: origin.get(node)?.layer }));
  return { tree, tokens };
}

/**
 * The checks that need the whole set of documents, run on their EFFECTIVE tree (see mergeEffective): a
 * missing alias target, a circular alias and an alias to a token with non-empty $extensions are rejected at
 * the alias, naming it and the document it comes from, following every edge including composite values.
 * Each token is visited once (in-progress and done states), so the cost is linear in tokens plus edges.
 * Then every document and the effective tree are checked with assertProfile.
 * @param {{ label: string; layer?: string; document: unknown }[]} entries
 * @param {{ stats?: { visits: number; edges: number } }} [options] counters, for the performance-shape test
 */
export function assertProfileSet(entries, options = {}) {
  const { tree, tokens } = mergeEffective(entries);
  const stats = options.stats ?? { visits: 0, edges: 0 };
  const hasExtensions = (/** @type {Record<string, unknown> | undefined} */ node) => isObject(node?.$extensions) && Object.keys(node.$extensions).length > 0;
  /** @type {Map<string, string[]>} */
  const edgesOf = new Map();
  for (const [path, { node }] of tokens) edgesOf.set(path, aliasesIn(node.$value));

  /** The first token with $extensions reachable from a token (itself included), by dotted path, once known. @type {Map<string, string | null>} */
  const extensionsReach = new Map();
  /** @type {Set<string>} */
  const inProgress = new Set();
  /** @param {string} path @param {string[]} stack */
  const visit = (path, stack) => {
    if (extensionsReach.has(path)) return;
    const entry = /** @type {{ node: Record<string, unknown>; label: string }} */ (tokens.get(path));
    stats.visits += 1;
    inProgress.add(path);
    stack.push(path);
    /** @type {string | null} */
    let reach = hasExtensions(entry.node) ? path : null;
    for (const alias of /** @type {string[]} */ (edgesOf.get(path))) {
      stats.edges += 1;
      // Style Dictionary reports a broken alias without naming the token unless its log is verbose, so the
      // gate names the token itself. A group is not a token; and {group.$root} is rejected by the schema.
      if (!tokens.has(alias)) fail(entry.label, path.split('.'), `alias {${alias}} has no target token${groupHint(tokens, alias)}`);
      if (inProgress.has(alias)) {
        const origin = /** @type {{ label: string }} */ (tokens.get(/** @type {string} */ (stack[0])));
        fail(origin.label, /** @type {string} */ (stack[0]).split('.'), `circular alias: ${[...stack, alias].join(' -> ')}`);
      }
      visit(alias, stack);
      reach = reach ?? extensionsReach.get(alias) ?? null;
    }
    stack.pop();
    inProgress.delete(path);
    extensionsReach.set(path, reach);
  };
  for (const path of tokens.keys()) visit(path, []);

  // $extensions reached through an alias are rejected at the alias, in tree order
  for (const [path, { node, label }] of tokens) {
    for (const alias of /** @type {string[]} */ (edgesOf.get(path))) {
      const reach = extensionsReach.get(alias);
      if (reach) {
        const through = reach === alias ? '' : `which resolves to "${reach}", `;
        fail(label, path.split('.'), `aliases "${alias}", ${through}which has non-empty $extensions`);
      }
    }
  }
  for (const { label, document } of entries) assertProfile(document, label);
  assertProfile(tree, 'effective tokens');
}

/** What to write instead of an alias that points at a group. @param {Map<string, unknown>} tokens @param {string} alias */
function groupHint(tokens, alias) {
  const prefix = `${alias}.`;
  const child = [...tokens.keys()].find((key) => key.startsWith(prefix) && !key.endsWith('.$root'));
  if (child) return ` (a group is not a token: reference one of its tokens, for example {${child}})`;
  if (tokens.has(`${alias}.$root`)) return ' (a group is not a token, and the schema does not allow its $root in an alias: reference another token)';
  return '';
}

/**
 * Calls back for every token (a node with `$value`) reachable through group objects and `$root`.
 * Arrays and non-objects are not entered here; assertProfile reports them.
 * @param {unknown} document
 * @param {(path: string[], node: Record<string, unknown>) => void} callback
 */
export function forEachToken(document, callback) {
  /** @param {Record<string, unknown>} node @param {string[]} path */
  const visit = (node, path) => {
    if (Object.hasOwn(node, '$value') && path.length > 0) callback(path, node);
    for (const [key, value] of Object.entries(node)) {
      if ((key === '$root' || !key.startsWith('$')) && isObject(value)) visit(value, [...path, key]);
    }
  };
  if (isObject(document)) visit(document, []);
}

/** The whole-string aliases held by a value, as dotted paths. @param {unknown} value @returns {string[]} */
export function aliasesIn(value) {
  if (typeof value === 'string') return wholeAlias.test(value) ? [value.slice(1, -1)] : [];
  if (Array.isArray(value)) return value.flatMap(aliasesIn);
  if (isObject(value)) return Object.values(value).flatMap(aliasesIn);
  return [];
}

/**
 * @param {Record<string, unknown>} node
 * @param {string[]} path
 * @param {string} label
 */
function walk(node, path, label) {
  if (Object.hasOwn(node, '$ref')) fail(label, path, 'uses $ref; only {curly} aliases are allowed');
  if (Object.hasOwn(node, '$extends')) fail(label, path, 'uses $extends; group inheritance is not supported by the profile');
  for (const key of Object.keys(node)) {
    if (key.startsWith('$') && !knownProperties.includes(key) && !(key === '$schema' && path.length === 0)) fail(label, path, `unknown property "${key}"`);
  }
  if (Object.hasOwn(node, '$extensions')) {
    const extensions = node.$extensions;
    const keys = isObject(extensions) ? Object.keys(extensions) : ['(not an object)'];
    const rejected = keys.filter((key) => !allowedExtensionKeys.includes(key));
    if (rejected.length > 0) fail(label, path, `custom $extensions are not allowed (${rejected.join(', ')})`);
  }
  if (Object.hasOwn(node, '$description')) {
    if (typeof node.$description !== 'string') fail(label, path, '$description must be a string');
    checkMetadataText(String(node.$description), '$description', path, label);
  }
  if (Object.hasOwn(node, '$deprecated')) {
    const deprecated = node.$deprecated;
    if (typeof deprecated === 'string') checkMetadataText(deprecated, '$deprecated', path, label);
    else if (typeof deprecated !== 'boolean') fail(label, path, '$deprecated must be a boolean or a string');
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === '$value') {
      scanValue(value, path, label);
    } else if (key === '$root') {
      // $root is a token inside a group: same rules as any node, and the path keeps the "$root" segment.
      if (Array.isArray(value)) fail(label, [...path, key], 'an array is not allowed where a group or token is expected');
      if (isObject(value)) walk(value, [...path, key], label);
    } else if (!key.startsWith('$')) {
      if (unsafeKeys.includes(key)) fail(label, [...path, key], 'the name is not allowed (it cannot be stored as an own property of a token tree)');
      if (hasCode(key, isUnsafe)) fail(label, [...path, JSON.stringify(key)], 'the name contains a backslash, control or separator character');
      if (Array.isArray(value)) fail(label, [...path, key], 'an array is not allowed where a group or token is expected');
      if (isObject(value)) walk(value, [...path, key], label);
    }
  }
}

/**
 * @param {string} text
 * @param {string} field
 * @param {string[]} path
 * @param {string} label
 */
function checkMetadataText(text, field, path, label) {
  if (hasCode(text, isControl)) fail(label, path, `${field} contains a control or separator character`);
  if (text.includes('*/')) fail(label, path, `${field} contains "*/"`);
  if ([...text].length > maxMetadataLength) fail(label, path, `${field} is longer than ${maxMetadataLength} characters`);
}

/**
 * Scans what a token holds in $value (string, color object, font list...) for $ref, $extends, $extensions,
 * control characters and embedded aliases.
 * @param {unknown} value
 * @param {string[]} path
 * @param {string} label
 */
function scanValue(value, path, label) {
  if (typeof value === 'string') {
    if (hasCode(value, isUnsafe)) fail(label, path, 'a string value contains a backslash, control or separator character');
    if (/[{}]/.test(value) && !wholeAlias.test(value)) fail(label, path, `an alias must be the whole value, found "${value}"`);
  } else if (Array.isArray(value)) {
    for (const item of value) scanValue(item, path, label);
  } else if (isObject(value)) {
    if (Object.hasOwn(value, '$ref')) fail(label, path, 'uses $ref; only {curly} aliases are allowed');
    if (Object.hasOwn(value, '$extends')) fail(label, path, 'uses $extends; group inheritance is not supported by the profile');
    if (Object.hasOwn(value, '$extensions')) fail(label, path, '$extensions is not allowed inside $value');
    for (const item of Object.values(value)) scanValue(item, path, label);
  }
}
