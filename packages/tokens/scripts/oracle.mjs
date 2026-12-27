// The output oracle. After Style Dictionary has formatted the artifacts, the files that are about to be
// written are compared, byte for byte, with the files that the independently resolved effective trees say
// must exist (resolve.mjs, no Style Dictionary):
//   - tokens.css:  the exact text, parsed first with a strict whole-file grammar;
//   - tokens.json: the exact text (default theme);
//   - tokens.d.ts: the exact text (default theme);
//   - a11y.css:    the exact text of src/css/a11y.css behind the header, LF only.
// Anything else fails the build naming the file, the line, and the theme and token when they are known:
// a different value, a missing or extra line, a second rule, a tab, "!important", a comment, an extra file.
// Then the CSS cascade is computed from the strictly parsed structure, for every theme alone and for every
// pair of nested themes in both orders, and the COMPLETE set of custom properties computed on the inner
// element must equal the token set of the inner theme: nothing missing, nothing extra, nothing leaking.
import { readFileSync } from 'node:fs';
import { cssName, isValidIdentifier, pascalName } from './naming.mjs';
import { CSS_WIDE_KEYWORDS } from './resolve.mjs';
import { A11Y_SOURCE, CSS_HEADER, DTS_HEADER, OUTPUT_FILES } from './outputs.mjs';

/**
 * @typedef {{ type: string | undefined; value: string; alias: string | undefined; description: string | undefined }} Resolved
 * @typedef {{ name: string; default?: boolean; selector: string; colorScheme: string; resolved: Map<string, Resolved> }} OracleTheme
 * @typedef {{ text: string; theme: string | null; token: string | null }} Line
 */

const THEME_NAME = /^[a-z][a-z0-9-]*$/;

/** @param {string} message @returns {never} */
const fail = (message) => {
  throw new Error(`output oracle: ${message}`);
};

/** The selector a theme must have; anything else is unsupported by this build. @param {OracleTheme} theme */
const selectorOf = (theme) => (theme.default ? `:root, [data-theme="${theme.name}"]` : `[data-theme="${theme.name}"]`);

/** The declared text of a token in a scope: var() for a whole-value alias, the literal otherwise. @param {Resolved} resolved */
const declaredText = (resolved) => (resolved.alias === undefined ? resolved.value : `var(--${cssName(resolved.alias)})`);

// ---------------------------------------------------------------------------------------------------------
// expected files

/**
 * @param {OracleTheme[]} themes
 * @param {Map<string, string>} layerOf layer of each token in the default theme: primitive, semantic or component
 * @param {string[]} order token paths in tree order
 * @returns {{ lines: Line[]; scopes: { theme: OracleTheme; selector: string; paths: string[]; scheme?: string }[] }}
 */
function expectedCss(themes, layerOf, order) {
  const defaultTheme = /** @type {OracleTheme} */ (themes.find((theme) => theme.default));
  const primitives = order.filter((path) => layerOf.get(path) === 'primitive');
  const semantic = order.filter((path) => layerOf.get(path) === 'semantic');
  const component = order.filter((path) => layerOf.get(path) === 'component');
  const scoped = [...semantic, ...component];
  /** @type {{ theme: OracleTheme; selector: string; paths: string[]; scheme?: string }[]} */
  const scopes = [{ theme: defaultTheme, selector: ':root', paths: primitives }];
  scopes.push({ theme: defaultTheme, selector: selectorOf(defaultTheme), paths: scoped, scheme: defaultTheme.colorScheme });
  for (const theme of themes) if (theme !== defaultTheme) scopes.push({ theme, selector: selectorOf(theme), paths: scoped, scheme: theme.colorScheme });
  /** @type {Line[]} */
  const lines = [{ text: CSS_HEADER, theme: null, token: null }];
  for (const scope of scopes) {
    if (scope.paths.length === 0) continue;
    lines.push({ text: '', theme: null, token: null }, { text: `${scope.selector} {`, theme: scope.theme.name, token: null });
    if (scope.scheme) lines.push({ text: `  color-scheme: ${scope.scheme};`, theme: scope.theme.name, token: null });
    for (const path of scope.paths) {
      const resolved = /** @type {Resolved} */ (scope.theme.resolved.get(path));
      lines.push({ text: `  --${cssName(path)}: ${declaredText(resolved)};`, theme: scope.theme.name, token: path });
    }
    lines.push({ text: '}', theme: scope.theme.name, token: null });
  }
  lines.push({ text: '', theme: null, token: null });
  return { lines, scopes };
}

