// Runner: the OFFICIAL path refusals (isolated temp git repos, no hooks), provenance, the sanitized
// environment, artifact-hash binding, official-flag blockers, and the dry run with injected measurers. The full
// official path (install, build, measure) is covered by tools/measure/integration-check.mjs (slow, not in vitest run).
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commit, git, makeRepo, removeDir } from '../../scripts/test-helpers.mjs';
import { ADR_PATH } from './check-rules-frozen.mjs';
import { declaredEntrySets, OFFICIAL_RUNS, officialBlockers, officialPreflight, Refusal, RULES_SHA, runMeasurements } from './run-measurements.mjs';
import {
  assertInside,
  envIsSanitized,
  extractSnapshot,
  officialEnv,
  recordArtifactHashes,
  removeSnapshot,
  verifyArtifactHashes,
  verifySnapshot,
} from './snapshot.mjs';

const script = join(dirname(fileURLToPath(import.meta.url)), 'run-measurements.mjs');
const adr = (rules) => `# ADR 0001\n\n## Regras pré-registradas\n\n${rules}\n`;
const dirs = [];
afterEach(() => {
  while (dirs.length) removeDir(dirs.pop());
});

const NAMES = ['pa-react', 'pa-ng', 'pb-react', 'pb-ng'];
const mkMap = (omitFromB = false) => ({
  implementations: {
    'a-lit': { react: 'pa-react', angular: 'pa-ng' },
    b: { react: 'pb-react', angular: 'pb-ng' },
  },
  packages: Object.fromEntries(
    NAMES.map((n) => [
      n,
      {
        workspace: `spike/${n}`,
        exports: {
          '.': { import: './dist/index.js' },
          ...(omitFromB && n === 'pb-ng' ? {} : { './input': { import: './dist/input/index.js' } }),
        },
        dependencies: {},
      },
    ]),
  ),
});

function repoWith(rules, { map = mkMap(), extra = {} } = {}) {
  const d = makeRepo();
  dirs.push(d);
  const files = { [ADR_PATH]: adr(rules), 'spike/package-map.json': JSON.stringify(map), ...extra };
  for (const n of NAMES) files[`spike/${n}/package.json`] = '{}';
  const sha = commit(d, { files });
  return { d, rules: sha, head: sha };
}

/** untracked built entries, as a dry run reads them */
function addDist(d, names = NAMES) {
  for (const n of names) {
    for (const f of ['dist/index.js', 'dist/input/index.js']) {
      const p = join(d, 'spike', n, f);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, 'export {};\n');
    }
  }
}

function capture() {
  const out = [];
  const err = [];
  return { out, err, io: { stdout: (s) => out.push(s), stderr: (s) => err.push(s) } };
}

const seen = [];
const fakeBundle = async (file, runs, options) => {
  seen.push({ file, runs, options });
  const n = /pa-react/.test(file) ? 10 : /pa-ng/.test(file) ? 20 : /pb-react/.test(file) ? 30 : 40;
  const input = /input/.test(file) ? 1 : 0;
  const base = (n + input) * 100;
  return { bytes: base * 3, compressedBytes: base, runsBytes: [base - 1, base, base + 1, base, base], variation: input ? 0.05 : 0.01 };
};
const fakeAdapt = () => ({
  entries: {
    '.': { lines: 10, files: 2, sourceFiles: [], sharedCore: { lines: 0, files: 0, paths: [] } },
    './input': { lines: 5, files: 1, sourceFiles: [], sharedCore: { lines: 0, files: 0, paths: [] } },
  },
  sharedTooling: { lines: 0, files: 0, paths: [] },
  classified: [],
  unassigned: [],
  identicalInGraph: [],
  outside: [],
});
const fakes = { measureBundle: fakeBundle, measureAdaptation: fakeAdapt };

