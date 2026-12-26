// Rehearsal of the tokens build: DTCG 2025.10 token files -> CSS custom properties, JSON and
// TypeScript declarations, with the pinned Style Dictionary. Run `node build.ts` to write ./dist.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, posix, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import StyleDictionary from 'style-dictionary';
import type { DesignTokens } from 'style-dictionary/types';
import { validateTokenDocument } from './validate.ts';

const here = dirname(fileURLToPath(import.meta.url));
const posixPath = (path: string) => path.split(sep).join(posix.sep);

export const defaultSource = ['tokens/primitive.json', 'tokens/semantic.json', 'tokens/component.json'];

type FlatToken = { path: string[]; $value: unknown; original: { $value: unknown }; filePath: string };

// Style Dictionary has no built-in declaration format that carries values, so this format writes
// one `export declare const Name: "value";` per token (literal types), named in PascalCase from the path.
StyleDictionary.registerFormat({
  name: 'rehearsal/ts-literal-declarations',
  format: ({ dictionary }) => {
    const lines = (dictionary.allTokens as FlatToken[]).map((token) => {
      const name = token.path.map((part) => part.replace(/(^|-)(\w)/g, (_m, _s, c: string) => c.toUpperCase())).join('');
      return `export declare const ${name}: ${JSON.stringify(String(token.$value))};`;
    });
    return `// Do not edit directly, this file was auto-generated.\n\n${lines.join('\n')}\n`;
  },
});

export interface BuildOptions {
  /** Token files, relative to the package directory. Ignored when `tokens` is given. */
  source?: string[];
  /** Inline token tree (used by the failure tests). */
  tokens?: DesignTokens;
  /** Output directory, relative to the package directory. */
  outDir?: string;
}

/** Builds the three outputs and returns the resolved flat tokens. Rejects with a message naming the token on a broken alias. */
export async function buildTokens(options: BuildOptions = {}): Promise<FlatToken[]> {
  const outDir = options.outDir ?? 'dist';
  const buildPath = `${posixPath(join(here, outDir))}/`;
  const sd = new StyleDictionary({
    usesDtcg: true,
    ...(options.tokens ? { tokens: options.tokens } : { source: (options.source ?? defaultSource).map((file) => posixPath(join(here, file))) }),
    // Verbose is required: the default message says "(1) could not be found" without naming the token.
    log: { verbosity: 'verbose' },
    platforms: {
      css: { transformGroup: 'css', buildPath, files: [{ destination: 'tokens.css', format: 'css/variables' }] },
      json: { transformGroup: 'css', buildPath, files: [{ destination: 'tokens.json', format: 'json/nested' }] },
      ts: { transformGroup: 'css', buildPath, files: [{ destination: 'tokens.d.ts', format: 'rehearsal/ts-literal-declarations' }] },
    },
  });
  await sd.buildAllPlatforms();
  const { allTokens } = await sd.getPlatformTokens('css');
  return allTokens as unknown as FlatToken[];
}

/** Validates every token file against the pinned 2025.10 schema, then builds. */
export async function validateAndBuild(source: string[] = defaultSource, outDir = 'dist'): Promise<FlatToken[]> {
  for (const file of source) {
    const errors = validateTokenDocument(JSON.parse(readFileSync(join(here, file), 'utf8')));
    if (errors.length > 0) throw new Error(`${file} is not valid DTCG 2025.10:\n${errors.join('\n')}`);
  }
  return buildTokens({ source, outDir });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await validateAndBuild();
  console.log(`tokens built, token files: ${readdirSync(join(here, 'tokens')).join(', ')}`);
}
