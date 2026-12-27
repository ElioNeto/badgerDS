// Deterministic manifest of a dist directory: one line per file, "<sha256>  <relative posix path>", sorted
// by path, LF line endings. The sha256 of the manifest is the digest that CI compares across runners.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** @param {string} dir @param {string} [prefix] @returns {string[]} relative posix paths */
function listFiles(dir, prefix = '') {
  return readdirSync(dir)
    .flatMap((name) => {
      const full = join(dir, name);
      const relative = prefix ? posix.join(prefix, name) : name;
      return statSync(full).isDirectory() ? listFiles(full, relative) : [relative];
    })
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** @param {string} dir */
export function distManifest(dir) {
  const lines = listFiles(dir).map((file) => `${createHash('sha256').update(readFileSync(join(dir, file))).digest('hex')}  ${file}`);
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
