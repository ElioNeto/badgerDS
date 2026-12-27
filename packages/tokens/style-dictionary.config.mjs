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

/** Value transforms of the css transform group (everything except attribute and name transforms), shared by all three outputs. */
export const valueTransforms = (StyleDictionary.hooks.transformGroups.css ?? []).filter((t) => !t.startsWith('attribute/') && !t.startsWith('name/'));

/** @param {string} path */
export const toPosix = (path) => path.split(sep).join(posix.sep);

StyleDictionary.registerFormat({
  name: 'badgerds/css-scopes',
  format: ({ dictionary, options }) => {
    /** @type {{ layers: string[]; selector: string; colorScheme?: string }[]} */
    const blocks = options.blocks;
    const formatProperty = createPropertyFormatter({
      dictionary,
      format: 'css',
      usesDtcg: true,
      outputReferences: true,
      // Comments are never emitted: $description stays in the source and the docs.
      formatting: { commentStyle: 'none' },
    });
    /** @type {Record<string, string>} */
    const layerByPath = options.layerByPath;
    return blocks
      .map((block) => {
        // layer by layer, in the order the block lists them
        const lines = block.layers.flatMap((layer) => dictionary.allTokens.filter((token) => layerByPath[token.path.join('.')] === layer).map(formatProperty));
        if (lines.length === 0) return '';
        const scheme = block.colorScheme ? [`  color-scheme: ${block.colorScheme};`] : [];
        return `${block.selector} {\n${[...scheme, ...lines].join('\n')}\n}`;
      })
      .filter((text) => text !== '')
      .join('\n\n');
  },
});

/**
 * The Style Dictionary configuration of one theme.
 * @param {{ tokens: import('style-dictionary/types').DesignTokens; layerByPath: Record<string, string>; blocks: { layers: string[]; selector: string; colorScheme?: string }[]; outputs?: boolean; buildPath: string }} options
 * `tokens`: the validated, merged token tree, given in memory (Style Dictionary never reads the source paths).
 * `layerByPath`: the layer of each token, by dotted path. `outputs`: also configure the JSON and
 * TypeScript platforms (the default theme only).
 */
export function createConfig({ tokens, layerByPath, blocks, outputs = false, buildPath }) {
  const base = { buildPath, log: { verbosity: /** @type {'silent'} */ ('silent') } };
  return {
    usesDtcg: true,
    tokens,
    // Silent: the build prints nothing. A broken alias is reported by the profile gate (profile.mjs), by token name.
    log: { verbosity: /** @type {'silent'} */ ('silent') },
    platforms: {
      css: {
        ...base,
        transforms: ['attribute/cti', 'name/kebab', ...valueTransforms],
        files: [{ destination: 'tokens.css', format: 'badgerds/css-scopes', options: { blocks, layerByPath } }],
      },
      ...(outputs
        ? {
            json: {
              ...base,
              transforms: ['attribute/cti', 'name/kebab', ...valueTransforms],
              files: [{ destination: 'tokens.json', format: 'json/nested' }],
            },
            // Same value transforms as the other outputs; only the name transform differs. Native declarations with literal types.
            ts: {
              ...base,
              transforms: ['attribute/cti', 'name/pascal', ...valueTransforms],
              files: [{ destination: 'tokens.d.ts', format: 'typescript/es6-declarations', options: { outputStringLiterals: true } }],
            },
          }
        : {}),
    },
  };
}
