// Validates the changeset files with a strict line grammar, in plain Node (node: builtins only, no install
// needed), without the changesets CLI and without git history, so it behaves the same on pull_request,
// merge_group and push. It guards a tiny, inert metadata set against ACCIDENTAL mistakes; it is not a YAML
// parser. Everything outside the grammar is an error that names the file (and the line).
//
// Changeset file (.changeset/*.md, README.md is skipped), after CRLF is normalized to LF:
//   line 1: exactly `---`
//   one or more lines of exactly `"<package name>": <major|minor|patch>` (double quotes, one space after the
//     colon, no trailing space, no comments, tags, anchors, flow style or duplicate keys)
//   a line that is exactly `---`
//   a non-empty summary; a line that is exactly `---` inside the summary is rejected (no second front matter)
//   Rejected: BOM, a lone CR, tabs.
// .changeset/config.json: a JSON object with only the known keys; `access` is "restricted"; `baseBranch` is
//   "main"; `ignore` is exactly every workspace package except the versioned one (@teamcode/badgerds-tokens),
//   so a new workspace package fails until it is ignored or versioned on purpose.
// Workspace: the `packages:` list of pnpm-workspace.yaml, read line by line. Only literal paths and one
//   trailing `/*` are supported; any other pattern fails closed. Each member's package.json gives its name.
// Every directory and file read is lstat-ed first; a symlink or junction is rejected. Zero changeset files is
// valid (a release consumes them); the F1 gate for the initial changeset lives in the tests.
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERSIONED_PACKAGE = '@teamcode/badgerds-tokens';
const BUMPS = new Set(['major', 'minor', 'patch']);
const CONFIG_KEYS = new Set(['changelog', 'commit', 'access', 'baseBranch', 'updateInternalDependencies', 'ignore', 'privatePackages']);
const FORBIDDEN_NAMES = new Set(['__proto__', 'constructor', 'prototype']);
const ENTRY = /^"([^"\\]+)": (major|minor|patch)$/;

/** A problem that stops the section being checked. */
class Problem extends Error {}

/** lstat that rejects symlinks and junctions and turns any failure into a diagnostic. @param {string} path @param {string} label */
function stat(path, label) {
  let info;
  try {
    info = lstatSync(path);
  } catch (error) {
    throw new Problem(`${label}: cannot be read (${/** @type {NodeJS.ErrnoException} */ (error).code ?? 'error'})`);
  }
  if (info.isSymbolicLink()) throw new Problem(`${label}: is a symbolic link or junction, which is not accepted`);
  return info;
}

/** @param {string} path @param {string} label */
function readFile(path, label) {
  if (!stat(path, label).isFile()) throw new Problem(`${label}: is not a regular file`);
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    throw new Problem(`${label}: cannot be read (${/** @type {NodeJS.ErrnoException} */ (error).code ?? 'error'})`);
  }
}

/** @param {string} path @param {string} label */
function listDir(path, label) {
  if (!stat(path, label).isDirectory()) throw new Problem(`${label}: is not a directory`);
  try {
    return readdirSync(path).sort();
  } catch (error) {
    throw new Problem(`${label}: cannot be listed (${/** @type {NodeJS.ErrnoException} */ (error).code ?? 'error'})`);
  }
}

const hasGlob = (/** @type {string} */ text) => /[*?[\]{}()!]/.test(text);

/** The `packages:` entries of pnpm-workspace.yaml. @param {string} text @returns {string[]} */
export function readWorkspacePatterns(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((line) => line === 'packages:');
  if (start < 0) throw new Problem('pnpm-workspace.yaml: no "packages:" list');
  /** @type {string[]} */
  const patterns = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = /** @type {string} */ (lines[i]);
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) break; // the next top-level key
    const match = /^\s+-\s+(?:"([^"]*)"|'([^']*)'|([^\s#'"]+))\s*$/.exec(line);
    const pattern = match ? (match[1] ?? match[2] ?? match[3]) : undefined;
    if (pattern === undefined || pattern === '') throw new Problem(`pnpm-workspace.yaml:${i + 1}: unsupported workspace entry ${JSON.stringify(line.trim())}`);
    patterns.push(pattern);
  }
  if (patterns.length === 0) throw new Problem('pnpm-workspace.yaml: the "packages:" list is empty');
  return patterns;
}