/** @param {OracleTheme} theme @param {string[]} order @returns {Line[]} the lines of tokens.json, with the final newline */
function expectedJson(theme, order) {
  /** @type {Record<string, unknown>} */
  const nested = {};
  for (const path of order) {
    const parts = path.split('.');
    /** @type {Record<string, unknown>} */
    let node = nested;
    for (const part of parts.slice(0, -1)) {
      if (!Object.hasOwn(node, part)) Object.defineProperty(node, part, { value: {}, enumerable: true, writable: true, configurable: true });
      node = /** @type {Record<string, unknown>} */ (node[part]);
    }
    Object.defineProperty(node, /** @type {string} */ (parts[parts.length - 1]), { value: /** @type {Resolved} */ (theme.resolved.get(path)).value, enumerable: true, writable: true, configurable: true });
  }
  /** @type {Line[]} */
  const lines = [{ text: '{', theme: theme.name, token: null }];
  /** @param {Record<string, unknown>} node @param {string} indent @param {string[]} path */
  const emit = (node, indent, path) => {
    const keys = Object.keys(node);
    keys.forEach((key, index) => {
      const comma = index < keys.length - 1 ? ',' : '';
      const value = node[key];
      if (typeof value === 'string') lines.push({ text: `${indent}${JSON.stringify(key)}: ${JSON.stringify(value)}${comma}`, theme: theme.name, token: [...path, key].join('.') });
      else {
        lines.push({ text: `${indent}${JSON.stringify(key)}: {`, theme: theme.name, token: null });
        emit(/** @type {Record<string, unknown>} */ (value), `${indent}  `, [...path, key]);
        lines.push({ text: `${indent}}${comma}`, theme: theme.name, token: null });
      }
    });
  };
  emit(nested, '  ', []);
  lines.push({ text: '}', theme: theme.name, token: null }, { text: '', theme: null, token: null });
  return lines;
}

/** @param {OracleTheme} theme @param {string[]} order @returns {Line[]} */
function expectedDts(theme, order) {
  /** @type {Line[]} */
  const lines = DTS_HEADER.split('\n').map((text) => ({ text, theme: theme.name, token: null }));
  /** @type {Map<string, string>} */
  const seen = new Map();
  for (const path of order) {
    const name = pascalName(path);
    if (!isValidIdentifier(name)) fail(`theme "${theme.name}": token "${path}": its tokens.d.ts name ${JSON.stringify(name)} is not a valid TypeScript identifier`);
    if (seen.has(name)) fail(`theme "${theme.name}": token "${path}": its tokens.d.ts name ${name} is also the name of "${seen.get(name)}"`);
    seen.set(name, path);
    const { value, description } = /** @type {Resolved} */ (theme.resolved.get(path));
    if (description !== undefined) lines.push({ text: `/** ${description} */`, theme: theme.name, token: path });
    lines.push({ text: `export const ${name}: ${JSON.stringify(value)};`, theme: theme.name, token: path });
  }
  lines.push({ text: '', theme: theme.name, token: null });
  return lines;
}

// ---------------------------------------------------------------------------------------------------------
// comparison

/** LF only, and exactly one newline at the end. @param {string} file @param {string} text */
function assertTextShape(file, text) {
  if (text.includes('\r')) fail(`${file} contains a carriage return; only LF line endings are allowed`);
  if (!text.endsWith('\n') || text.endsWith('\n\n')) fail(`${file} must end with exactly one newline`);
}

