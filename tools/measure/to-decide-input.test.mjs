import { describe, expect, it } from 'vitest';
import { decide, MODES, SCENARIO_IDS } from './decide.mjs';
import { toDecideInput } from './to-decide-input.mjs';

const entry = (base, lines, files) => ({
  framework: 'react',
  compressedBytes: base,
  runsBytes: [base, base, base, base, base],
  variation: 0,
  lines,
  files,
});
const measurements = (bytes, lines) => ({
  official: true,
  runs: 5,
  mode: 'official',
  rulesSha: 'r'.repeat(40),
  measuredShas: { A: 's'.repeat(40), B: 's'.repeat(40) },
  provenance: { sha: 's'.repeat(40), packageMapSha256: 'm', lockfileSha256: 'l' },
  approaches: {
    A: { entryPoints: { 'react:.': entry(bytes, lines, 2), 'angular:./input': entry(bytes, lines, 1) }, aggregate: {} },
    B: { entryPoints: { 'react:.': entry(bytes + 50, lines + 5, 3), 'angular:./input': entry(bytes + 50, lines + 5, 2) }, aggregate: {} },
  },
});
const allPass = () => Object.fromEntries(MODES.map((m) => [m, Object.fromEntries(SCENARIO_IDS.map((s) => [s, true]))]));
const manualOk = { webview2Smoke: true, screenReaderDialog: true, extraRuntimes: {} };

describe('toDecideInput', () => {
  it('maps entry points to the shape decide expects (compressedBytes = the N runs, lines, files)', () => {
    const input = toDecideInput(measurements(1000, 10), { A: allPass(), B: allPass() }, { A: manualOk, B: manualOk });
    expect(input.A.entryPoints['react:.']).toEqual({ compressedBytes: [1000, 1000, 1000, 1000, 1000], lines: 10, files: 2 });
    expect(input.A.scenarios).toEqual(allPass());
    expect(input.B.manual).toEqual(manualOk);
    expect(input.requiredRuntimes).toEqual([]);
  });

  it('feeds decide() and A wins on lower adaptation within weight tolerance', () => {
    const input = toDecideInput(measurements(1000, 10), { A: allPass(), B: allPass() }, { A: manualOk, B: manualOk });
    expect(decide(input)).toMatchObject({ outcome: 'winner', approach: 'A', reason: 'lower-adaptation' });
  });

  it('missing scenarios or manual evidence become empty results that count as failures', () => {
    const input = toDecideInput(measurements(1000, 10), { A: allPass() }, undefined);
    expect(input.B.scenarios).toEqual({});
    expect(input.B.manual).toEqual({});
    expect(decide(input)).toMatchObject({ outcome: 'author', reason: 'none-eligible' });
  });

  it('passes requestC, cAuthorized and requiredRuntimes through', () => {
    const input = toDecideInput(measurements(1000, 10), {}, {}, { requiredRuntimes: ['wkwebview'], requestC: true, cAuthorized: false });
    expect(input).toMatchObject({ requiredRuntimes: ['wkwebview'], requestC: true, cAuthorized: false });
  });

  it('rejects measurements without both approaches', () => {
    expect(() => toDecideInput({ official: true, runs: 5, approaches: { A: { entryPoints: {} } } }, {}, {})).toThrow(/approach/);
  });

  it('refuses anything that is not official, a dry run included, and says why', () => {
    const dry = { ...measurements(1000, 10), official: false, officialBlockers: ['dry run: not a clean snapshot'] };
    expect(() => toDecideInput(dry, {}, {})).toThrow(/not official.*dry run/);
    expect(() => toDecideInput({ ...measurements(1000, 10), official: undefined }, {}, {})).toThrow(/not official/);
    expect(() => toDecideInput({ ...measurements(1000, 10), runs: 3 }, {}, {})).toThrow(/N = 3/);
  });

  it('preserves the validity metadata of the measurement', () => {
    const input = toDecideInput(measurements(1000, 10), {}, {});
    expect(input.provenance).toMatchObject({ official: true, sha: 's'.repeat(40), rulesSha: 'r'.repeat(40), runs: 5, mode: 'official', packageMapSha256: 'm' });
  });

  it('accepts a variant without measurements (evidence only) and decide takes the measurable one when the other is ineligible', () => {
    const m = measurements(1000, 10);
    m.approaches.B = { unmeasured: 'build failed: boom' };
    const input = toDecideInput(m, { A: allPass(), B: {} }, { A: manualOk, B: {} });
    expect(input.B).toEqual({ scenarios: {}, manual: {} });
    expect(input.provenance.unmeasured).toEqual({ B: 'build failed: boom' });
    expect(decide(input)).toMatchObject({ outcome: 'winner', approach: 'A', reason: 'only-eligible' });
  });

  it('keeps the error for an eligible variant without complete measurements', () => {
    const m = measurements(1000, 10);
    m.approaches.B = { unmeasured: 'build failed: boom' };
    const input = toDecideInput(m, { A: allPass(), B: allPass() }, { A: manualOk, B: manualOk });
    expect(() => decide(input)).toThrow(/entry points/);
  });
});
