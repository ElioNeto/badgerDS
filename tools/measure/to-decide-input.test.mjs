import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decide, MODES, SCENARIO_IDS } from './decide.mjs';
import { toDecideInput } from './to-decide-input.mjs';
import { parseClassificationReference } from './classification-reference.mjs';

// the committed reference of this repository (the converter resolves it internally from the git blob)
const REF = parseClassificationReference(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'classification.sha256'), 'utf8'));
const conv = (m, s, mn, o = {}) => toDecideInput(m, s, mn, o);
const SETS = { A: { react: ['react:.'], angular: ['angular:./input'] }, B: { react: ['react:.'], angular: ['angular:./input'] } };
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
  rulesFrozen: { A: { ancestor: true, sectionUnchanged: true }, B: { ancestor: true, sectionUnchanged: true } },
  provenance: {
    sha: 's'.repeat(40),
    packageMapSha256: 'm',
    lockfileSha256: 'l',
    treeClean: true,
    declaredEntryPointSets: SETS,
    entryPointSets: SETS,
    classification: { source: 'measured-tree', sha256: REF },
  },
  approaches: {
    A: { entryPoints: { 'react:.': entry(bytes, lines, 2), 'angular:./input': entry(bytes, lines, 1) }, aggregate: {} },
    B: { entryPoints: { 'react:.': entry(bytes + 50, lines + 5, 3), 'angular:./input': entry(bytes + 50, lines + 5, 2) }, aggregate: {} },
  },
});
const allPass = () => Object.fromEntries(MODES.map((m) => [m, Object.fromEntries(SCENARIO_IDS.map((s) => [s, true]))]));
const manualOk = { webview2Smoke: true, screenReaderDialog: true, extraRuntimes: {} };