/**
 * The expected text of a11y.css, computed here and read from the source file itself (not from what the pipeline
 * read): the header line, one empty line, then the source with LF line endings (CRLF and lone CR converted) and
 * exactly one final newline. The oracle's own normalization; any other text for the file fails the build.
 * @returns {Line[]}
 */
function expectedA11y() {
  /** @type {string} */
  let source;
  try {
    source = readFileSync(A11Y_SOURCE, 'utf8');
  } catch {
    return fail('the source of a11y.css (src/css/a11y.css) cannot be read');
  }
  const body = source.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
  return [CSS_HEADER, '', ...body.split('\n'), ''].map((text) => ({ text, theme: null, token: null }));
}

/**
 * Compares an artifact with its expected lines and throws at the first difference, naming file, line, theme
 * and token. A line that is only missing or only extra is reported as such.
 * @param {string} file
 * @param {Line[]} expected
 * @param {string} actual
 */
function compareText(file, expected, actual) {
  assertTextShape(file, actual);
  const found = actual.split('\n');
  let i = 0;
  let j = 0;
  while (i < expected.length || j < found.length) {
    const want = expected[i];
    const got = found[j];
    if (want !== undefined && got === want.text) {
      i += 1;
      j += 1;
      continue;
    }
    const subject = want ? `${want.theme ? `theme "${want.theme}": ` : ''}${want.token ? `token "${want.token}": ` : ''}` : '';
    const at = `${file} line ${j + 1}`;
    if (want === undefined) fail(`${at} is unexpected: ${JSON.stringify(got)}`);
    if (got === undefined) fail(`${subject}${at}: missing ${JSON.stringify(want.text)}`);
    if (found[j + 1] === want.text) fail(`${subject}${at} is unexpected: ${JSON.stringify(got)}`);
    if (expected[i + 1]?.text === got) fail(`${subject}${at}: missing ${JSON.stringify(want.text)}`);
    fail(`${subject}${at} is ${JSON.stringify(got)}, expected ${JSON.stringify(want.text)}`);
  }
}

// ---------------------------------------------------------------------------------------------------------
// strict grammar of tokens.css

const SELECTOR_ITEM = String.raw`(?::root|\[data-theme="[a-z][a-z0-9-]*"\])`;
const RE_SELECTOR = new RegExp(String.raw`^(${SELECTOR_ITEM}(?:, ${SELECTOR_ITEM})*) \{$`);
const RE_SCHEME = /^ {2}color-scheme: (dark|light);$/;
// the value: no leading or trailing whitespace, no tab, no double space, none of ; { } !
const RE_DECLARATION = /^ {2}(--[\p{L}\p{N}_-]+): ((?!.* {2})[^\s;{}!](?:[^\t\r\n;{}!]*[^\s;{}!])?);$/u;

/**
 * Parses the whole of tokens.css with the grammar of exactly what the formatter emits: the header line, then
 * blocks, each preceded by one empty line: `selector {`, an optional `  color-scheme: dark|light;`, declarations
 * `  --name: value;`, and `}`. Every other byte is an error naming the line: a comment, a tab, "!important", an
 * at-rule, a second rule on one line, a selector that is not :root or [data-theme="x"], or a second block with
 * the same selector.
 * @param {string} css
 * @returns {{ selectors: string[]; declarations: [string, string][] }[]}
 */