/** Names of the workspace packages. @param {string} root @returns {Set<string>} */
export function workspacePackageNames(root) {
  const patterns = readWorkspacePatterns(readFile(join(root, 'pnpm-workspace.yaml'), 'pnpm-workspace.yaml'));
  /** @type {{ path: string; literal: boolean }[]} member directories, relative posix */
  const members = [];
  for (const pattern of patterns) {
    const wildcard = pattern.endsWith('/*');
    const base = wildcard ? pattern.slice(0, -2) : pattern;
    if (base === '' || hasGlob(base) || base.startsWith('/') || /^[A-Za-z]:/.test(base) || base.split('/').some((s) => s === '' || s === '.' || s === '..')) {
      throw new Problem(`pnpm-workspace.yaml: unsupported workspace pattern ${pattern}`);
    }
    if (!wildcard) members.push({ path: base, literal: true });
    else {
      for (const name of listDir(join(root, ...base.split('/')), base)) {
        if (name === 'node_modules' || name.startsWith('.')) continue;
        const child = `${base}/${name}`;
        if (stat(join(root, ...child.split('/')), child).isDirectory()) members.push({ path: child, literal: false });
      }
    }
  }
  const names = new Set();
  for (const { path: member, literal } of members) {
    const dir = join(root, ...member.split('/'));
    if (!stat(dir, member).isDirectory()) throw new Problem(`${member}: is not a directory`);
    const file = `${member}/package.json`;
    if (!listDir(dir, member).includes('package.json')) {
      if (literal) throw new Problem(`${file}: missing`);
      continue; // a directory under a trailing /* without package.json is not a package (as in pnpm)
    }
    let name;
    try {
      name = JSON.parse(readFile(join(dir, 'package.json'), file)).name;
    } catch (error) {
      if (error instanceof Problem) throw error;
      throw new Problem(`${file}: not valid JSON`);
    }
    if (typeof name !== 'string' || name === '') throw new Problem(`${file}: no package name`);
    if (names.has(name)) throw new Problem(`${file}: the package name "${name}" is used by another workspace member`);
    names.add(name);
  }
  return names;
}

/**
 * Parses one changeset file. Returns the entries or the first problem, with its line.
 * @param {string} raw @returns {{ entries: Map<string, string> } | { error: string }}
 */
export function parseChangeset(raw) {
  if (raw.startsWith('﻿')) return { error: 'line 1: a byte order mark is not accepted' };
  const text = raw.replace(/\r\n/g, '\n');
  if (text.includes('\r')) return { error: 'a lone CR line ending is not accepted' };
  const lines = text.split('\n');
  const tab = lines.findIndex((line) => line.includes('\t'));
  if (tab >= 0) return { error: `line ${tab + 1}: a tab is not accepted` };
  if (lines[0] !== '---') return { error: 'line 1: the front matter must start with a line that is exactly "---"' };
  /** @type {Map<string, string>} */
  const entries = new Map();
  let closing = -1;
  for (let i = 1; i < lines.length; i += 1) {
    const line = /** @type {string} */ (lines[i]);
    if (line === '---') {
      closing = i;
      break;
    }
    const match = ENTRY.exec(line);
    if (!match) return { error: `line ${i + 1}: expected "<package name>": major|minor|patch or a closing "---", found ${JSON.stringify(line.length > 60 ? `${line.slice(0, 60)}...` : line)}` };
    const name = /** @type {string} */ (match[1]);
    if (FORBIDDEN_NAMES.has(name)) return { error: `line ${i + 1}: the name "${name}" is not accepted` };
    if (entries.has(name)) return { error: `line ${i + 1}: duplicate package "${name}"` };
    entries.set(name, /** @type {string} */ (match[2]));
  }
  if (closing < 0) return { error: 'the front matter is not closed by a line that is exactly "---"' };
  if (entries.size === 0) return { error: `line ${closing + 1}: the front matter has no package entry` };
  const body = lines.slice(closing + 1);
  const second = body.findIndex((line) => line === '---');
  if (second >= 0) return { error: `line ${closing + 2 + second}: a line that is exactly "---" is not accepted in the summary (second front matter)` };
  if (body.join('\n').trim() === '') return { error: 'the summary is empty' };
  return { entries };
}