describe('toDecideInput', () => {
  it('maps entry points to the shape decide expects (compressedBytes = the N runs, lines, files)', () => {
    const input = conv(measurements(1000, 10), { A: allPass(), B: allPass() }, { A: manualOk, B: manualOk });
    expect(input.A.entryPoints['react:.']).toEqual({ compressedBytes: [1000, 1000, 1000, 1000, 1000], lines: 10, files: 2 });
    expect(input.A.scenarios).toEqual(allPass());
    expect(input.B.manual).toEqual(manualOk);
    expect(input.requiredRuntimes).toEqual([]);
  });

  it('feeds decide() and A wins on lower adaptation within weight tolerance', () => {
    const input = conv(measurements(1000, 10), { A: allPass(), B: allPass() }, { A: manualOk, B: manualOk });
    expect(decide(input)).toMatchObject({ outcome: 'winner', approach: 'A', reason: 'lower-adaptation' });
  });

  it('missing scenarios or manual evidence become empty results that count as failures', () => {
    const input = conv(measurements(1000, 10), { A: allPass() }, undefined);
    expect(input.B.scenarios).toEqual({});
    expect(input.B.manual).toEqual({});
    expect(decide(input)).toMatchObject({ outcome: 'author', reason: 'none-eligible' });
  });

  it('passes requestC, cAuthorized and requiredRuntimes through', () => {
    const input = conv(measurements(1000, 10), {}, {}, { requiredRuntimes: ['wkwebview'], requestC: true, cAuthorized: false });
    expect(input).toMatchObject({ requiredRuntimes: ['wkwebview'], requestC: true, cAuthorized: false });
  });

  it('rejects measurements without both approaches', () => {
    expect(() => conv({ ...measurements(1000, 10), approaches: { A: { entryPoints: {} } } }, {}, {})).toThrow(/approach/);
  });

  it('refuses anything that is not official, a dry run included, and says why', () => {
    const dry = { ...measurements(1000, 10), official: false, officialBlockers: ['dry run: not a clean snapshot'] };
    expect(() => conv(dry, {}, {})).toThrow(/not official.*dry run/);
    expect(() => conv({ ...measurements(1000, 10), official: undefined }, {}, {})).toThrow(/not official/);
    expect(() => conv({ ...measurements(1000, 10), runs: 3 }, {}, {})).toThrow(/N = 3/);
  });

  it('refuses an unproven gate, a dirty tree, unequal declared sets and measured sets that differ from the declared ones', () => {
    const base = measurements(1000, 10);
    const bad = (patch) => ({ ...base, ...patch, provenance: { ...base.provenance, ...(patch.provenance ?? {}) } });
    expect(() => conv(bad({ rulesFrozen: { A: { ancestor: true, sectionUnchanged: true }, B: { ancestor: true, sectionUnchanged: false } } }), {}, {})).toThrow(/rules gate.*B/);
    expect(() => conv(bad({ rulesFrozen: undefined }), {}, {})).toThrow(/rules gate/);
    expect(() => conv(bad({ provenance: { treeClean: false } }), {}, {})).toThrow(/not clean/);
    const unequal = { A: SETS.A, B: { ...SETS.B, react: ['react:.', 'react:./input'] } };
    expect(() => conv(bad({ provenance: { declaredEntryPointSets: unequal } }), {}, {})).toThrow(/declared entry-point sets.*react/);
    expect(() => conv(bad({ provenance: { declaredEntryPointSets: undefined } }), {}, {})).toThrow(/declared/);
    const other = { A: { ...SETS.A, react: ['react:./x'] }, B: SETS.B };
    expect(() => conv(bad({ provenance: { entryPointSets: other } }), {}, {})).toThrow(/differ from the declared/);
  });

  it('refuses a malformed or differing presented reference, and a measurement without a valid or with another digest', () => {
    const m = measurements(1000, 10);
    expect(() => toDecideInput(m, {}, {}, { classificationReference: 'abc' })).toThrow(/64 lowercase hex/);
    expect(() => toDecideInput(m, {}, {}, { classificationReference: 'X'.repeat(64) })).toThrow(/64 lowercase hex/);
    expect(() => toDecideInput(m, {}, {}, { classificationReference: 'd'.repeat(64) })).toThrow(/differs from the committed reference/);
    expect(() => toDecideInput(m, {}, {}, { classificationReference: { sha256: 'd'.repeat(64), official: true } })).toThrow(/differs from the committed reference/);
    const noDigest = { ...m, provenance: { ...m.provenance, classification: undefined } };
    expect(() => conv(noDigest, {}, {})).toThrow(/no valid classification sha256/);
    const badDigest = { ...m, provenance: { ...m.provenance, classification: { sha256: 'zz' } } };
    expect(() => conv(badDigest, {}, {})).toThrow(/no valid classification sha256/);
    const otherDigest = { ...m, provenance: { ...m.provenance, classification: { sha256: 'e'.repeat(64) } } };
    expect(() => conv(otherDigest, {}, {})).toThrow(/differs from the committed reference/);
  });

  it('the committed reference is the sha256 of the committed classification file', () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const digest = createHash('sha256').update(readFileSync(join(dir, 'adaptation-classification.json'))).digest('hex');
    expect(parseClassificationReference(readFileSync(join(dir, 'classification.sha256'), 'utf8'))).toBe(digest);
  });

  it('only the internally resolved committed reference is official; a caller flag or object changes nothing', () => {
    const m = measurements(1000, 10);
    expect(conv(m, {}, {}).provenance.official).toBe(true);
    expect(conv(m, {}, {}).provenance.classificationReference).toMatchObject({ sha256: REF, official: true, source: expect.stringMatching(/^committed tools\/measure\/classification\.sha256 at [0-9a-f]{40}$/) });
    const flipped = { sha256: REF, source: 'committed', official: true };
    expect(toDecideInput(m, {}, {}, { classificationReference: flipped }).provenance.official).toBe(false);
    flipped.official = false;
    expect(toDecideInput(m, {}, {}, { classificationReference: flipped }).provenance.official).toBe(false);
    expect(toDecideInput(m, {}, {}, { classificationReference: REF }).provenance.official).toBe(false);
  });

  it('preserves the validity metadata of the measurement', () => {
    const base2 = measurements(1000, 10);
    const input = conv(base2, {}, {});
    expect(input.provenance).toMatchObject({ rulesFrozen: base2.rulesFrozen, treeClean: true, declaredEntryPointSets: SETS, measuredEntryPointSets: SETS, classification: { source: 'measured-tree', sha256: REF }, official: true, sha: 's'.repeat(40), rulesSha: 'r'.repeat(40), runs: 5, mode: 'official', packageMapSha256: 'm' });
  });

  it('accepts a variant without measurements (evidence only) and decide takes the measurable one when the other is ineligible', () => {
    const m = measurements(1000, 10);
    m.approaches.B = { unmeasured: 'build failed: boom' };
    const input = conv(m, { A: allPass(), B: {} }, { A: manualOk, B: {} });
    expect(input.B).toEqual({ scenarios: {}, manual: {} });
    expect(input.provenance.unmeasured).toEqual({ B: 'build failed: boom' });
    expect(decide(input)).toMatchObject({ outcome: 'winner', approach: 'A', reason: 'only-eligible' });
  });

  it('keeps the error for an eligible variant without complete measurements', () => {
    const m = measurements(1000, 10);
    m.approaches.B = { unmeasured: 'build failed: boom' };
    const input = conv(m, { A: allPass(), B: allPass() }, { A: manualOk, B: manualOk });
    expect(() => decide(input)).toThrow(/entry points/);
  });
});