export function parseCss(css) {
  const lines = css.split('\n');
  const error = (/** @type {number} */ index, /** @type {string} */ why) => fail(`tokens.css line ${index + 1} is outside the grammar (${why}): ${JSON.stringify(lines[index])}`);
  if (lines[0] !== CSS_HEADER) error(0, 'the first line must be the generated-file header');
  /** @type {{ selectors: string[]; declarations: [string, string][] }[]} */
  const blocks = [];
  /** @type {Set<string>} */
  const selectorLines = new Set();
  let i = 1;
  while (i < lines.length - 1) {
    if (lines[i] !== '') error(i, 'a block must be preceded by one empty line');
    i += 1;
    const match = RE_SELECTOR.exec(lines[i] ?? '');
    if (!match) return error(i, 'expected a selector line, `:root {` or `[data-theme="name"] {`');
    const selector = /** @type {string} */ (match[1]);
    if (selectorLines.has(selector)) error(i, 'a second block for the same selector');
    selectorLines.add(selector);
    /** @type {[string, string][]} */
    const declarations = [];
    i += 1;
    if (RE_SCHEME.test(lines[i] ?? '')) i += 1;
    while (i < lines.length - 1 && lines[i] !== '}') {
      const declaration = RE_DECLARATION.exec(lines[i] ?? '');
      if (!declaration || /\/\*|\*\//.test(/** @type {string} */ (declaration[2]))) error(i, 'expected `  --name: value;`');
      if (CSS_WIDE_KEYWORDS.has(/** @type {string} */ (declaration?.[2]).toLowerCase())) error(i, 'a CSS-wide keyword is not a value');
      declarations.push([/** @type {string} */ (declaration?.[1]), /** @type {string} */ (declaration?.[2])]);
      i += 1;
    }
    if (lines[i] !== '}') error(i, 'a block must end with `}`');
    i += 1;
    blocks.push({ selectors: selector.split(', '), declarations });
  }
  if (lines[i] !== '' || i !== lines.length - 1) error(Math.min(i, lines.length - 1), 'the file must end with `}` and one newline');
  return blocks;
}

// ---------------------------------------------------------------------------------------------------------
// cascade

/**
 * The computed custom properties of the last element of a chain of nested elements. chain[0] is the root
 * element (the theme name it carries, or null); the others are descendants carrying that theme. Custom
 * properties inherit; a var() is resolved on the element that declares it, with the values visible there;
 * all selectors have the same specificity, so the later block wins.
 * @param {ReturnType<typeof parseCss>} blocks
 * @param {(string | null)[]} chain
 * @returns {Record<string, string>}
 */
function computeChain(blocks, chain) {
  /** @type {Record<string, string>} */
  let inherited = {};
  chain.forEach((theme, index) => {
    /** @type {Record<string, string>} */
    const own = {};
    for (const block of blocks) {
      const matches = block.selectors.some((selector) => (selector === ':root' ? index === 0 : theme !== null && selector === `[data-theme="${theme}"]`));
      if (matches) for (const [key, value] of block.declarations) own[key] = value;
    }
    const visible = { ...inherited, ...own };
    /** @type {Record<string, string>} */
    const resolved = {};
    for (const [key, value] of Object.entries(own)) {
      let current = value;
      /** @type {Set<string>} */
      const seen = new Set([key]);
      while (current.startsWith('var(') && current.endsWith(')')) {
        const name = current.slice(4, -1);
        if (seen.has(name)) {
          current = '(cycle)';
          break;
        }
        seen.add(name);
        current = visible[name] ?? '(unset)';
      }
      resolved[key] = current;
    }
    inherited = { ...inherited, ...resolved };
  });
  return inherited;
}

// ---------------------------------------------------------------------------------------------------------

/**
 * @param {{ themes: OracleTheme[]; layerOf: Map<string, string>; order: string[]; files: Record<string, string> }} input
 *   `layerOf` and `order` describe the default theme: the layer of each token path and the tree order.
 * @throws when an artifact differs from what the effective trees say, or an output file is unexpected or missing
 */
export function verifyOutputs({ themes, layerOf, order, files }) {
  const defaultTheme = themes.find((theme) => theme.default);
  if (!defaultTheme) return fail('there is no default theme');

  // the set of files
  for (const name of Object.keys(files)) if (!OUTPUT_FILES.includes(name)) fail(`unexpected output file "${name}"; only ${OUTPUT_FILES.join(', ')} may be published`);
  for (const name of OUTPUT_FILES) if (typeof files[name] !== 'string') fail(`${name} was not produced`);

  // the themes: names, selectors, and the same token set as the default theme, so nothing can leak between scopes
  /** @type {Set<string>} */
  const names = new Set();
  for (const theme of themes) {
    if (!THEME_NAME.test(theme.name) || names.has(theme.name)) fail(`theme "${theme.name}": the name must be unique and match ${THEME_NAME}`);
    names.add(theme.name);
    if (theme.selector !== selectorOf(theme)) fail(`theme "${theme.name}": the selector ${JSON.stringify(theme.selector)} is unsupported by this build; use ${JSON.stringify(selectorOf(theme))}`);
    for (const path of defaultTheme.resolved.keys()) if (!theme.resolved.has(path)) fail(`theme "${theme.name}": token "${path}": missing from the theme`);
    for (const path of theme.resolved.keys()) if (!defaultTheme.resolved.has(path)) fail(`theme "${theme.name}": token "${path}": is not a token of the default theme; a theme overrides tokens, it does not add them`);
  }

  // tokens.css: strict grammar, then the exact text, then the cascade
  for (const name of OUTPUT_FILES) assertTextShape(name, /** @type {string} */ (files[name]));
  const css = /** @type {string} */ (files['tokens.css']);
  const blocks = parseCss(css);
  const { lines: cssLines, scopes } = expectedCss(themes, layerOf, order);
  compareText('tokens.css', cssLines, css);

  // tokens.json and tokens.d.ts: the exact text
  compareText('tokens.json', expectedJson(defaultTheme, order), /** @type {string} */ (files['tokens.json']));
  compareText('tokens.d.ts', expectedDts(defaultTheme, order), /** @type {string} */ (files['tokens.d.ts']));

  // a11y.css: the exact text of its source file behind the header
  compareText('a11y.css', expectedA11y(), /** @type {string} */ (files['a11y.css']));

  // the cascade: for the complete computed set of an element of theme I, whatever its ancestors are
  const primitives = scopes[0];
  /** @param {OracleTheme} theme @returns {Map<string, { token: string; value: string }>} */
  const expectedSet = (theme) => {
    /** @type {Map<string, { token: string; value: string }>} */
    const set = new Map();
    for (const path of /** @type {NonNullable<typeof primitives>} */ (primitives).paths) set.set(`--${cssName(path)}`, { token: path, value: /** @type {Resolved} */ (defaultTheme.resolved.get(path)).value });
    for (const path of order) if (layerOf.get(path) !== 'primitive') set.set(`--${cssName(path)}`, { token: path, value: /** @type {Resolved} */ (theme.resolved.get(path)).value });
    return set;
  };
  /** @type {{ chain: (string | null)[]; inner: OracleTheme }[]} */
  const chains = [{ chain: [null], inner: defaultTheme }];
  for (const inner of themes) {
    chains.push({ chain: [inner.name], inner }, { chain: [null, inner.name], inner });
    for (const outer of themes) chains.push({ chain: [outer.name, inner.name], inner }, { chain: [null, outer.name, inner.name], inner });
  }
  for (const { chain, inner } of chains) {
    const computed = computeChain(blocks, chain);
    const expected = expectedSet(inner);
    const where = chain.map((theme) => theme ?? 'unthemed').join(' > ');
    for (const [name, { token, value }] of expected) {
      const actual = computed[name];
      if (actual !== value) fail(`theme "${inner.name}": token "${token}": tokens.css computes ${actual === undefined ? 'nothing' : JSON.stringify(actual)} on a ${where} element, expected ${JSON.stringify(value)}`);
    }
    for (const name of Object.keys(computed)) if (!expected.has(name)) fail(`theme "${inner.name}": tokens.css defines ${name} on a ${where} element, which is not a token of the theme`);
  }
}