describe('officialBlockers', () => {
  const good = {
    mode: 'official',
    runs: OFFICIAL_RUNS,
    injected: false,
    gatePassed: true,
    snapshotBound: true,
    receiptIsFixed: true,
    setsEqual: true,
    anyMeasured: true,
    toolchainVerified: true,
    linkerEqual: true,
    envSanitized: true,
  };
  it('is empty only when every condition holds', () => {
    expect(officialBlockers(good)).toEqual([]);
  });
  it.each([
    ['mode', { mode: 'dry-run' }, /dry run/],
    ['N', { runs: 3 }, /N is 3/],
    ['injected', { injected: true }, /injected/],
    ['gate', { gatePassed: false }, /gate/],
    ['snapshot', { snapshotBound: false }, /snapshot/],
    ['receipt', { receiptIsFixed: false }, /receipt/],
    ['sets', { setsEqual: false }, /entry-point sets/],
    ['nothing measured', { anyMeasured: false }, /no variant/],
    ['toolchain', { toolchainVerified: false }, /toolchain/],
    ['linker', { linkerEqual: false }, /linker/],
    ['environment', { envSanitized: false }, /sanitized/],
  ])('blocks on %s', (_n, patch, re) => {
    const b = officialBlockers({ ...good, ...patch });
    expect(b).toHaveLength(1);
    expect(b[0]).toMatch(re);
  });
});

describe('official path refusals (isolated temp git repos)', () => {
  it('needs --sha and --repo, N = 5, the fixed receipt and the tree own package map', async () => {
    const { d, head } = repoWith('N = 5');
    for (const argv of [
      ['--repo', d],
      ['--sha', head],
      ['--repo', d, '--sha', head, '--runs', '3'],
      ['--repo', d, '--sha', head, '--rules-sha', head],
      ['--repo', d, '--sha', head, '--package-map', 'other.json'],
      ['--dry-run', '--repo', d, '--package-map', 'other.json'],
    ]) {
      const { out, err, io } = capture();
      expect(await runMeasurements(argv, io), argv.join(' ')).toBe(2);
      expect(out.join('')).toBe('');
      expect(err.join('')).not.toBe('');
    }
  });

  it('refuses any injected hook in official mode', async () => {
    const { d, head } = repoWith('N = 5');
    for (const deps of [fakes, { measureBundle: fakeBundle }, { measureAdaptation: fakeAdapt }, { prepareSnapshot: async () => ({}) }, { rulesSha: head }]) {
      const { out, err, io } = capture();
      expect(await runMeasurements(['--repo', d, '--sha', head], io, deps)).toBe(2);
      expect(out.join('')).toBe('');
      expect(err.join('')).toMatch(/injected hooks/);
    }
  });

  it('refuses a SHA that does not exist', async () => {
    const { d } = repoWith('N = 5');
    const { out, err, io } = capture();
    expect(await runMeasurements(['--repo', d, '--sha', 'f'.repeat(40)], io)).toBe(2);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/not found/);
  });

  it('refuses a dirty checkout, tracked change or untracked file, before any preparation', async () => {
    const { d, head } = repoWith('N = 5');
    writeFileSync(join(d, 'spike', 'pa-react', 'package.json'), '{"changed":true}');
    let r = capture();
    expect(await runMeasurements(['--repo', d, '--sha', head], r.io)).toBe(1);
    expect(r.out.join('')).toBe('');
    expect(r.err.join('')).toMatch(/uncommitted/);
    writeFileSync(join(d, 'spike', 'pa-react', 'package.json'), '{}');
    expect(() => officialPreflight({ repo: d, sha: head, receipt: head })).not.toThrow();
    writeFileSync(join(d, 'untracked.txt'), 'x\n');
    r = capture();
    expect(await runMeasurements(['--repo', d, '--sha', head], r.io)).toBe(1);
    expect(r.err.join('')).toMatch(/uncommitted/);
  });

  it('refuses a measured SHA that is not the checked-out HEAD', async () => {
    const { d, head: first } = repoWith('N = 5');
    commit(d, { files: { 'later.txt': 'later\n' }, message: 'later' });
    const { out, err, io } = capture();
    expect(await runMeasurements(['--repo', d, '--sha', first], io)).toBe(1);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/HEAD is .* not the measured SHA/);
  });

  it('refuses unequal DECLARED entry-point sets even when there are no artifacts at all', async () => {
    const { d, head } = repoWith('N = 5', { map: mkMap(true) });
    expect(NAMES.some((n) => existsSync(join(d, 'spike', n, 'dist')))).toBe(false);
    const { out, err, io } = capture();
    expect(await runMeasurements(['--repo', d, '--sha', head], io)).toBe(1);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/declared by the package map.*differ between A and B/);
  });

  it('with the real receipt absent from the repository the gate cannot pass: nothing is emitted', async () => {
    const { d, head } = repoWith('N = 5');
    const { out, err, io } = capture();
    expect(await runMeasurements(['--repo', d, '--sha', head], io)).not.toBe(0);
    expect(out.join('')).toBe('');
    expect(err.join('')).not.toBe('');
  });

  it('the gate refuses a changed rules section and a non-ancestor (preflight with a given receipt)', () => {
    const d = makeRepo();
    dirs.push(d);
    const files = (rules) => ({ [ADR_PATH]: adr(rules), 'spike/package-map.json': JSON.stringify(mkMap()) });
    const rules = commit(d, { files: files('N = 5') });
    const head = commit(d, { files: files('N = 7') });
    expect(() => officialPreflight({ repo: d, sha: head, receipt: rules })).toThrow(/sectionUnchanged: false/);
    // a receipt on a side branch is not an ancestor of HEAD
    git(d, ['checkout', '-q', '-b', 'side', rules]);
    const side = commit(d, { files: { 'side.txt': 'side\n' }, message: 'side' });
    git(d, ['checkout', '-q', head]);
    expect(() => officialPreflight({ repo: d, sha: head, receipt: side })).toThrow(/ancestor: false/);
    try {
      officialPreflight({ repo: d, sha: head, receipt: rules });
    } catch (e) {
      expect(e).toBeInstanceOf(Refusal);
      expect(e.code).toBe(1);
    }
  });

  it('preflight succeeds on a clean checkout at the SHA and returns the declared sets and the map hash', () => {
    const { d, head } = repoWith('N = 5');
    const pre = officialPreflight({ repo: d, sha: head, receipt: head });
    expect(pre.sha).toBe(head);
    expect(pre.declaredSets).toEqual(declaredEntrySets(mkMap()));
    expect(pre.mapSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(pre.rulesFrozen.A).toEqual({ ancestor: true, sectionUnchanged: true });
  });

  it('refuses a SHA whose tree has no package map', () => {
    const d = makeRepo();
    dirs.push(d);
    const rules = commit(d, { files: { [ADR_PATH]: adr('N = 5') } });
    expect(() => officialPreflight({ repo: d, sha: rules, receipt: rules })).toThrow(/package-map/);
  });

  it('refuses a measured SHA that tracks build output (never a pre-existing dist)', () => {
    const { d, head } = repoWith('N = 5', { extra: { 'spike/pa-react/dist/index.js': 'old build\n' } });
    expect(() => extractSnapshot(d, head)).toThrow(/build output/);
  });
});

