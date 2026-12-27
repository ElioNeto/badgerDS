// Validates the changeset files without the changesets CLI and without git history, so it behaves the same on
// pull_request, merge_group and push. Fails closed: every problem names its file.
//   .changeset/config.json: valid JSON object; `access` is restricted or public; `baseBranch` is a string;
//     `ignore` is an array of existing workspace package names.
//   .changeset/*.md (README.md is skipped): the front matter is a YAML mapping (no duplicate keys) with at
//     least one entry; each key is an existing workspace package that is not in `ignore`; each value is exactly
//     major, minor or patch; the summary after the front matter is not empty.
// Workspace package names come from the package.json files that pnpm-workspace.yaml selects.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMap, isScalar, parse, parseDocument } from 'yaml';

const bumps = ['major', 'minor', 'patch'];

/** @param {string} path */
const readText = (path) => readFileSync(path, 'utf8').replace(/\r\n?/g, '\n');

/** Names of the workspace packages, from pnpm-workspace.yaml (patterns `dir/*` and literal directories). @param {string} root @returns {Set<string>} */
export function workspacePackageNames(root) {
  const workspace = parse(readText(join(root, 'pnpm-workspace.yaml')));
  /** @type {string[]} */
  const patterns = Array.isArray(workspace?.packages) ? workspace.packages : [];
  /** @type {string[]} */
  const dirs = [];
  for (const pattern of patterns) {
    if (pattern.endsWith('/*')) {
      const base = join(root, pattern.slice(0, -2));
      if (existsSync(base)) for (const name of readdirSync(base)) if (statSync(join(base, name)).isDirectory()) dirs.push(join(base, name));
    } else dirs.push(join(root, pattern));
  }
  const names = new Set();
  for (const dir of dirs) {
    const file = join(dir, 'package.json');
    if (!existsSync(file)) continue;
    const name = JSON.parse(readText(file)).name;
    if (typeof name === 'string') names.add(name);
  }
  return names;
}

/** @param {string} root @returns {string[]} the problems found; empty when everything is valid */
export function checkChangesets(root) {
  /** @type {string[]} */
  const problems = [];
  const dir = join(root, '.changeset');
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return ['.changeset: directory missing'];

  let names;
  try {
    names = workspacePackageNames(root);
  } catch (error) {
    return [`pnpm-workspace.yaml: cannot read the workspace packages (${/** @type {Error} */ (error).message})`];
  }

  /** @type {Set<string>} */
  const ignored = new Set();
  const configFile = join(dir, 'config.json');
  if (!existsSync(configFile)) problems.push('.changeset/config.json: missing');
  else {
    /** @type {any} */
    let config;
    try {
      config = JSON.parse(readText(configFile));
    } catch (error) {
      config = undefined;
      problems.push(`.changeset/config.json: not valid JSON (${/** @type {Error} */ (error).message})`);
    }
    if (config !== undefined) {
      if (typeof config !== 'object' || config === null || Array.isArray(config)) problems.push('.changeset/config.json: must be a JSON object');
      else {
        if (config.access !== 'restricted' && config.access !== 'public') problems.push('.changeset/config.json: "access" must be "restricted" or "public"');
        if (typeof config.baseBranch !== 'string' || config.baseBranch === '') problems.push('.changeset/config.json: "baseBranch" must be a non-empty string');
        if (!Array.isArray(config.ignore)) problems.push('.changeset/config.json: "ignore" must be an array of package names');
        else {
          for (const name of config.ignore) {
            if (typeof name !== 'string' || !names.has(name)) problems.push(`.changeset/config.json: "ignore" names "${String(name)}", which is not a workspace package`);
            else ignored.add(name);
          }
        }
      }
    }
  }

  for (const file of readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort()) {
    const where = `.changeset/${file}`;
    const text = readText(join(dir, file));
    const match = /^---\n([\s\S]*?)\n?---\n?([\s\S]*)$/.exec(text);
    if (!match) {
      problems.push(`${where}: front matter missing or not closed (expected "---" ... "---" at the top)`);
      continue;
    }
    const doc = parseDocument(match[1] ?? '', { uniqueKeys: true });
    if (doc.errors.length > 0) {
      problems.push(`${where}: malformed front matter (${doc.errors[0]?.message.split('\n')[0]})`);
      continue;
    }
    if (!isMap(doc.contents) || doc.contents.items.length === 0) {
      problems.push(`${where}: front matter must be a mapping of package name to bump type, with at least one entry`);
      continue;
    }
    for (const item of doc.contents.items) {
      const key = isScalar(item.key) ? item.key.value : undefined;
      const value = isScalar(item.value) ? item.value.value : undefined;
      if (typeof key !== 'string' || !names.has(key)) problems.push(`${where}: "${String(key)}" is not a workspace package`);
      else if (ignored.has(key)) problems.push(`${where}: "${key}" is in the config "ignore" list and cannot have a changeset`);
      if (typeof value !== 'string' || !bumps.includes(value)) problems.push(`${where}: the bump of "${String(key)}" must be exactly major, minor or patch`);
    }
    if ((match[2] ?? '').trim() === '') problems.push(`${where}: the summary is empty`);
  }
  return problems;
}

function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const problems = checkChangesets(root);
  for (const problem of problems) console.error(`changesets: ${problem}`);
  if (problems.length === 0) console.log('changesets: ok');
  return problems.length === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main());
