// Runner: provenance, the rules gate (isolated temp git repos), official-flag blockers and aggregation, with
// injected measurers. Injected measurers can never produce an official run; the real path is covered by
// tools/measure/integration-check.mjs (slow, not part of vitest run).
import { afterEach, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commit, makeRepo, removeDir } from '../../scripts/test-helpers.mjs';
import { ADR_PATH } from './check-rules-frozen.mjs';
import { OFFICIAL_RUNS, officialBlockers, RULES_SHA, runMeasurements } from './run-measurements.mjs';
import { assertInside, extractSnapshot, removeSnapshot, verifySnapshot } from './snapshot.mjs';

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

function repoWith(rulesBefore, rulesAfter, { map = mkMap(), extra = {} } = {}) {
  const d = makeRepo();
  dirs.push(d);
  const files = { [ADR_PATH]: adr(rulesBefore), 'spike/package-map.json': JSON.stringify(map), ...extra };
  for (const n of NAMES) files[`spike/${n}/package.json`] = '{}';
  const rules = commit(d, { files });
  const head = rulesAfter === undefined ? rules : commit(d, { files: { [ADR_PATH]: adr(rulesAfter) } });
  return { d, rules, head };
}

function capture() {
  const out = [];
  const err = [];
  return { out, err, io: { stdout: (s) => out.push(s), stderr: (s) => err.push(s) } };
}

const seen = [];
// bytes depend on the package and the entry so aggregates are checkable by hand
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
// official-mode snapshot without install or build: the exact tree of the SHA, as the default preparation extracts it
const prepare = (buildFailures) => async (repo, sha) => ({ root: extractSnapshot(repo, sha), buildFailures: buildFailures ?? { A: null, B: null } });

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
  ])('blocks on %s', (_n, patch, re) => {
    const b = officialBlockers({ ...good, ...patch });
    expect(b).toHaveLength(1);
    expect(b[0]).toMatch(re);
  });
});

describe('argument and gate refusals', () => {
  it('official mode needs --sha and --repo, N = 5, the fixed receipt and the tree own package map', async () => {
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
      expect(await runMeasurements(argv, io, fakes), argv.join(' ')).toBe(2);
      expect(out.join('')).toBe('');
      expect(err.join('')).not.toBe('');
    }
  });

  it('refuses a SHA that does not exist', async () => {
    const { d } = repoWith('N = 5');
    const { out, err, io } = capture();
    const code = await runMeasurements(['--repo', d, '--sha', 'f'.repeat(40)], io, { ...fakes, prepareSnapshot: prepare() });
    expect(code).toBe(2);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/not found/);
  });

  it('refuses with sectionUnchanged false and says so (official mode, nothing built)', async () => {
    const { d, rules, head } = repoWith('N = 5', 'N = 7');
    const { out, err, io } = capture();
    let prepared = false;
    const code = await runMeasurements(['--repo', d, '--sha', head], io, {
      ...fakes,
      rulesSha: rules,
      prepareSnapshot: async () => ((prepared = true), { root: '' }),
    });
    expect(code).toBe(1);
    expect(prepared).toBe(false);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/sectionUnchanged: false/);
  });

  it('refuses when the measured SHA does not descend from the rules SHA', async () => {
    const { d, head } = repoWith('N = 5', 'N = 5\n\nmore');
    const { out, err, io } = capture();
    const code = await runMeasurements(['--repo', d, '--sha', `${head}~1`], io, { ...fakes, rulesSha: head });
    expect(code).toBe(1);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/ancestor: false/);
  });

  it('refuses a SHA whose tree has no package map (the probe that labelled a map-less commit)', async () => {
    const d = makeRepo();
    dirs.push(d);
    const rules = commit(d, { files: { [ADR_PATH]: adr('N = 5') } });
    const { out, err, io } = capture();
    const code = await runMeasurements(['--repo', d, '--sha', rules], io, { ...fakes, rulesSha: rules, prepareSnapshot: prepare() });
    expect(code).toBe(2);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/package-map/);
  });

  it('refuses a measured SHA that tracks build output (never a pre-existing dist)', async () => {
    const { d, head } = repoWith('N = 5', undefined, { extra: { 'spike/pa-react/dist/index.js': 'old build\n' } });
    expect(() => extractSnapshot(d, head)).toThrow(/build output/);
    const { out, err, io } = capture();
    const code = await runMeasurements(['--repo', d, '--sha', head], io, { ...fakes, rulesSha: head, prepareSnapshot: prepare() });
    expect(code).toBe(2);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/build output/);
  });
});

