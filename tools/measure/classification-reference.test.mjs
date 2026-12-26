// The classification reference: strict parsing, committed-file reading, the converter CLI (no free path in
// official use) and the runner's loadClassification. Isolated temp repos and temp dirs only.
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commit, makeRepo, removeDir } from '../../scripts/test-helpers.mjs';
import { parseClassificationReference, readCommittedReference, readReferenceFile, REFERENCE_PATH } from './classification-reference.mjs';
import { loadClassification } from './run-measurements.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const H = 'a1'.repeat(32);
const NAME = 'adaptation-classification.json';
const dirs = [];
afterEach(() => {
  while (dirs.length) removeDir(dirs.pop());
});
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'badgerds-ref-'));
  dirs.push(d);
  return d;
};
const repo = (files) => {
  const d = makeRepo();
  dirs.push(d);
  commit(d, { files });
  return d;
};

describe('parseClassificationReference (strict)', () => {
  it('accepts exactly "<64 hex>  adaptation-classification.json" with or without one trailing LF', () => {
    expect(parseClassificationReference(`${H}  ${NAME}\n`)).toBe(H);
    expect(parseClassificationReference(`${H}  ${NAME}`)).toBe(H);
  });

  it.each([
    ['trailing garbage glued to a valid hash', `${H}zz  ${NAME}\n`],
    ['a trailing token after the file name', `${H}  ${NAME} extra\n`],
    ['trailing text after the newline', `${H}  ${NAME}\nextra`],
    ['two trailing newlines', `${H}  ${NAME}\n\n`],
    ['a second line', `${H}  ${NAME}\n${H}  ${NAME}\n`],
    ['uppercase hex', `${H.toUpperCase()}  ${NAME}\n`],
    ['a wrong file name', `${H}  other.json\n`],
    ['an empty file', ''],
    ['CRLF', `${H}  ${NAME}\r\n`],
    ['the hash alone (no file name)', `${H}\n`],
    ['one space instead of two', `${H} ${NAME}\n`],
    ['a short hash', `${H.slice(2)}  ${NAME}\n`],
    ['a leading space', ` ${H}  ${NAME}\n`],
  ])('refuses %s', (_label, text) => {
    expect(() => parseClassificationReference(text)).toThrow(/must contain exactly/);
  });

  it('the committed reference of this repository is in the strict form and pins the committed classification', () => {
    const digest = createHash('sha256').update(readFileSync(join(here, NAME))).digest('hex');
    expect(parseClassificationReference(readFileSync(join(here, 'classification.sha256'), 'utf8'))).toBe(digest);
  });
});

describe('readCommittedReference', () => {
  it('reads the bytes committed at HEAD and marks them official', () => {
    const d = repo({ [REFERENCE_PATH]: `${H}  ${NAME}\n` });
    const r = readCommittedReference(d);
    expect(r).toMatchObject({ sha256: H, official: true });
    expect(r.source).toMatch(/^committed tools\/measure\/classification\.sha256 at [0-9a-f]{40}$/);
  });

  it('refuses a locally modified reference, an uncommitted one and a malformed committed one', () => {
    const d = repo({ [REFERENCE_PATH]: `${H}  ${NAME}\n` });
    writeFileSync(join(d, ...REFERENCE_PATH.split('/')), `${'b2'.repeat(32)}  ${NAME}\n`);
    expect(() => readCommittedReference(d)).toThrow(/uncommitted changes/);

    const e = repo({ 'README.md': 'x\n' });
    mkdirSync(join(e, 'tools', 'measure'), { recursive: true });
    writeFileSync(join(e, ...REFERENCE_PATH.split('/')), `${H}  ${NAME}\n`);
    expect(() => readCommittedReference(e)).toThrow(/uncommitted changes/);

    const f = repo({ 'README.md': 'x\n' });
    expect(() => readCommittedReference(f)).toThrow(/not committed/);

    const g = repo({ [REFERENCE_PATH]: `${H}  ${NAME}\ngarbage\n` });
    expect(() => readCommittedReference(g)).toThrow(/must contain exactly/);
  });

  it('a reference file given explicitly is parsed as strictly and is never official', () => {
    const d = tmp();
    writeFileSync(join(d, 'ref'), `${H}  ${NAME}\n`);
    expect(readReferenceFile(join(d, 'ref'))).toMatchObject({ sha256: H, official: false });
    writeFileSync(join(d, 'bad'), `${H}  ${NAME}\r\n`);
    expect(() => readReferenceFile(join(d, 'bad'))).toThrow(/must contain exactly/);
  });
});

