// Closed-world check for external dependencies: after the internal tarballs are added, the set of
// external resolved packages (name@version) must equal the one in the committed lockfile, and the only
// non-registry sources allowed are the internal tarballs the runner validated, by name AND exact path.
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';

const KEY = /^ {2}'?((?:@[^/@'\s]+\/)?[^@'\s]+)@([^'\s]+?)'?:\s*$/;
const REGISTRY = /^\d+\.\d+\.\d+[^:\s]*$/;

/** Every `packages:` entry as `{ name, ref, resolution }`, plus importer `link:` dependencies. */
function lockEntries(lockText) {
  const entries = [];
  let section = '';
  let current = null;
  let dep = '';
  for (const line of lockText.split(/\r?\n/)) {
    const top = /^([A-Za-z][\w-]*):/.exec(line);
    if (top) section = top[1];
    if (section === 'packages') {
      const m = KEY.exec(line);
      if (m) entries.push((current = { name: m[1], ref: m[2], resolution: '' }));
      else if (current && /^ {4}resolution: /.test(line)) current.resolution = line.trim().slice('resolution: '.length);
    } else if (section === 'importers') {
      const d = /^ {6}'?([^'\s]+?)'?:\s*$/.exec(line);
      if (d) dep = d[1];
      const v = /^ {8}version: '?(link:[^'\s]+)'?\s*$/.exec(line);
      if (v) entries.push({ name: dep, ref: v[1], resolution: 'link' });
    }
  }
  return entries;
}

/** External registry packages (`name@version`) listed under `packages:`; other sources are left out. */
export function externalPackages(lockText) {
  const found = new Set();
  for (const { name, ref } of lockEntries(lockText)) if (REGISTRY.test(ref)) found.add(`${name}@${ref}`);
  return found;
}

function canonical(path) {
  let p = path;
  try {
    p = realpathSync.native(path);
  } catch {
    // not on disk: compare the resolved path as is
  }
  p = p.replaceAll('\\', '/');
  return process.platform === 'win32' ? p.toLowerCase() : p;
}

/**
 * Non-registry entries that are not one of the validated internal tarballs, as
 * `name@source (resolution: ...)`. `internal`: `{ lockDir, tarballs: { [name]: absolute tarball path } }`.
 */
export function unvalidatedSources(lockText, internal = { lockDir: '.', tarballs: {} }) {
  const out = [];
  for (const { name, ref, resolution } of lockEntries(lockText)) {
    if (REGISTRY.test(ref)) continue;
    const pinned = Object.hasOwn(internal.tarballs, name) ? internal.tarballs[name] : null;
    if (pinned && ref.startsWith('file:') && canonical(resolve(internal.lockDir, ref.slice(5))) === canonical(pinned)) continue;
    out.push(`${name}@${ref} (resolution: ${resolution})`);
  }
  return out.sort();
}

/** `{ added, removed, unvalidated }` between the committed and the final lockfile; all empty means closed. */
export function diffExternal(committedText, finalText, internal) {
  const before = externalPackages(committedText);
  const after = externalPackages(finalText);
  return {
    added: [...after].filter((p) => !before.has(p)).sort(),
    removed: [...before].filter((p) => !after.has(p)).sort(),
    unvalidated: unvalidatedSources(finalText, internal),
  };
}
