// Style Dictionary configuration of the tokens build (5.8.1, DTCG 2025.10 profile; ADR-0001).
// Adapted from spike/dtcg-rehearsal/build.ts.
//
// Layers: primitive (raw values), semantic (what a value is for; aliases to primitives), component
// (aliases to semantic). The CSS keeps the references between layers as var(--token).
//
// Themes: `themes` lists the scopes. The default theme (dark) emits the primitives in :root and, in its scope
// (:root, [data-theme="dark"]), ALL semantic and component custom properties. Every other theme is an
// override and its scope redeclares the FULL set of semantic and component custom properties, resolved
// against that theme, so any theme can be nested in any other and nothing is inherited from an ancestor
// theme by accident. Adding a light theme is one entry:
//   { name: 'light', selector: '[data-theme="light"]', colorScheme: 'light',
//     files: { primitive: 'primitive.json', semantic: 'semantic.light.json' } }
// plus that semantic file, which overrides existing semantic or component tokens (it cannot add tokens).
// dist/tokens.json and dist/tokens.d.ts describe the default theme. Deliberate scope limits of this build:
// selectors other than :root and [data-theme="name"], and a primitive file of its own per theme, are not
// supported and are rejected with an explicit error.
import { posix, sep } from 'node:path';
import StyleDictionary from 'style-dictionary';
import { createPropertyFormatter } from 'style-dictionary/utils';
import { pascalName } from './scripts/naming.mjs';
import { DTS_HEADER } from './scripts/outputs.mjs';

/**
 * @typedef {'primitive' | 'semantic' | 'component'} Layer
 * @typedef {{ name: string; default?: boolean; selector: string; colorScheme: 'dark' | 'light'; files: Partial<Record<Layer, string>> }} Theme
 */

/** @type {readonly Layer[]} */
export const layers = ['primitive', 'semantic', 'component'];

/** @type {Theme[]} */
export const defaultThemes = [
  {
    name: 'dark',
    default: true,
    selector: ':root, [data-theme="dark"]',
    colorScheme: 'dark',
    files: { primitive: 'primitive.json', semantic: 'semantic.json', component: 'component.json' },
  },
];

/**
 * Value transforms of the css transform group (everything except attribute and name transforms), shared by all
 * three outputs. Frozen: the build also takes its own copy before it runs anything else.
 */
export const valueTransforms = Object.freeze((StyleDictionary.hooks.transformGroups.css ?? []).filter((t) => !t.startsWith('attribute/') && !t.startsWith('name/')));

/** @param {string} path */
export const toPosix = (path) => path.split(sep).join(posix.sep);

/**
 * @typedef {{ selector: string; colorScheme?: string; include: string[] }} Block
 * A scope: its selector, an optional color-scheme, and the dotted paths of the tokens declared in it, in order.
 */

/**
 * Registers what the build adds to Style Dictionary: the CSS format, the d.ts format and the number transform.
 * buildTokens calls it again at the start of every build, so a replacement made elsewhere never leaks into it.
 */
export function registerHooks() {
  StyleDictionary.registerFormat({
    name: 'badgerds/css-scopes',
    format: ({ dictionary, options }) => {
      /** @type {Block[]} */
      const blocks = options.blocks;
      const formatProperty = createPropertyFormatter({
        dictionary,
        format: 'css',
        usesDtcg: true,
        outputReferences: true,
        // Comments are never emitted: $description stays in the source and the docs.
        formatting: { commentStyle: 'none' },
      });
      /** @type {Map<string, (typeof dictionary.allTokens)[number]>} */
      const byPath = new Map(dictionary.allTokens.map((token) => [token.path.join('.'), token]));
      return blocks
        .map((block) => {
          const lines = block.include.map((path) => {
            const token = byPath.get(path);
            if (!token) throw new Error(`scope ${block.selector}: token "${path}" is not in the dictionary`);
            return formatProperty(token);
          });
          if (lines.length === 0) return '';
          const scheme = block.colorScheme ? [`  color-scheme: ${block.colorScheme};`] : [];
          return `${block.selector} {\n${[...scheme, ...lines].join('\n')}\n}`;
        })
        .filter((text) => text !== '')
        .join('\n\n');
    },
  });

  // One constant per token (after its $description, as a one-line comment) with the value as a string literal,
  // escaped as a TypeScript string. (The native
  // formatter only escapes double quotes, which turns a backslash in a font name into another character.)
  StyleDictionary.registerFormat({
    name: 'badgerds/dts',
    format: ({ dictionary }) =>
      `${DTS_HEADER}\n${dictionary.allTokens
        .map((token) => `${typeof token.$description === 'string' ? `/** ${token.$description} */\n` : ''}export const ${pascalName(token.path.join('.'))}: ${JSON.stringify(String(token.$value))};`)
        .join('\n')}`,
  });

  // Every emitted value is a string: a number token is written as its text in tokens.json and tokens.d.ts too.
  StyleDictionary.registerTransform({
    name: 'badgerds/number-string',
    type: 'value',
    transitive: true,
    filter: (token) => typeof token.$value === 'number',
    transform: (token) => String(token.$value),
  });
}

registerHooks();

/**
 * The Style Dictionary configuration of one theme.
 * @param {{ tokens: import('style-dictionary/types').DesignTokens; blocks: Block[]; outputs?: boolean; buildPath: string; transforms: readonly string[] }} options
 * `tokens`: the validated effective token tree, given in memory (Style Dictionary never reads the source paths).
 * `transforms`: the value transforms, captured by the caller before anything else ran. `outputs`: also
 * configure the JSON and TypeScript platforms (the default theme only).
 */
export function createConfig({ tokens, blocks, outputs = false, buildPath, transforms }) {
  const base = { buildPath, log: { verbosity: /** @type {'silent'} */ ('silent') } };
  const value = [...transforms, 'badgerds/number-string'];
  return {
    usesDtcg: true,
    tokens,
    // Silent: the build prints nothing. A broken alias is reported by the profile gate (profile.mjs), by token name.
    log: { verbosity: /** @type {'silent'} */ ('silent') },
    platforms: {
      css: {
        ...base,
        transforms: ['attribute/cti', 'name/kebab', ...value],
        files: [{ destination: 'tokens.css', format: 'badgerds/css-scopes', options: { blocks } }],
      },
      ...(outputs
        ? {
            json: {
              ...base,
              transforms: ['attribute/cti', 'name/kebab', ...value],
              files: [{ destination: 'tokens.json', format: 'json/nested' }],
            },
            ts: {
              ...base,
              transforms: ['attribute/cti', ...value],
              files: [{ destination: 'tokens.d.ts', format: 'badgerds/dts' }],
            },
          }
        : {}),
    },
  };
}
