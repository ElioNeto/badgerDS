// Clean-consumer runner for the F0 spike.
//
//   node spike/consumers/run.mjs --impl <a-lit|b> --framework <react|angular> [--tarballs <dir>] [--keep]
//
// Order: (0) every tarball of the implementation and of its internal dependencies must exist, else
// `FAILURE-CLASS: missing-artifact` before anything is installed; (1) frozen-lockfile install of the
// consumer's third-party tree in a fresh temp dir OUTSIDE the workspace; (2) the internal tarballs are
// pinned by `file:` path and as pnpm overrides (no internal name is ever asked of the registry), and the
// external packages of the resulting lockfile must equal the committed one, and the only non-registry
// sources allowed are those tarballs, by name and exact path (closed world, else `external-drift`); (3) isolation and license checks on the WHOLE final tree, internal packages
// included; (4) build (`tsc` for React, `ng build` for Angular); (5) the nine scenarios in a real
// browser (Vitest browser mode, Playwright, Chromium).
// A failing step prints `FAILURE-CLASS: missing-artifact | missing-import | external-drift | assertion | other`.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyFailure } from '../contract/classify.mjs';
import { resolveArtifacts } from './artifacts.mjs';
import { diffExternal } from './closed-world.mjs';
import { isInside } from './contain.mjs';
import { pinInternalTarballs } from './install-internal.mjs';
import { checkInstalledLicenses } from './license-check.mjs';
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
  console.log(`\nFAILURE-CLASS: ${classifyFailure(output)} (step: ${step})`);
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

  // 0. artifacts first: nothing is created or installed when a tarball is absent
  const { found, missing } = resolveArtifacts(map, entry, args.tarballs);
  for (const [name, tgz] of Object.entries(found)) console.log(`tarball ${name}: ${tgz}`);
  if (missing.length) {
    for (const name of missing) console.log(`tarball ${name}: MISSING in ${args.tarballs}`);
    console.log(`\nFAILURE-CLASS: missing-artifact (step: artifacts; missing: ${missing.join(', ')})`);
    return 1;
  }

  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'badgerds-consumer-')));
  if (isInside(repoRoot, tmp)) {
    rmSync(tmp, { recursive: true, force: true });
    throw new Error('temp dir must be outside the workspace');
  }
  console.log(`temp dir (outside workspace): ${tmp}`);
  try {
    return execute(args, entry, found, tmp);
  } finally {
    if (args.keep) console.log(`temp dir kept: ${tmp}`);
    else {
      rmSync(tmp, { recursive: true, force: true });
      console.log(`temp dir removed: ${tmp} (exists: ${existsSync(tmp)})`);
    }
  }
}

function execute(args, entry, found, tmp) {
  const fw = args.framework;
  // template (with its versioned lockfile) and the shared contract files, never the fakes or controls
  cpSync(join(here, fw), tmp, { recursive: true });
  mkdirSync(join(tmp, 'contract'), { recursive: true });
  for (const f of ['scenarios.ts', 'browser-host.ts', 'visibility.ts']) cpSync(join(spikeDir, 'contract', f), join(tmp, 'contract', f));
  writeFileSync(join(tmp, 'src', 'impl.ts'), `export * from '${entry}';\n`);

  // 1. third-party tree, exactly as locked. Dependency build scripts stay blocked (allowBuilds).
  let r = run('install third-party (frozen)', 'corepack pnpm install --frozen-lockfile', tmp);
  if (!r.ok) return fail('install-frozen', r.output);

  // 2. internal packages by file: path only (dependency and override for every internal name).
  // First resolve into the lockfile only and check the closed world, so nothing new is downloaded
  // before the external set is proven identical to the committed lockfile; then install frozen.
  const committedLock = readFileSync(join(tmp, 'pnpm-lock.yaml'), 'utf8');
  pinInternalTarballs(tmp, found);
  r = run('resolve internal tarballs (lockfile only)', 'corepack pnpm install --lockfile-only --no-frozen-lockfile', tmp);
  if (!r.ok) return fail('resolve-internal', r.output);
  // only the tarballs validated in step 0, by name and exact path, are exempt from the comparison
  const drift = diffExternal(committedLock, readFileSync(join(tmp, 'pnpm-lock.yaml'), 'utf8'), { lockDir: tmp, tarballs: found });
  if (drift.added.length || drift.removed.length || drift.unvalidated.length) {
    for (const p of drift.added) console.log(`external package not in the committed lockfile: ${p}`);
    for (const p of drift.removed) console.log(`external package missing from the final lockfile: ${p}`);
    for (const p of drift.unvalidated) console.log(`external package from a non-registry source: ${p}`);
    console.log('\nFAILURE-CLASS: external-drift (step: closed-world)');
    return 1;
  }
  console.log('closed world: external packages identical to the committed lockfile');
  r = run('install internal tarballs (frozen)', 'corepack pnpm install --frozen-lockfile', tmp);
  if (!r.ok) return fail('install-internal', r.output);

  // 3. checks on the final installed tree (top level and pnpm virtual store)
  const others = findOtherFramework(join(tmp, 'node_modules'), fw);
  console.log(`other framework in node_modules: ${others.length ? others.join(', ') : 'none'}`);
  if (others.length) {
    console.log('FAILURE-CLASS: other (step: other-framework-check)');
    return 1;
  }
  const violations = checkInstalledLicenses(tmp);
  if (violations.length) {
    for (const v of violations) console.log(`license outside allowlist: ${v.name}@${v.versions.join(',')} (${v.license})`);
    console.log('FAILURE-CLASS: other (step: licenses)');
    return 1;
  }
  console.log('licenses: all within the allowlist');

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
