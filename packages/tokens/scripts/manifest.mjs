// Deterministic manifest of the build outputs: one line per output file, "<sha256>  <name>", sorted
// by name (exactly the names in OUTPUT_FILES), LF line endings. The sha256 of the manifest is the digest that CI compares across runners.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OUTPUT_FILES } from './outputs.mjs';

/**
 * One line per OUTPUT file, by name: the manifest covers exactly the names in OUTPUT_FILES and never walks the
 * directory, so a sidecar (an editor swap file, a stale file) cannot enter it. A missing output is an error.
 * @param {string} dir
 */
export function distManifest(dir) {
  const lines = [...OUTPUT_FILES].sort().map((file) => {
    const path = join(dir, file);
    if (!existsSync(path)) throw new Error(`manifest: output "${file}" is missing from ${dir}`);
    return `${createHash('sha256').update(readFileSync(path)).digest('hex')}  ${file}`;
  });
  return `${lines.join('\n')}\n`;
}
/** sha256 of the manifest. @param {string} dir */
export function distDigest(dir) {
  return createHash('sha256').update(distManifest(dir)).digest('hex');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'dist'));
  process.stdout.write(distManifest(dir));
  console.log(`digest  ${distDigest(dir)}`);
}
