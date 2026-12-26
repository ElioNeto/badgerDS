// Runner: gate on the frozen rules (isolated temp git repo) and aggregation with injected measurers.
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { commit, makeRepo, removeDir } from '../../scripts/test-helpers.mjs';
import { ADR_PATH } from './check-rules-frozen.mjs';
import { RULES_SHA, runMeasurements } from './run-measurements.mjs';

const adr = (rules) => `# ADR 0001\n\n## Regras pré-registradas\n\n${rules}\n`;
const dirs = [];
afterEach(() => {
  while (dirs.length) removeDir(dirs.pop());
});

const map = {
  implementations: {
    'a-lit': { react: 'pa-react', angular: 'pa-ng' },
    b: { react: 'pb-react', angular: 'pb-ng' },
  },
  packages: Object.fromEntries(
    ['pa-react', 'pa-ng', 'pb-react', 'pb-ng'].map((n) => [
      n,
      {
        workspace: `spike/${n}`,
        exports: { '.': { import: './dist/index.js' }, './input': { import: './dist/input/index.js' } },
        dependencies: {},
      },
    ]),
  ),
};

function repoWith(rulesBefore, rulesAfter) {
  const d = makeRepo();
  dirs.push(d);
  const files = { [ADR_PATH]: adr(rulesBefore), 'spike/package-map.json': JSON.stringify(map) };
  for (const n of Object.keys(map.packages)) files[`spike/${n}/package.json`] = '{}';
  const rules = commit(d, { files });
  const head = rulesAfter === undefined ? rules : commit(d, { files: { [ADR_PATH]: adr(rulesAfter) } });
  return { d, rules, head };
}

function capture() {
  const out = [];
  const err = [];
  return { out, err, io: { stdout: (s) => out.push(s), stderr: (s) => err.push(s) } };
}

// bytes depend on the package and the entry so aggregates are checkable by hand
const fakeBundle = async (file) => {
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
  unassigned: [],
  identicalInGraph: [],
  outside: [],
});

describe('runMeasurements', () => {
  it('refuses with sectionUnchanged false and says so', async () => {
    const { d, rules } = repoWith('N = 5', 'N = 7');
    const { out, err, io } = capture();
    const code = await runMeasurements(['--repo', d, '--rules-sha', rules], io, { measureBundle: fakeBundle, measureAdaptation: fakeAdapt });
    expect(code).toBe(1);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/sectionUnchanged: false/);
  });

  it('refuses when the measured SHA does not descend from the rules SHA', async () => {
    const { d, head } = repoWith('N = 5', 'N = 5\n\nmore');
    const { out, err, io } = capture();
    // the rules SHA is the head and the measured tree is an ancestor-less pretend: use head as rules, parent as measured
    const code = await runMeasurements(['--repo', d, '--rules-sha', head, '--measured-sha', `${head}~1`], io, { measureBundle: fakeBundle, measureAdaptation: fakeAdapt });
    expect(code).toBe(1);
    expect(out.join('')).toBe('');
    expect(err.join('')).toMatch(/ancestor: false/);
  });

  it('emits per-entry detail and aggregates by sum of medians, max variation and summed lines and files', async () => {
    const { d, rules } = repoWith('N = 5');
    const { out, err, io } = capture();
    const code = await runMeasurements(['--repo', d, '--rules-sha', rules, '--runs', '5'], io, { measureBundle: fakeBundle, measureAdaptation: fakeAdapt });
    expect(err.join('')).toBe('');
    expect(code).toBe(0);
    const r = JSON.parse(out.join(''));
    expect(r.rulesSha).toBe(rules);
    expect(r.runs).toBe(5);
    expect(r.measuredShas.A).toBe(r.measuredShas.B);
    expect(r.rulesFrozen.A).toEqual({ ancestor: true, sectionUnchanged: true });
    expect(Object.keys(r.approaches.A.entryPoints)).toEqual(['react:.', 'react:./input', 'angular:.', 'angular:./input']);
    expect(Object.keys(r.approaches.B.entryPoints)).toEqual(Object.keys(r.approaches.A.entryPoints));
    // A: react 1000 + 1100, angular 2000 + 2100
    expect(r.approaches.A.aggregate).toEqual({ weight: 6200, variation: 0.05, lines: 30, files: 6 });
    // B: react 3000 + 3100, angular 4000 + 4100
    expect(r.approaches.B.aggregate.weight).toBe(14200);
    const ep = r.approaches.A.entryPoints['react:./input'];
    expect(ep).toMatchObject({ framework: 'react', package: 'pa-react', entry: './input', compressedBytes: 1100, lines: 5, files: 1 });
    expect(ep.runsBytes).toHaveLength(5);
    expect(r.tools.compressor).toMatch(/brotli/i);
    expect(typeof r.date).toBe('string');
    expect(r.environment.node).toBe(process.versions.node);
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
      ['--repo', d, '--rules-sha', rules, '--scenarios', join(tmp, 's.json'), '--manual', join(tmp, 'm.json'), '--out', outFile],
      io,
      { measureBundle: fakeBundle, measureAdaptation: fakeAdapt },
    );
    expect(code).toBe(0);
    expect(out.join('')).toBe('');
    const r = JSON.parse(readFileSync(outFile, 'utf8'));
    expect(r.scenarios).toEqual(scenarios);
    expect(r.manual).toEqual(manual);
  });

  it('uses the author receipt as the default rules SHA', () => {
    expect(RULES_SHA).toBe('2070b81d1c59cac63b2628d9678a1f98ab06f082');
  });
});
