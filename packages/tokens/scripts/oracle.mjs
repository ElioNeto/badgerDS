// The output oracle. After Style Dictionary has formatted the artifacts, every token of every theme is
// resolved again from the effective tree by the independent resolver (resolve.mjs, no Style Dictionary) and
// the emitted files must say exactly the same:
//   - tokens.json (default theme): the same set of tokens, each with the resolved text;
//   - tokens.d.ts (default theme): the same set of constants, each with the resolved text;
//   - tokens.css: no declaration for a name that is not a token, and, for every theme, the value that a CSS
//     cascade computes for each token equals the resolved value. The cascade is modelled for the root
//     element carrying a theme, for a themed descendant of an unthemed root, and for every pair of nested
//     themes in both orders, so redeclarations in theme scopes and inheritance across scopes are checked.
// Any difference throws an error naming the theme and the token; the build writes nothing.

/**
 * @typedef {{ name: string; default?: boolean; selector: string; resolved: Map<string, { type: string | undefined; value: string }> }} OracleTheme
 */

/** The custom property name Style Dictionary derives from a token path (name/kebab; a $root token takes the name of its group). @param {string} path */
export const cssName = (path) =>
  path
    .split('.')
    .filter((segment) => segment !== '$root')
    .map((segment) => segment.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase())
    .join('-');

/** The constant name of the d.ts output (name/pascal). @param {string} path */
export const pascalName = (path) =>
  path
    .split('.')
    .filter((segment) => segment !== '$root')
    .flatMap((segment) => segment.split(/[^A-Za-z0-9]+|(?<=[a-z])(?=[A-Z])|(?<=[A-Za-z])(?=\d)|(?<=\d)(?=[A-Za-z])/))
    .filter((word) => word !== '')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('');

/** @param {string} theme @param {string} token @param {string} message @returns {never} */
const fail = (theme, token, message) => {
  throw new Error(`output oracle: theme "${theme}": token "${token}": ${message}`);
};

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Flattens the nested tokens.json into dotted paths. @param {unknown} node @param {string[]} path @param {Map<string, unknown>} into */
function flatten(node, path, into) {
  if (isObject(node)) for (const [key, value] of Object.entries(node)) flatten(value, [...path, key], into);
  else into.set(path.join('.'), node);
}

/** @param {string} css @returns {{ selectors: string[]; declarations: [string, string][] }[]} */
export function parseBlocks(css) {
  /** @type {{ selectors: string[]; declarations: [string, string][] }[]} */
  const blocks = [];
  for (const part of css.split('\n\n')) {
    const match = /^(.+) \{\n([\s\S]*)\n\}$/.exec(part.trim());
    if (!match) continue;
    /** @type {[string, string][]} */
    const declarations = [];
    for (const line of /** @type {string} */ (match[2]).split('\n')) {
      const declaration = /^ {2}(--[\w-]+): (.+);$/.exec(line);
      if (declaration) declarations.push([/** @type {string} */ (declaration[1]), /** @type {string} */ (declaration[2])]);
    }
    blocks.push({ selectors: /** @type {string} */ (match[1]).split(', '), declarations });
  }
  return blocks;
}

/**
 * The computed custom properties on the last element of a chain of nested elements. chain[0] is the root
 * element (the theme name it carries, or null); the others are descendants carrying that theme.
 * Custom properties inherit; a var() is resolved on the element that declares it; equal specificity, so the
 * later block wins.
 * @param {ReturnType<typeof parseBlocks>} blocks
 * @param {(string | null)[]} chain
 * @param {Map<string, string>} selectorToTheme `[data-theme="x"]` selector text -> theme name
 * @returns {Record<string, string>}
 */
function computeChain(blocks, chain, selectorToTheme) {
  /** @type {Record<string, string>} */
  let inherited = {};
  chain.forEach((theme, index) => {
    /** @type {Record<string, string>} */
    const own = {};
    for (const block of blocks) {
      const matches = block.selectors.some((selector) => (selector === ':root' ? index === 0 : theme !== null && selectorToTheme.get(selector) === theme));
      if (matches) for (const [key, value] of block.declarations) own[key] = value;
    }
    const visible = { ...inherited, ...own };
    /** @type {Record<string, string>} */
    const resolved = {};
    for (const [key, value] of Object.entries(own)) {
      let current = value;
      for (let guard = 0; guard < 50 && current.startsWith('var('); guard += 1) current = visible[current.slice(4, -1)] ?? '(unset)';
      resolved[key] = current;
    }
    inherited = { ...inherited, ...resolved };
  });
  return inherited;
}

/**
 * @param {{ themes: OracleTheme[]; files: Record<string, string> }} input
 * @throws when an emitted artifact differs from the independently resolved tokens
 */
