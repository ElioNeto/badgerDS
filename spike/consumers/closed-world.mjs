// Closed-world check for external dependencies, as a fail-closed whitelist over the whole resolved
// lockfile (parsed with a real YAML parser, every document). Only two things are accepted:
//   - a registry package (`name@x.y.z`, resolution exactly `{integrity}`) that is also in the committed
//     lockfile with the same integrity (a new one is `added`, a missing one is `removed`);
//   - an internal package whose name AND exact tarball path are the ones the runner validated and pinned.
// Every importer dependency and every snapshot edge must point at an accepted package. Anything else
// (tarball, file:, link:, directory, git, URL, unknown key or shape, parse error) is `unvalidated`.
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseAllDocuments } from 'yaml';

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const TOP_KEYS = new Set(['lockfileVersion', 'settings', 'overrides', 'importers', 'packages', 'snapshots']);
const PACKAGE_KEYS = new Set(['resolution', 'engines', 'cpu', 'os', 'libc', 'hasBin', 'peerDependencies', 'peerDependenciesMeta', 'deprecated']);
const SNAPSHOT_KEYS = new Set(['dependencies', 'optionalDependencies', 'peerDependencies', 'transitivePeerDependencies', 'optional']);
const SNAPSHOT_EDGES = ['dependencies', 'optionalDependencies', 'peerDependencies'];
const IMPORTER_KEYS = new Set(['dependencies', 'devDependencies', 'optionalDependencies', 'configDependencies', 'packageManagerDependencies']);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const show = (v) => JSON.stringify(v);

/** `name@ref` split at the version separator (scoped names keep their leading `@`); null if not a key. */
function splitKey(key) {
  const at = key.indexOf('@', key.startsWith('@') ? 1 : 0);
  if (at <= 0 || at === key.length - 1) return null;
  return { name: key.slice(0, at), ref: key.slice(at + 1) };
}

/** Drops the peer suffix `(...)` of a snapshot key or edge reference. */
const basePart = (ref) => (ref.includes('(') ? ref.slice(0, ref.indexOf('(')) : ref);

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

/** Parses every document; `problems` gets a parse error instead of throwing. */
function parseLock(text, label, problems) {
  const docs = [];
  try {
    for (const doc of parseAllDocuments(text)) {
      if (doc.errors.length) {
        problems.push(`${label} lockfile: parse error (${doc.errors[0].message.split('\n')[0]})`);
        return null;
      }
      const js = doc.toJS();
      if (js !== null && js !== undefined) docs.push(js);
    }
  } catch (e) {
    problems.push(`${label} lockfile: parse error (${e.message})`);
    return null;
  }
  return docs;
}

/**
 * Classifies a lockfile. `registry`: Map `name@version` -> integrity of accepted-shape registry entries;
 * `internalIds`: accepted internal package ids; every other entry, edge or shape lands in `problems`.
 */