describe('snapshot binding', () => {
  it('a valid SHA paired with a snapshot of another commit is refused', async () => {
    const { d, rules } = repoWith('N = 5');
    const head = commit(d, { files: { 'other.txt': 'later\n' }, message: 'later' });
    const { out, err, io } = capture();
    // the preparation returns the tree of the rules commit although the head was asked for
    const code = await runMeasurements(['--repo', d, '--sha', head], io, {
      ...fakes,
      rulesSha: rules,
      prepareSnapshot: async (repo) => ({ root: extractSnapshot(repo, rules) }),
    });
    expect(code).toBe(2);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/not of the measured SHA/);
  });

  it('verifySnapshot and assertInside reject another snapshot and an artifact outside the snapshot', () => {
    const { d, rules } = repoWith('N = 5');
    const snap = extractSnapshot(d, rules);
    try {
      verifySnapshot(snap, rules);
      expect(() => verifySnapshot(snap, 'a'.repeat(40))).toThrow(/not of the measured SHA/);
      expect(() => assertInside(snap, join(snap, 'spike', 'x', 'dist', 'index.js'))).not.toThrow();
      expect(() => assertInside(snap, join(tmpdir(), 'elsewhere', 'dist', 'index.js'))).toThrow(/outside/);
      expect(() => assertInside(snap, join(snap, '..', 'other', 'index.js'))).toThrow(/outside/);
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

  it('the snapshot is removed after the run and the output says it was bound to the SHA', async () => {
    const { d, rules } = repoWith('N = 5');
    const { out, io } = capture();
    let root;
    const code = await runMeasurements(['--repo', d, '--sha', rules], io, {
      ...fakes,
      rulesSha: rules,
      prepareSnapshot: async (repo, sha) => ((root = extractSnapshot(repo, sha)), { root }),
    });
    const r = JSON.parse(out.join(''));
    expect(code).toBe(1); // injected measurers: emitted, but never official
    expect(r.official).toBe(false);
    expect(r.officialBlockers.join(' ')).toMatch(/injected/);
    expect(r.mode).toBe('official');
    expect(r.provenance.sha).toBe(rules);
    expect(r.provenance.snapshot).toMatch(/checkout-index/);
    expect(r.provenance.treeClean).toBe(true);
    expect(existsSync(root)).toBe(false);
  });
});

describe('dry run', () => {
  it('emits per-entry detail, official false, and aggregates by sum of medians, max variation and summed lines and files', async () => {
    const { d, rules } = repoWith('N = 5');
    const { out, err, io } = capture();
    const code = await runMeasurements(['--dry-run', '--repo', d, '--rules-sha', rules], io, fakes);
    expect(err.join('')).toBe('');
    expect(code).toBe(0);
    const r = JSON.parse(out.join(''));
    expect(r.official).toBe(false);
    expect(r.mode).toBe('dry-run');
    expect(r.officialBlockers.join(' ')).toMatch(/dry run/);
    expect(r.rulesSha).toBe(rules);
    expect(r.runs).toBe(5);
    expect(r.measuredShas.A).toBe(r.measuredShas.B);
    expect(r.rulesFrozen.A).toEqual({ ancestor: true, sectionUnchanged: true });
    expect(Object.keys(r.approaches.A.entryPoints)).toEqual(['react:.', 'react:./input', 'angular:.', 'angular:./input']);
    expect(Object.keys(r.approaches.B.entryPoints)).toEqual(Object.keys(r.approaches.A.entryPoints));
    expect(r.approaches.A.aggregate).toEqual({ weight: 6200, variation: 0.05, lines: 30, files: 6 });
    expect(r.approaches.B.aggregate.weight).toBe(14200);
    const ep = r.approaches.A.entryPoints['react:./input'];
    expect(ep).toMatchObject({ framework: 'react', package: 'pa-react', entry: './input', compressedBytes: 1100, lines: 5, files: 1 });
    expect(r.provenance.entryPointSets.A).toEqual(r.provenance.entryPointSets.B);
    expect(r.provenance.packageMapSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(r.bundlingPolicy.format).toBe('es');
    expect(r.tools.angularLinker.config.linkerJitMode).toBe(false);
    expect(r.tools.compressor).toMatch(/brotli/i);
    expect(r.environment.node).toBe(process.versions.node);
  });

  it('applies the Angular linker to A and B alike, and never to React', async () => {
    seen.length = 0;
    const { d, rules } = repoWith('N = 5');
    const { io } = capture();
    await runMeasurements(['--dry-run', '--repo', d, '--rules-sha', rules], io, fakes);
    const byPkg = (re) => seen.filter((s) => re.test(s.file)).map((s) => s.options.link);
    expect(byPkg(/pa-ng/)).toEqual([true, true]);
    expect(byPkg(/pb-ng/)).toEqual(byPkg(/pa-ng/));
    expect(byPkg(/pa-react|pb-react/).every((l) => l === false)).toBe(true);
    expect(seen.every((s) => s.runs === 5)).toBe(true);
  });

  it('reports a dirty tree and records unequal entry-point sets as an official blocker', async () => {
    const { d, rules } = repoWith('N = 5', undefined, { map: mkMap(true) });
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
    const { out, io } = capture();
    await runMeasurements(['--repo', d, '--sha', rules], io, {
      ...fakes,
      rulesSha: rules,
      prepareSnapshot: prepare({ A: null, B: 'boom: tsc failed\nmore' }),
    });
    const r = JSON.parse(out.join(''));
    expect(r.approaches.B.unmeasured).toMatch(/boom/);
    expect(r.approaches.B.entryPoints).toBeUndefined();
    expect(Object.keys(r.approaches.A.entryPoints)).toHaveLength(4);
  });

  it('passes scenario and manual inputs through in the shape decide expects', async () => {
    const { d, rules } = repoWith('N = 5');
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
