// Tokens build: DTCG 2025.10 token files -> dist/tokens.css (custom properties), dist/tokens.json and
// dist/tokens.d.ts, with the pinned Style Dictionary. Adapted from spike/dtcg-rehearsal/build.ts.
// Run `node scripts/build.mjs` (or `pnpm build`) to write ../dist. The pipeline, its stages and its known
// limits are described in internal/pipeline.mjs.
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runBuild } from './internal/pipeline.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const OPTIONS = ['srcDir', 'outDir', 'themes'];

/**
 * Reads, validates and builds the tokens of `srcDir` into `outDir`. A circular alias, a missing alias target, a
 * value that does not fit its type, an unsupported type, and any difference found by the output oracle reject
 * with a message naming the token (and the theme); nothing is written then. Only these options exist: there is
 * no way to hook into the build from here.
 * @param {{ srcDir: string; outDir: string; themes?: import('../style-dictionary.config.mjs').Theme[] }} options
 * @returns {Promise<void>}
 */
export async function buildTokens(options) {
  for (const key of Object.keys(options)) if (!OPTIONS.includes(key)) throw new Error(`buildTokens: unknown option "${key}"`);
  await runBuild(options);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildTokens({ srcDir: join(here, '..', 'src', 'tokens'), outDir: join(here, '..', 'dist') });
  console.log('tokens built in ./dist');
}