function classify(text, label, internal) {
  const problems = [];
  const registry = new Map();
  const internalIds = new Set();
  const docs = parseLock(text, label, problems);
  if (!docs) return { registry, internalIds, problems };
  const pinned = internal?.tarballs ?? {};
  const lockDir = internal?.lockDir ?? '.';
  const snapshots = [];
  const importers = [];

  for (const doc of docs) {
    if (!isObject(doc)) {
      problems.push(`${label} lockfile: document is not a mapping (${show(doc)})`);
      continue;
    }
    for (const key of Object.keys(doc)) if (!TOP_KEYS.has(key)) problems.push(`${label} lockfile: unknown top-level key ${key}`);
    if (String(doc.lockfileVersion) !== '9.0') problems.push(`${label} lockfile: unsupported lockfileVersion ${show(doc.lockfileVersion)}`);
    for (const section of ['settings', 'overrides', 'importers', 'packages', 'snapshots']) {
      if (doc[section] !== undefined && doc[section] !== null && !isObject(doc[section])) problems.push(`${label} lockfile: ${section} is not a mapping`);
    }

    for (const [key, entry] of Object.entries(isObject(doc.packages) ? doc.packages : {})) {
      const parsed = splitKey(key);
      const res = isObject(entry) ? entry.resolution : undefined;
      const reject = (why) => problems.push(`package ${key}: ${why} (resolution: ${show(res)})`);
      if (!parsed || !isObject(entry) || !isObject(res)) {
        reject('unrecognized entry');
        continue;
      }
      const extra = Object.keys(entry).filter((k) => !PACKAGE_KEYS.has(k) && !(k === 'version' && parsed.ref.startsWith('file:')));
      if (extra.length) {
        reject(`unknown field(s) ${extra.join(', ')}`);
        continue;
      }
      const resKeys = Object.keys(res).sort().join(',');
      if (SEMVER.test(parsed.ref) && resKeys === 'integrity' && typeof res.integrity === 'string') {
        registry.set(key, res.integrity);
        continue;
      }
      const tgz = Object.hasOwn(pinned, parsed.name) ? pinned[parsed.name] : null;
      const isPinned =
        tgz !== null &&
        parsed.ref.startsWith('file:') &&
        resKeys === 'integrity,tarball' &&
        res.tarball === parsed.ref &&
        canonical(resolve(lockDir, parsed.ref.slice('file:'.length))) === canonical(tgz);
      if (isPinned) internalIds.add(key);
      else reject('source is not the registry nor a validated internal tarball');
    }

    for (const [key, entry] of Object.entries(isObject(doc.snapshots) ? doc.snapshots : {})) snapshots.push([key, entry]);
    for (const [key, entry] of Object.entries(isObject(doc.importers) ? doc.importers : {})) importers.push([key, entry]);
  }

  const known = (id) => registry.has(id) || internalIds.has(id);
  /** Target package id of a dependency edge, or null when the reference is not a package of this lock. */
  const target = (name, ref) => {
    if (typeof ref !== 'string') return null;
    const base = basePart(ref);
    if (SEMVER.test(base) || base.startsWith('file:')) return `${name}@${base}`;
    const alias = splitKey(base);
    if (alias && (SEMVER.test(alias.ref) || alias.ref.startsWith('file:'))) return `${alias.name}@${alias.ref}`;
    return null;
  };
  const checkEdge = (from, name, ref) => {
    const id = target(name, ref);
    if (!id) problems.push(`edge ${from} -> ${name}: ${show(ref)} (resolution: not a registry or validated internal reference)`);
    else if (!known(id)) problems.push(`edge ${from} -> ${name}: ${show(ref)} (resolution: ${id} is not an accepted package)`);
  };

  for (const [key, entry] of snapshots) {
    const parsed = splitKey(key);
    const id = parsed ? `${parsed.name}@${basePart(parsed.ref)}` : null;
    if (!id || !known(id)) problems.push(`snapshot ${key}: no accepted package (resolution: ${show(entry)})`);
    if (entry === null || entry === undefined) continue;
    if (!isObject(entry)) {
      problems.push(`snapshot ${key}: unrecognized entry (${show(entry)})`);
      continue;
    }
    for (const k of Object.keys(entry)) if (!SNAPSHOT_KEYS.has(k)) problems.push(`snapshot ${key}: unknown field ${k} (${show(entry[k])})`);
    for (const group of SNAPSHOT_EDGES) {
      if (entry[group] === undefined) continue;
      if (!isObject(entry[group])) problems.push(`snapshot ${key}: ${group} is not a mapping`);
      else for (const [name, ref] of Object.entries(entry[group])) checkEdge(key, name, ref);
    }
  }

  for (const [path, entry] of importers) {
    if (!isObject(entry)) {
      problems.push(`importer ${path}: unrecognized entry (${show(entry)})`);
      continue;
    }
    for (const [group, deps] of Object.entries(entry)) {
      if (!IMPORTER_KEYS.has(group) || !isObject(deps)) {
        problems.push(`importer ${path}: unknown field ${group} (${show(deps)})`);
        continue;
      }
      for (const [name, dep] of Object.entries(deps)) {
        if (!isObject(dep) || Object.keys(dep).sort().join(',') !== 'specifier,version') problems.push(`importer ${path} -> ${name}: unrecognized entry (${show(dep)})`);
        else checkEdge(`importer ${path}`, name, dep.version);
      }
    }
  }
  return { registry, internalIds, problems };
}

/** External registry packages (`name@version`) of a lockfile, in the accepted registry shape. */
export function externalPackages(lockText) {
  return new Set(classify(lockText, 'given').registry.keys());
}

/**
 * `{ added, removed, unvalidated }` between the committed and the final lockfile; all empty means closed.
 * `internal`: `{ lockDir, tarballs: { [name]: absolute tarball path } }`, the tarballs the runner validated.
 */
export function diffExternal(committedText, finalText, internal) {
  const before = classify(committedText, 'committed', { lockDir: '.', tarballs: {} });
  const after = classify(finalText, 'final', internal);
  const unvalidated = [...before.problems.map((p) => `committed: ${p}`), ...after.problems];
  for (const [id, integrity] of after.registry) {
    if (before.registry.has(id) && before.registry.get(id) !== integrity) {
      unvalidated.push(`package ${id}: integrity differs from the committed lockfile (resolution: ${show({ integrity })})`);
    }
  }
  return {
    added: [...after.registry.keys()].filter((p) => !before.registry.has(p)).sort(),
    removed: [...before.registry.keys()].filter((p) => !after.registry.has(p)).sort(),
    unvalidated: unvalidated.sort(),
  };
}
