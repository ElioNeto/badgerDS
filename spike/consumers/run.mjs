// Clean-consumer runner for the F0 spike.
//
//   node spike/consumers/run.mjs --impl <a-lit|b> --framework <react|angular> [--tarballs <dir>] [--keep]
//
// Copies the consumer template to a fresh temp dir OUTSIDE the workspace, installs the tarballs of the
// implementation and of its internal dependencies (from `pnpm pack`, found in --tarballs or in
// SPIKE_TARBALLS_DIR; never from the registry), builds, and runs the nine scenarios in the four modes
// in a real browser (Vitest browser mode, Playwright provider). Exit 0 only when everything passed.
// A failure prints `FAILURE-CLASS: missing-import | assertion | other` for the failing step.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findOtherFramework } from './node-modules-check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const spikeDir = resolve(here, '..');
const repoRoot = resolve(spikeDir, '..');

function parseArgs(argv) {
  const args = { keep: false, tarballs: process.env.SPIKE_TARBALLS_DIR || join(spikeDir, '.tarballs') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--keep') args.keep = true;
    else if (a === '--impl') args.impl = argv[++i];
    else if (a === '--framework') args.framework = argv[++i];
    else if (a === '--tarballs') args.tarballs = resolve(argv[++i]);
    else throw new Error(`unknown argument: ${a}`);
  }
  return args;
}

/** Classifier mirrored from spike/contract/classify.ts (plain JS so the runner needs no build). */
function classify(text) {
  if (/Cannot find (?:module|package)|ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|TS2307|TS2305|Failed to resolve import|Could not resolve|Failed to fetch dynamically imported module|Failed to load url/.test(text)) return 'missing-import';
  if (/AssertionError|ScenarioAssertionError/.test(text)) return 'assertion';
  return 'other';
}

/** Entry package plus its internal (spike-*) dependencies, dependencies first. */
function closure(map, entry) {
  const out = [];
  const visit = (name) => {
    if (out.includes(name)) return;
    const pkg = map.packages[name];
    if (!pkg) throw new Error(`package-map.json has no package ${name}`);
    for (const dep of Object.keys(pkg.dependencies)) if (map.packages[dep]) visit(dep);
    out.push(name);
  };
  visit(entry);
  return out;
}

function findTarball(dir, name) {
  if (!existsSync(dir)) return null;
  const prefix = `${name}-`;
  const hit = readdirSync(dir).find((f) => f.startsWith(prefix) && f.endsWith('.tgz') && /^\d/.test(f.slice(prefix.length)));
  return hit ? join(dir, hit) : null;
}

function run(label, command, cwd, env = {}) {
  console.log(`\n--- ${label}: ${command}`);
  const r = spawnSync(command, {
    cwd,
    shell: true,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, CI: '1', NG_CLI_ANALYTICS: 'false', ...env },
  });
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  process.stdout.write(output.endsWith('\n') ? output : `${output}\n`);
  return { ok: r.status === 0, output, status: r.status };
}

function fail(step, output) {
  console.log(`\nFAILURE-CLASS: ${classify(output)} (step: ${step})`);
  return 1;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.impl || !['react', 'angular'].includes(args.framework)) {
    console.error('usage: node spike/consumers/run.mjs --impl <name> --framework <react|angular> [--tarballs <dir>] [--keep]');
    return 2;
  }
  const map = JSON.parse(readFileSync(join(spikeDir, 'package-map.json'), 'utf8'));
  const impl = map.implementations[args.impl];
  if (!impl) {
    console.error(`unknown implementation ${args.impl}; known: ${Object.keys(map.implementations).join(', ')}`);
    return 2;
  }
  const entry = impl[args.framework];
  const names = closure(map, entry);

  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'badgerds-consumer-')));
  if (!relative(repoRoot, tmp).startsWith('..')) {
    rmSync(tmp, { recursive: true, force: true });
    throw new Error('temp dir must be outside the workspace');
  }
  console.log(`temp dir (outside workspace): ${tmp}`);
  try {
    return execute(args, entry, names, tmp);
  } finally {
    if (args.keep) console.log(`temp dir kept: ${tmp}`);
    else {
      rmSync(tmp, { recursive: true, force: true });
      console.log(`temp dir removed: ${tmp} (exists: ${existsSync(tmp)})`);
    }
  }
}

function execute(args, entry, names, tmp) {
  const fw = args.framework;
  // 1. template + shared contract files (never the fake host or the broken controls)
  cpSync(join(here, fw), tmp, { recursive: true });
  mkdirSync(join(tmp, 'contract'), { recursive: true });
  for (const f of ['scenarios.ts', 'classify.ts', 'browser-host.ts']) cpSync(join(spikeDir, 'contract', f), join(tmp, 'contract', f));
  writeFileSync(join(tmp, 'src', 'impl.ts'), `export * from '${entry}';\n`);

  // 2. tarballs: implementation and internal dependencies, by file path, never from the registry
  const pkgJsonPath = join(tmp, 'package.json');
  const pkgJson = JSON.parse(readFileSync(pkgJsonPath, 'utf8'));
  pkgJson.dependencies ??= {};
  for (const name of names) {
    const tgz = findTarball(args.tarballs, name);
    if (tgz) {
      pkgJson.dependencies[name] = `file:${tgz.split(sep).join('/')}`;
      console.log(`tarball ${name}: ${tgz}`);
    } else console.log(`tarball ${name}: not found in ${args.tarballs}`);
  }
  writeFileSync(pkgJsonPath, `${JSON.stringify(pkgJson, null, 2)}\n`);

  // 3. plain install: the temp dir is not inside the monorepo, so pnpm cannot see its workspace.
  // Dependency build scripts stay blocked (allowBuilds in the template workspace file).
  let r = run('install', 'corepack pnpm install', tmp);
  if (!r.ok) return fail('install', r.output);

  const others = findOtherFramework(join(tmp, 'node_modules'), fw);
  console.log(`other framework in node_modules: ${others.length ? others.join(', ') : 'none'}`);
  if (others.length) {
    console.log('FAILURE-CLASS: other (step: other-framework-check)');
    return 1;
  }

  // 4. build
  r =
    fw === 'react'
      ? run('build (tsc)', 'node node_modules/typescript/bin/tsc --noEmit -p .', tmp)
      : run('build (ng build)', 'node node_modules/@angular/cli/bin/ng.js build', tmp);
  if (!r.ok) return fail('build', r.output);

  // 5. real browser run
  r = run('playwright install', 'node node_modules/playwright/cli.js install chromium', tmp);
  if (!r.ok) return fail('playwright-install', r.output);
  r = run('scenarios (vitest browser mode, chromium)', 'node node_modules/vitest/vitest.mjs run', tmp);
  if (!r.ok) return fail('scenarios', r.output);
  console.log('\nALL SCENARIOS PASSED');
  return 0;
}

process.exitCode = main();
