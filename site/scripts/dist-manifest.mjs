// Deterministic manifest and digest of a built site tree, using Node built-ins only.
//
// Format: one line per file, "<sha256 hex>  <relative posix path>" (two spaces), sorted by
// UTF-16 code unit (not by locale), LF line endings, no trailing blank line. The digest is the
// sha256 of that manifest text. It does not depend on the OS, the locale or sha256sum flavor.
//
// The accepted tree is restricted to what the GitHub Pages packager includes: only regular,
// non-hidden files and directories. Any dotfile or dot-directory, symlink, hardlinked file,
// device, socket, FIFO or file name with a line break makes the script fail, so the verified set
// equals the packaged set.
//
// Usage: node dist-manifest.mjs <dir> [--out <manifest file>]   (prints the digest)
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export class ManifestError extends Error {}

function walk(root, rel, out) {
  const names = readdirSync(join(root, rel));
  for (const name of names) {
    const relPath = rel ? `${rel}/${name}` : name;
    if (name.startsWith('.')) throw new ManifestError(`hidden entry not allowed: ${relPath}`);
    if (/[\r\n]/.test(name)) throw new ManifestError(`line break in file name not allowed: ${JSON.stringify(relPath)}`);
    const st = lstatSync(join(root, relPath));
    if (st.isSymbolicLink()) throw new ManifestError(`symlink not allowed: ${relPath}`);
    if (st.isDirectory()) walk(root, relPath, out);
    else if (st.isFile()) {
      if (st.nlink > 1) throw new ManifestError(`hardlinked file not allowed: ${relPath}`);
      out.push(relPath);
    } else throw new ManifestError(`special file not allowed: ${relPath}`);
  }
}

export function buildManifest(dir) {
  const rootStat = lstatSync(dir);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new ManifestError('not a regular directory');
  const files = [];
  walk(dir, '', files);
  if (!files.length) throw new ManifestError('empty tree');
  files.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const manifest = files
    .map((f) => `${createHash('sha256').update(readFileSync(join(dir, f))).digest('hex')}  ${f}\n`)
    .join('');
  const digest = createHash('sha256').update(manifest).digest('hex');
  return { manifest, digest };
}

function main() {
  const args = process.argv.slice(2);
  const dir = args[0];
  const outIdx = args.indexOf('--out');
  const out = outIdx > -1 ? args[outIdx + 1] : undefined;
  if (!dir || dir.startsWith('--') || (outIdx > -1 && (!out || out.startsWith('--')))) {
    console.error('usage: dist-manifest.mjs <dir> [--out <file>]');
    process.exit(2);
  }
  try {
    const { manifest, digest } = buildManifest(dir);
    if (out) writeFileSync(out, manifest);
    console.log(digest);
  } catch (e) {
    console.error(`manifest refused: ${e.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