export function verifyOutputs({ themes, files }) {
  const defaultTheme = themes.find((theme) => theme.default) ?? themes[0];
  if (!defaultTheme) throw new Error('output oracle: no theme');
  for (const name of ['tokens.css', 'tokens.json', 'tokens.d.ts']) if (typeof files[name] !== 'string') throw new Error(`output oracle: ${name} was not produced`);

  // tokens.json: same tokens, same text
  /** @type {Map<string, unknown>} */
  const actualJson = new Map();
  try {
    flatten(JSON.parse(/** @type {string} */ (files['tokens.json'])), [], actualJson);
  } catch (error) {
    throw new Error(`output oracle: tokens.json is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  for (const [path, { value }] of defaultTheme.resolved) {
    if (!actualJson.has(path)) fail(defaultTheme.name, path, 'missing from tokens.json');
    if (actualJson.get(path) !== value) fail(defaultTheme.name, path, `tokens.json has ${JSON.stringify(actualJson.get(path))}, expected ${JSON.stringify(value)}`);
  }
  for (const path of actualJson.keys()) if (!defaultTheme.resolved.has(path)) fail(defaultTheme.name, path, 'unexpected key in tokens.json');

  // tokens.d.ts: same constants, same text
  /** @type {Map<string, string>} */
  const constants = new Map();
  for (const line of /** @type {string} */ (files['tokens.d.ts']).split('\n')) {
    const match = /^export const (\w+)\s*:\s*("(?:[^"\\]|\\.)*");$/.exec(line);
    if (match) constants.set(/** @type {string} */ (match[1]), JSON.parse(/** @type {string} */ (match[2])));
  }
  /** @type {Map<string, string>} */
  const byConstant = new Map();
  for (const [path, { value }] of defaultTheme.resolved) {
    const name = pascalName(path);
    if (byConstant.has(name)) fail(defaultTheme.name, path, `its tokens.d.ts name ${name} is also the name of "${byConstant.get(name)}"`);
    byConstant.set(name, path);
    if (!constants.has(name)) fail(defaultTheme.name, path, `missing from tokens.d.ts (${name})`);
    if (constants.get(name) !== value) fail(defaultTheme.name, path, `tokens.d.ts has ${JSON.stringify(constants.get(name))}, expected ${JSON.stringify(value)}`);
  }
  for (const name of constants.keys()) if (!byConstant.has(name)) fail(defaultTheme.name, name, `unexpected constant in tokens.d.ts`);

  // tokens.css: known names only, then the computed value of every token in every nesting of themes
  const blocks = parseBlocks(/** @type {string} */ (files['tokens.css']));
  /** @type {Map<string, string>} */
  const selectorToTheme = new Map();
  for (const theme of themes) {
    for (const selector of theme.selector.split(', ')) if (selector !== ':root') selectorToTheme.set(selector, theme.name);
  }
  for (const block of blocks) {
    for (const selector of block.selectors) {
      if (selector !== ':root' && !selectorToTheme.has(selector)) throw new Error(`output oracle: tokens.css has a scope "${selector}" that belongs to no theme`);
    }
  }
  for (const theme of themes) {
    for (const selector of theme.selector.split(', ')) {
      if (selector !== ':root' && selector !== `[data-theme="${theme.name}"]`) throw new Error(`output oracle: theme "${theme.name}": the selector "${selector}" cannot be modelled; use [data-theme="${theme.name}"]`);
    }
  }
  /** @type {Set<string>} */
  const names = new Set();
  for (const theme of themes) {
    /** @type {Map<string, string>} */
    const seen = new Map();
    for (const path of theme.resolved.keys()) {
      const name = cssName(path);
      if (seen.has(name)) fail(theme.name, path, `its custom property --${name} is also the name of "${seen.get(name)}"`);
      seen.set(name, path);
      names.add(name);
    }
  }
  for (const block of blocks) {
    for (const [name] of block.declarations) if (!names.has(name.slice(2))) throw new Error(`output oracle: tokens.css has an unexpected declaration ${name} in ${block.selectors.join(', ')}`);
  }
  /** @type {(string | null)[][]} */
  const chains = [];
  for (const inner of themes) {
    chains.push([inner.name], [null, inner.name]);
    for (const outer of themes) chains.push([outer.name, inner.name], [null, outer.name, inner.name]);
  }
  for (const chain of chains) {
    const inner = themes.find((theme) => theme.name === chain[chain.length - 1]);
    if (!inner) continue;
    const computed = computeChain(blocks, chain, selectorToTheme);
    for (const [path, { value }] of inner.resolved) {
      const actual = computed[`--${cssName(path)}`];
      if (actual !== value) {
        const where = chain.map((theme) => theme ?? 'unthemed').join(' > ');
        fail(inner.name, path, `tokens.css computes ${actual === undefined ? 'nothing' : JSON.stringify(actual)} on a ${where} element, expected ${JSON.stringify(value)}`);
      }
    }
  }
}
