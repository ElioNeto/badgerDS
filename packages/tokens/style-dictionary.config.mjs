// Style Dictionary configuration of the tokens build (5.8.1, DTCG 2025.10 profile; ADR-0001).
// Adapted from spike/dtcg-rehearsal/build.ts.
//
// Layers: primitive (raw values), semantic (what a value is for; aliases to primitives), component
// (aliases to semantic). The CSS keeps the references between layers as var(--token), so a theme only has
// to override the semantic layer.
//
// Themes: `themes` lists the scopes. The default theme (dark) emits primitives in :root and, in the theme
// selector, the semantic and component layers (component aliases are var() references, so they follow the
// theme in whichever scope they are declared). Any other theme is an override: it emits ONLY the semantic
// tokens of its own semantic file plus the component aliases again, inside its own selector. Adding a light
// theme is one entry:
//   { name: 'light', selector: '[data-theme="light"]', colorScheme: 'light',
//     files: { primitive: 'primitive.json', semantic: 'semantic.light.json' } }
// plus that semantic file; nothing else changes. dist/tokens.json and dist/tokens.d.ts describe the
// default theme.
import { posix, sep } from 'node:path';
import StyleDictionary from 'style-dictionary';
import { createPropertyFormatter } from 'style-dictionary/utils';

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
 * three outputs. Frozen: the build also takes its own copy before it runs any callback.
 */
export const valueTransforms = Object.freeze((StyleDictionary.hooks.transformGroups.css ?? []).filter((t) => !t.startsWith('attribute/') && !t.startsWith('name/')));

/** @param {string} path */
export const toPosix = (path) => path.split(sep).join(posix.sep);

/**
 * @typedef {{ selector: string; colorScheme?: string; include: string[] }} Block
 * A scope: its selector, an optional color-scheme, and the dotted paths of the tokens declared in it, in order.
 */

/** Registers the CSS format. buildTokens calls it again at the start of every build, so a replaced format never leaks into the next one. */
export function registerFormats() {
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
}

registerFormats();

/**
 * The Style Dictionary configuration of one theme.
 * @param {{ tokens: import('style-dictionary/types').DesignTokens; blocks: Block[]; outputs?: boolean; buildPath: string; transforms: readonly string[] }} options
 * `tokens`: the validated effective token tree, given in memory (Style Dictionary never reads the source paths).
 * `transforms`: the value transforms, captured by the caller before any callback ran. `outputs`: also
 * configure the JSON and TypeScript platforms (the default theme only).
 */
export function createConfig({ tokens, blocks, outputs = false, buildPath, transforms }) {
  const base = { buildPath, log: { verbosity: /** @type {'silent'} */ ('silent') } };
  const value = [...transforms];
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
            // Same value transforms as the other outputs; only the name transform differs. Native declarations with literal types.
            ts: {
              ...base,
              transforms: ['attribute/cti', 'name/pascal', ...value],
              files: [{ destination: 'tokens.d.ts', format: 'typescript/es6-declarations', options: { outputStringLiterals: true } }],
            },
          }
        : {}),
    },
  };
}