describe('sanitized environment', () => {
  const dirty = {
    PATH: '/bin',
    SystemRoot: 'C:/Windows',
    NODE_ENV: 'development',
    NODE_OPTIONS: '--require x',
    NODE_PATH: '/x',
    ESBUILD_BINARY_PATH: '/x/esbuild',
    VITE_FOO: '1',
    npm_config_registry: 'http://x',
    pnpm_config_store_dir: '/x',
    BROWSERSLIST: 'last 1 version',
    BROWSERSLIST_ENV: 'x',
  };

  it('is an allowlist: ambient resolution and bundler overrides are not passed on, NODE_ENV is production', () => {
    const env = officialEnv(dirty);
    expect(Object.keys(env).sort()).toEqual(['CI', 'NG_CLI_ANALYTICS', 'NODE_ENV', 'PATH', 'SystemRoot']);
    expect(env.NODE_ENV).toBe('production');
    expect(envIsSanitized(env)).toBe(true);
    expect(envIsSanitized(dirty)).toBe(false);
    expect(envIsSanitized({ PATH: 'x' })).toBe(false); // NODE_ENV must be production
    expect(envIsSanitized({ ...env, ESBUILD_BINARY_PATH: '/x' })).toBe(false);
  });

  it('the official child refuses to run in an environment that is not the sanitized allowlist', () => {
    const { d, head } = repoWith('N = 5');
    const r = spawnSync(process.execPath, [script, '--official-child', '--repo', d, '--sha', head], {
      encoding: 'utf8',
      env: { ...process.env, NODE_OPTIONS: '--no-warnings', NODE_ENV: 'development', ESBUILD_BINARY_PATH: '/nonexistent' },
    });
    expect(r.status).toBe(2);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/sanitized allowlist/);
  });
});

