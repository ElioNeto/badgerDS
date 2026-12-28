// Stages the Pages artifact from the built site and the built Storybook, using Node built-ins only.
//
// Layout: <stage>/dist is the site, <stage>/dist/storybook is the Storybook, <stage>/dist.manifest.txt
// is the manifest of <stage>/dist (format and contract of dist-manifest.mjs). Prints the digest.
//
// Steps, each failing closed:
//   1. Requires each built tree, complete and as built, to pass the manifest contract on its own
//      (regular, non-hidden files; no symlink, hardlink or special file, including the roots).
//   2. Refuses a site tree that already has a storybook entry (it would collide).
//   3. Only then removes <storybook>/project.json, the only exclusion: Storybook writes build
//      metadata there (timestamps, package manager, versions), which makes the digest differ on
//      every build and does not belong on the public site. Only ENOENT means absent; any other
//      error, or anything but a regular file at that path, fails. The Storybook manifest is then
//      computed again without it.
//   4. Refuses an existing <stage>/dist, copies both trees and writes the manifest of the final tree.
//   5. Staged == built: the staged manifest must equal the site lines plus the Storybook lines under
//      storybook/, in the manifest order (sorted by code unit).
//
// Usage: node stage-artifact.mjs --site <dir> --storybook <dir> --stage <dir>
import { cpSync, lstatSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ManifestError, buildManifest } from './dist-manifest.mjs';

export class StageError extends Error {}

const STORYBOOK_DIR = 'storybook';
const REMOVED = 'project.json';

// lstat that returns undefined only for ENOENT; every other error propagates.
function lstatOrAbsent(p, lstat) {
  try {
    return lstat(p);
  } catch (e) {
    if (e?.code === 'ENOENT') return undefined;
    throw e;
  }
}

// Exported for the tests; `fs` is replaceable only to inject errors.
const defaultFs = { lstatSync, rmSync };
export function removeProjectJson(storybook, fs = defaultFs) {
  const p = join(storybook, REMOVED);
  const st = lstatOrAbsent(p, fs.lstatSync);
  if (!st) return false;
  if (!st.isFile() || st.isSymbolicLink() || st.nlink > 1) {
    throw new StageError(`${REMOVED} in the Storybook is not a regular, unlinked file`);
  }
  fs.rmSync(p);
  return true;
}

function manifestOf(label, dir) {
  try {
    return buildManifest(dir);
  } catch (e) {
    if (e instanceof ManifestError) throw new StageError(`the ${label} build has entries outside the Pages contract: ${e.message}`);
    throw e;
  }
}

const pathOf = (line) => line.slice(66);
const byPath = (a, b) => {
  if (pathOf(a) < pathOf(b)) return -1;
  if (pathOf(a) > pathOf(b)) return 1;
  return 0;
};
const lines = (manifest) => manifest.split('\n').filter(Boolean);

const copyTree = (from, to) => cpSync(from, to, { recursive: true, errorOnExist: true, force: false, verbatimSymlinks: true });

// `copy` is replaceable only so the tests can reach the staged == built check with a faulty copy.
export function stageArtifact({ site, storybook, stage }, copy = copyTree) {
  const siteManifest = manifestOf('site', site);
  manifestOf('Storybook', storybook);
  if (lstatOrAbsent(join(site, STORYBOOK_DIR), lstatSync)) {
    throw new StageError('the site build already has a storybook entry; it would collide with the Storybook');
  }
  const removed = removeProjectJson(storybook);
  const storybookManifest = manifestOf('Storybook', storybook);
  const dist = join(stage, 'dist');
  if (lstatOrAbsent(dist, lstatSync)) throw new StageError(`${dist} already exists`);
  mkdirSync(stage, { recursive: true });
  copy(site, dist);
  copy(storybook, join(dist, STORYBOOK_DIR));
  const staged = manifestOf('staged', dist);
  const expected = [
    ...lines(siteManifest.manifest),
    ...lines(storybookManifest.manifest).map((l) => `${l.slice(0, 66)}${STORYBOOK_DIR}/${pathOf(l)}`),
  ]
    .sort(byPath)
    .map((l) => `${l}\n`)
    .join('');
  if (staged.manifest !== expected) throw new StageError('staged tree differs from the built trees (site plus Storybook)');
  writeFileSync(join(stage, 'dist.manifest.txt'), staged.manifest);
  return { digest: staged.digest, removed };
}

function main() {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(name);
    const v = i > -1 ? args[i + 1] : undefined;
    return v && !v.startsWith('--') ? v : undefined;
  };
  const site = opt('--site');
  const storybook = opt('--storybook');
  const stage = opt('--stage');
  if (!site || !storybook || !stage || args.length !== 6) {
    console.error('usage: stage-artifact.mjs --site <dir> --storybook <dir> --stage <dir>');
    process.exit(2);
  }
  try {
    const { digest } = stageArtifact({ site, storybook, stage });
    console.log(digest);
  } catch (e) {
    console.error(`stage refused: ${e.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