/**
 * @param {string} root
 * @param {{ versioned?: string }} [options] the one workspace package that may have changesets (default @teamcode/badgerds-tokens)
 * @returns {string[]} the problems found; empty when everything is valid
 */
export function checkChangesets(root, { versioned = VERSIONED_PACKAGE } = {}) {
  /** @type {string[]} */
  const problems = [];
  /** @type {Set<string>} */
  let names;
  try {
    names = workspacePackageNames(root);
    if (!names.has(versioned)) throw new Problem(`workspace: the versioned package ${versioned} is not a workspace package`);
  } catch (error) {
    return [error instanceof Problem ? error.message : `workspace: ${/** @type {Error} */ (error).message}`];
  }
  const expectedIgnore = new Set([...names].filter((name) => name !== versioned));

  const dir = join(root, '.changeset');
  /** @type {string[]} */
  let entries;
  try {
    entries = listDir(dir, '.changeset');
  } catch (error) {
    return [error instanceof Problem && /cannot be read \(ENOENT\)/.test(error.message) ? '.changeset: directory missing' : /** @type {Error} */ (error).message];
  }

  // config.json
  try {
    if (!entries.includes('config.json')) throw new Problem('.changeset/config.json: missing');
    /** @type {any} */
    let config;
    try {
      config = JSON.parse(readFile(join(dir, 'config.json'), '.changeset/config.json'));
    } catch (error) {
      if (error instanceof Problem) throw error;
      throw new Problem('.changeset/config.json: not valid JSON');
    }
    if (typeof config !== 'object' || config === null || Array.isArray(config)) throw new Problem('.changeset/config.json: must be a JSON object');
    for (const key of Object.keys(config)) if (!CONFIG_KEYS.has(key)) problems.push(`.changeset/config.json: unknown key "${key}"`);
    if (config.access !== 'restricted') problems.push('.changeset/config.json: "access" must be "restricted"');
    if (config.baseBranch !== 'main') problems.push('.changeset/config.json: "baseBranch" must be "main"');
    if (!Array.isArray(config.ignore) || config.ignore.some((n) => typeof n !== 'string')) problems.push('.changeset/config.json: "ignore" must be an array of package names');
    else {
      const given = new Set(config.ignore);
      if (given.size !== config.ignore.length) problems.push('.changeset/config.json: "ignore" has a repeated name');
      for (const name of expectedIgnore) if (!given.has(name)) problems.push(`.changeset/config.json: "ignore" must list the workspace package "${name}"`);
      for (const name of given) if (!expectedIgnore.has(name)) problems.push(`.changeset/config.json: "ignore" must not list "${name}" (${names.has(name) ? 'it is the versioned package' : 'not a workspace package'})`);
    }
  } catch (error) {
    problems.push(/** @type {Error} */ (error).message);
  }

  // changeset files
  for (const file of entries.filter((f) => f.endsWith('.md') && f !== 'README.md')) {
    const where = `.changeset/${file}`;
    try {
      const parsed = parseChangeset(readFile(join(dir, file), where));
      if ('error' in parsed) {
        problems.push(`${where}: ${parsed.error}`);
        continue;
      }
      for (const [name, bump] of parsed.entries) {
        if (!BUMPS.has(bump)) problems.push(`${where}: the bump of "${name}" must be major, minor or patch`);
        if (!names.has(name)) problems.push(`${where}: "${name}" is not a workspace package`);
        else if (name !== versioned) problems.push(`${where}: "${name}" is listed in the config "ignore" and cannot have a changeset`);
      }
    } catch (error) {
      problems.push(/** @type {Error} */ (error).message);
    }
  }
  return problems;
}

function main() {
  const root = process.argv[2] ? resolve(process.argv[2]) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const problems = checkChangesets(root);
  for (const problem of problems) console.error(`changesets: ${problem}`);
  if (problems.length === 0) console.log('changesets: ok');
  return problems.length === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exit(main());
  } catch (error) {
    console.error(`changesets: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