describe('snapshot and artifact binding', () => {
  it('verifySnapshot and assertInside reject another snapshot and an artifact outside the snapshot', () => {
    const { d, rules } = repoWith('N = 5');
    const snap = extractSnapshot(d, rules);
    try {
      verifySnapshot(snap, rules);
      expect(() => verifySnapshot(snap, 'a'.repeat(40))).toThrow(/not of the measured SHA/);
      expect(() => assertInside(snap, join(snap, 'spike', 'x', 'dist', 'index.js'))).not.toThrow();
      expect(() => assertInside(snap, join(tmpdir(), 'elsewhere', 'dist', 'index.js'))).toThrow(/outside/);
    } finally {
      removeSnapshot(snap);
    }
    expect(existsSync(snap)).toBe(false);
  });

  it('removeSnapshot refuses anything that is not a snapshot directory', () => {
    const other = mkdtempSync(join(tmpdir(), 'badgerds-notsnap-'));
    dirs.push(other);
    expect(() => removeSnapshot(other)).toThrow(/not a snapshot/);
  });

  it('detects artifact content substituted, added or removed inside the same snapshot after the build', () => {
    const root = mkdtempSync(join(tmpdir(), 'badgerds-hash-test-'));
    dirs.push(root);
    const pkg = join(root, 'spike', 'p');
    mkdirSync(join(pkg, 'dist', 'sub'), { recursive: true });
    writeFileSync(join(pkg, 'dist', 'index.js'), 'export const a = 1;\n');
    writeFileSync(join(pkg, 'dist', 'sub', 'x.js'), 'export const b = 2;\n');
    const recorded = recordArtifactHashes(root, [pkg]);
    expect(Object.keys(recorded).sort()).toEqual(['spike/p/dist/index.js', 'spike/p/dist/sub/x.js']);
    expect(() => verifyArtifactHashes(root, [pkg], recorded)).not.toThrow();
    writeFileSync(join(pkg, 'dist', 'sub', 'x.js'), 'export const b = 3;\n');
    expect(() => verifyArtifactHashes(root, [pkg], recorded)).toThrow(/x\.js changed/);
    writeFileSync(join(pkg, 'dist', 'sub', 'x.js'), 'export const b = 2;\n');
    writeFileSync(join(pkg, 'dist', 'extra.js'), 'x\n');
    expect(() => verifyArtifactHashes(root, [pkg], recorded)).toThrow(/extra\.js changed.*unexpected/);
  });
});

