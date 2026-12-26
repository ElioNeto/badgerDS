// The classification reference: strict parsing, committed-file reading, the converter CLI (no free path in
// official use) and the runner's loadClassification. Isolated temp repos and temp dirs only.
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commit, git, makeRepo, removeDir } from '../../scripts/test-helpers.mjs';
import { parseClassificationReference, readCommittedReference, readReferenceFile, REFERENCE_PATH } from './classification-reference.mjs';
import { loadClassification } from './run-measurements.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const H = 'a1'.repeat(32);
const NAME = 'adaptation-classification.json';
const COMMITTED = parseClassificationReference(readFileSync(join(here, 'classification.sha256'), 'utf8'));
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
    provenance: { sha: 's', treeClean: true, declaredEntryPointSets: SETS, entryPointSets: SETS, classification: { sha256: COMMITTED } },
    approaches: { A: { entryPoints: { 'react:.': ep } }, B: { entryPoints: { 'react:.': ep } } },
  };
  const cli = (args) => spawnSync(process.execPath, [join(here, 'to-decide-input.mjs'), ...args], { encoding: 'utf8' });

  it('without options the CLI resolves the committed blob itself and is official', () => {
    const d = tmp();
    writeFileSync(join(d, 'm.json'), JSON.stringify(m));
    const ok = cli(['--measurements', join(d, 'm.json')]);
    expect(ok.status).toBe(0);
    expect(JSON.parse(ok.stdout).provenance).toMatchObject({ official: true, classificationReference: { sha256: COMMITTED, official: true } });
  });

  it('--reference (tests and dry runs): equal to the committed blob gives a non-official output; a different or malformed one is refused', () => {
    const d = tmp();
    writeFileSync(join(d, 'm.json'), JSON.stringify(m));
    writeFileSync(join(d, 'ref'), `${COMMITTED}  ${NAME}\n`);
    const ok = cli(['--measurements', join(d, 'm.json'), '--reference', join(d, 'ref')]);
    expect(ok.status).toBe(0);
    expect(JSON.parse(ok.stdout).provenance).toMatchObject({ official: false, classificationReference: { sha256: COMMITTED, official: false } });
    writeFileSync(join(d, 'other'), `${H}  ${NAME}\n`);
    const other = cli(['--measurements', join(d, 'm.json'), '--reference', join(d, 'other')]);
    expect(other.status).toBe(1);
    expect(other.stderr).toMatch(/differs from the committed reference/);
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
  const committedWith = (files) => {
    const d = repo({ 'README.md': 'x\n', ...files });
    return { d, sha: git(d, ['rev-parse', 'HEAD']).trim() };
  };
  const snap = (files = {}) => {
    const d = tmp();
    for (const [rel, c] of Object.entries(files)) {
      mkdirSync(dirname(join(d, rel)), { recursive: true });
      writeFileSync(join(d, rel), c);
    }
    return d;
  };
  const CLASS = 'tools/measure/adaptation-classification.json';

  it('official: a commit that carries the pair is read from its blobs, not from the snapshot files', () => {
    const { d, sha } = committedWith({ [CLASS]: classification, [REFERENCE_PATH]: `${digest}  ${NAME}\n` });
    const root = snap({ [CLASS]: '{"tampered": {}}\n', [REFERENCE_PATH]: `${'0'.repeat(64)}  ${NAME}\n` });
    const r = loadClassification(root, { official: true, repo: d, sha });
    expect(r).toMatchObject({ source: 'measured-commit', sha256: digest, data: { x: {} }, reference: { sha256: digest, official: true } });
  });

  it('official: a committed pair that does not match, a missing or malformed committed reference are refused', () => {
    const a = committedWith({ [CLASS]: classification, [REFERENCE_PATH]: `${'0'.repeat(64)}  ${NAME}\n` });
    expect(() => loadClassification(snap(), { official: true, repo: a.d, sha: a.sha })).toThrow(/differs from the committed reference/);
    const b = committedWith({ [CLASS]: classification });
    expect(() => loadClassification(snap(), { official: true, repo: b.d, sha: b.sha })).toThrow(/carries the classification but not/);
    const c = committedWith({ [CLASS]: classification, [REFERENCE_PATH]: `${digest}  ${NAME}\nx` });
    expect(() => loadClassification(snap(), { official: true, repo: c.d, sha: c.sha })).toThrow(/must contain exactly/);
  });

  it('official: a pair present in the snapshot but not in the commit is refused; absent everywhere, the harness commit blobs are used', () => {
    const { d, sha } = committedWith({});
    const root = snap({ [CLASS]: classification, [REFERENCE_PATH]: `${digest}  ${NAME}\n` });
    expect(() => loadClassification(root, { official: true, repo: d, sha })).toThrow(/present in the snapshot but not in the measured commit/);
    const r = loadClassification(snap(), { official: true, repo: d, sha });
    expect(r).toMatchObject({ source: 'harness-commit', sha256: COMMITTED, reference: { sha256: COMMITTED, official: true } });
  });

  it('a dry run records the reference problem instead of refusing', () => {
    const r = loadClassification(snap({ [CLASS]: classification, [REFERENCE_PATH]: `${digest}  ${NAME}\r\n` }), { official: false });
    expect(r.reference.error).toMatch(/must contain exactly/);
  });
});
