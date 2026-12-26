// Rehearsal of the tokens build: DTCG 2025.10 token files -> CSS custom properties, JSON and
// TypeScript declarations, with the pinned Style Dictionary. Run `node build.ts` to write ./dist.
import { readFileSync } from 'node:fs';
import { dirname, join, posix, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import StyleDictionary from 'style-dictionary';
import type { DesignTokens } from 'style-dictionary/types';
import { assertProfile } from './profile.ts';
import { validateTokenDocument } from './validate.ts';

const here = dirname(fileURLToPath(import.meta.url));
const posixPath = (path: string) => path.split(sep).join(posix.sep);

export const defaultSource = ['tokens/primitive.json', 'tokens/semantic.json', 'tokens/component.json'];

/** Value transforms of the css transform group (everything except attribute and name transforms), shared by all three outputs. */
export const valueTransforms: string[] = (StyleDictionary.hooks.transformGroups.css ?? []).filter((t: string) => !t.startsWith('attribute/') && !t.startsWith('name/'));

export type FlatToken = { path: string[]; $value: unknown; original: { $value: unknown }; filePath: string };

export interface BuildOptions {
  /** Token files, relative to the package directory. Ignored when `tokens` is given. */
  source?: string[];
  /** Inline token tree (used by the failure tests). */
  tokens?: DesignTokens;
  /** Output directory: absolute, or relative to the package directory. Defaults to ./dist. */
  outDir?: string;
}

/** The format gate that runs before every build: 2025.10 schema (format), then the profile rules. */
function validateInput(label: string, document: unknown): void {
  const errors = validateTokenDocument(document);
  if (errors.length > 0) throw new Error(`${label} is not valid DTCG 2025.10:\n${errors.join('\n')}`);
  assertProfile(document, label);
}

/**
 * Validates the input (schema, then profile), then builds the three outputs and returns the resolved
 * flat tokens. A profile violation or an invalid document rejects before Style Dictionary runs and
 * before anything is written. A broken alias rejects with a message naming the token.
 */
export async function buildTokens(options: BuildOptions = {}): Promise<FlatToken[]> {
  const files = options.source ?? defaultSource;
  if (options.tokens) validateInput('inline tokens', options.tokens);
  else for (const file of files) validateInput(file, JSON.parse(readFileSync(join(here, file), 'utf8')));

  const buildPath = `${posixPath(resolve(here, options.outDir ?? 'dist'))}/`;
  const sd = new StyleDictionary({
    usesDtcg: true,
    ...(options.tokens ? { tokens: options.tokens } : { source: files.map((file) => posixPath(join(here, file))) }),
    // Verbose is required: the default message says "(1) could not be found" without naming the token.
    log: { verbosity: 'verbose' },
    platforms: {
      css: { transforms: ['attribute/cti', 'name/kebab', ...valueTransforms], buildPath, files: [{ destination: 'tokens.css', format: 'css/variables' }] },
      json: { transforms: ['attribute/cti', 'name/kebab', ...valueTransforms], buildPath, files: [{ destination: 'tokens.json', format: 'json/nested' }] },
      // Same value transforms as the other outputs; only the name transform differs. Native declarations with literal types.
      ts: {
        transforms: ['attribute/cti', 'name/pascal', ...valueTransforms],
        buildPath,
        files: [{ destination: 'tokens.d.ts', format: 'typescript/es6-declarations', options: { outputStringLiterals: true } }],
      },
    },
  });
  await sd.buildAllPlatforms();
  const { allTokens } = await sd.getPlatformTokens('css');
  return allTokens as unknown as FlatToken[];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildTokens();
  console.log('tokens built in ./dist');
}