describe('dry run (injected measurers force official false)', () => {
  it('emits per-entry detail, provenance, and aggregates by sum of medians, max variation and summed lines and files', async () => {
    const { d, rules } = repoWith('N = 5');
    addDist(d);
    const { out, err, io } = capture();
    const code = await runMeasurements(['--dry-run', '--repo', d, '--rules-sha', rules], io, fakes);
    expect(err.join('')).toBe('');
    expect(code).toBe(0);
    const r = JSON.parse(out.join(''));
    expect(r.official).toBe(false);
    expect(r.mode).toBe('dry-run');
    expect(r.officialBlockers.join(' ')).toMatch(/dry run/);
    expect(r.officialBlockers.join(' ')).toMatch(/injected/);
    expect(r.rulesSha).toBe(rules);
    expect(r.runs).toBe(5);
    expect(r.measuredShas.A).toBe(r.measuredShas.B);
    expect(r.rulesFrozen.A).toEqual({ ancestor: true, sectionUnchanged: true });
    expect(Object.keys(r.approaches.A.entryPoints)).toEqual(['react:.', 'react:./input', 'angular:.', 'angular:./input']);
    expect(r.approaches.A.aggregate).toEqual({ weight: 6200, variation: 0.05, lines: 30, files: 6 });
    expect(r.approaches.B.aggregate.weight).toBe(14200);
    expect(r.provenance.entryPointSets.A).toEqual(r.provenance.entryPointSets.B);
    expect(r.provenance.declaredEntryPointSets.A).toEqual(r.provenance.entryPointSets.A);
    expect(r.provenance.packageMapSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(r.provenance.classification.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(r.bundlingPolicy.format).toBe('es');
    expect(r.tools.angularLinker.config.linkerJitMode).toBe(false);
    expect(r.environment.node).toBe(process.versions.node);
  });

  it('applies the Angular linker to A and B alike, and never to React', async () => {
    seen.length = 0;
    const { d, rules } = repoWith('N = 5');
    addDist(d);
    const { io } = capture();
    await runMeasurements(['--dry-run', '--repo', d, '--rules-sha', rules], io, fakes);
    const byPkg = (re) => seen.filter((s) => re.test(s.file)).map((s) => s.options.link);
    expect(byPkg(/pa-ng/)).toEqual([true, true]);
    expect(byPkg(/pb-ng/)).toEqual(byPkg(/pa-ng/));
    expect(byPkg(/pa-react|pb-react/).every((l) => l === false)).toBe(true);
    expect(seen.every((s) => s.runs === 5)).toBe(true);
  });

  it('reports a dirty tree and unequal declared sets as an official blocker', async () => {
    const { d, rules } = repoWith('N = 5', { map: mkMap(true) });
    addDist(d);
    writeFileSync(join(d, 'spike', 'pa-react', 'package.json'), '{"changed":true}');
    const { out, io } = capture();
    await runMeasurements(['--dry-run', '--repo', d, '--rules-sha', rules], io, fakes);
    const r = JSON.parse(out.join(''));
    expect(r.provenance.treeClean).toBe(false);
    expect(r.officialBlockers.join(' ')).toMatch(/entry-point sets/);
    expect(r.official).toBe(false);
  });

  it('records only the measurable variant, with the reason, when the other one has no build', async () => {
    const { d, rules } = repoWith('N = 5');
    addDist(d, ['pa-react', 'pa-ng']);
    const { out, io } = capture();
    await runMeasurements(['--dry-run', '--repo', d, '--rules-sha', rules], io, fakes);
    const r = JSON.parse(out.join(''));
    expect(r.approaches.B.unmeasured).toMatch(/built entry not found/);
    expect(r.approaches.B.entryPoints).toBeUndefined();
    expect(Object.keys(r.approaches.A.entryPoints)).toHaveLength(4);
  });

  it('refuses in dry run too when the rules section changed (nothing on stdout)', async () => {
    const d = makeRepo();
    dirs.push(d);
    const files = (rules) => ({ [ADR_PATH]: adr(rules), 'spike/package-map.json': JSON.stringify(mkMap()) });
    const rules = commit(d, { files: files('N = 5') });
    commit(d, { files: files('N = 7') });
    const { out, err, io } = capture();
    expect(await runMeasurements(['--dry-run', '--repo', d, '--rules-sha', rules], io, fakes)).toBe(1);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/sectionUnchanged: false/);
  });

  it('passes scenario and manual inputs through in the shape decide expects', async () => {
    const { d, rules } = repoWith('N = 5');
    addDist(d);
    const tmp = mkdtempSync(join(tmpdir(), 'badgerds-run-test-'));
    dirs.push(tmp);
    const scenarios = { A: { 'react-controlled': { value: true } }, B: {} };
    const manual = { A: { webview2Smoke: true }, B: {} };
    writeFileSync(join(tmp, 's.json'), JSON.stringify(scenarios));
    writeFileSync(join(tmp, 'm.json'), JSON.stringify(manual));
    const outFile = join(tmp, 'o.json');
    const { out, io } = capture();
    const code = await runMeasurements(
      ['--dry-run', '--repo', d, '--rules-sha', rules, '--scenarios', join(tmp, 's.json'), '--manual', join(tmp, 'm.json'), '--out', outFile],
      io,
      fakes,
    );
    expect(code).toBe(0);
    expect(out.join('')).toBe('');
    const r = JSON.parse(readFileSync(outFile, 'utf8'));
    expect(r.scenarios).toEqual(scenarios);
    expect(r.manual).toEqual(manual);
  });

  it('uses the author receipt as the fixed rules SHA', () => {
    expect(RULES_SHA).toBe('2070b81d1c59cac63b2628d9678a1f98ab06f082');
    expect(OFFICIAL_RUNS).toBe(5);
  });
});