describe('converter CLI', () => {
  const SETS = { A: { react: ['react:.'] }, B: { react: ['react:.'] } };
  const ep = { runsBytes: [1, 1, 1, 1, 1], lines: 1, files: 1 };
  const m = {
    official: true,
    runs: 5,
    mode: 'official',
    rulesFrozen: { A: { ancestor: true, sectionUnchanged: true }, B: { ancestor: true, sectionUnchanged: true } },
    provenance: { sha: 's', treeClean: true, declaredEntryPointSets: SETS, entryPointSets: SETS, classification: { sha256: H } },
    approaches: { A: { entryPoints: { 'react:.': ep } }, B: { entryPoints: { 'react:.': ep } } },
  };
  const cli = (args) => spawnSync(process.execPath, [join(here, 'to-decide-input.mjs'), ...args], { encoding: 'utf8' });

  it('--reference (tests and dry runs) marks the output not official; a malformed one is refused, not truncated', () => {
    const d = tmp();
    writeFileSync(join(d, 'm.json'), JSON.stringify(m));
    writeFileSync(join(d, 'ref'), `${H}  ${NAME}\n`);
    const ok = cli(['--measurements', join(d, 'm.json'), '--reference', join(d, 'ref')]);
    expect(ok.status).toBe(0);
    expect(JSON.parse(ok.stdout).provenance).toMatchObject({ official: false, classificationReference: { sha256: H, official: false } });
    writeFileSync(join(d, 'trunc'), `${H}  ${NAME} trailing\n`);
    const bad = cli(['--measurements', join(d, 'm.json'), '--reference', join(d, 'trunc')]);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toMatch(/must contain exactly/);
  });

  it('the former free path option is gone', () => {
    const d = tmp();
    writeFileSync(join(d, 'm.json'), JSON.stringify(m));
    writeFileSync(join(d, 'ref'), `${H}  ${NAME}\n`);
    const r = cli(['--measurements', join(d, 'm.json'), '--classification-reference', join(d, 'ref')]);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/unknown argument/);
  });
});

describe('loadClassification', () => {
  const classification = '{"x": {}}\n';
  const digest = createHash('sha256').update(classification).digest('hex');
  const tree = (ref) => {
    const d = tmp();
    mkdirSync(join(d, 'tools', 'measure'), { recursive: true });
    writeFileSync(join(d, 'tools', 'measure', NAME), classification);
    if (ref !== undefined) writeFileSync(join(d, ...REFERENCE_PATH.split('/')), ref);
    return d;
  };

  it('a measured tree that carries the classification must carry its strict reference (official refuses otherwise)', () => {
    const ok = loadClassification(tree(`${digest}  ${NAME}\n`), { official: true });
    expect(ok).toMatchObject({ source: 'measured-tree', sha256: digest, reference: { sha256: digest, official: true } });
    expect(() => loadClassification(tree(undefined), { official: true })).toThrow(/carries the classification but not/);
    expect(() => loadClassification(tree(`${digest}  ${NAME}\nx`), { official: true })).toThrow(/must contain exactly/);
    expect(() => loadClassification(tree(`${'0'.repeat(64)}  ${NAME}\n`), { official: true })).toThrow(/differs from the versioned reference/);
  });

  it('a dry run records the reference problem instead of refusing', () => {
    const r = loadClassification(tree(`${digest}  ${NAME}\r\n`), { official: false });
    expect(r.reference.error).toMatch(/must contain exactly/);
  });
});
