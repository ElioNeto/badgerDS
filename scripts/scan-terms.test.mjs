import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLineCounter, scan, scanRange } from './scan-terms.mjs';
import { commit, git, makeRepo, removeDir } from './test-helpers.mjs';

const TERM = 'zzz-synthetic-term';
const dirs = [];
const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'badgerds-scan-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  while (dirs.length) removeDir(dirs.pop());
});

function fixture(contents) {
  const d = tmp();
  const terms = join(d, 'terms.txt');
  writeFileSync(terms, `# lista sintetica\n${TERM}\n`);
  const files = contents.map((c, i) => {
    const f = join(d, `f${i}.txt`);
    writeFileSync(f, c);
    return f;
  });
  return { terms, files };
}

describe('scan-terms', () => {
  it('fails when the terms file is absent', async () => {
    const { files } = fixture(['clean\n']);
    expect(await scan(files, undefined)).toEqual({ pass: false, count: 0 });
    expect(await scan(files, join(tmpdir(), 'does-not-exist-terms.txt'))).toEqual({ pass: false, count: 0 });
  });

  it('returns pass false and count 2 for two hits', async () => {
    const { terms, files } = fixture([`a ${TERM} b\n`, `ok\n${TERM.toUpperCase()}\n`]);
    expect(await scan(files, terms)).toEqual({ pass: false, count: 2 });
  });

  it('passes with count 0 when clean', async () => {
    const { terms, files } = fixture(['clean\n']);
    expect(await scan(files, terms)).toEqual({ pass: true, count: 0 });
  });

  it('never includes the matched term in the returned value, stdout or stderr', async () => {
    const { terms, files } = fixture([`a ${TERM} b\n`, `${TERM}\n`]);
    const value = await scan(files, terms);
    expect(JSON.stringify(value)).not.toContain(TERM);
    const cli = fileURLToPath(new URL('./scan-terms.mjs', import.meta.url));
    const pathArgs = files.flatMap((f) => ['--path', f]);
    const p = spawnSync(process.execPath, [cli, '--terms-file', terms, ...pathArgs], { encoding: 'utf8' });
    expect(p.status).toBe(1);
    expect((p.stdout + p.stderr).toLowerCase()).not.toContain(TERM);
    expect(p.stdout).toMatch(/FAIL/);
    const q = spawnSync(process.execPath, [cli, ...pathArgs], {
      encoding: 'utf8',
      env: { ...process.env, TERMS_FILE: '' },
    });
    expect(q.status).toBe(1);
  });

  it('fails when a path cannot be read', async () => {
    const { terms, files } = fixture(['clean\n']);
    const r = await scan([...files, join(tmpdir(), 'badgerds-missing-path')], terms);
    expect(r.pass).toBe(false);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('fails on an unreadable file', async () => {
    const { terms, files } = fixture(['clean\n']);
    chmodSync(files[0], 0o000);
    expect((await scan(files, terms)).pass).toBe(false);
  });

  it('covers content introduced only by a merge conflict resolution', async () => {
    const d = makeRepo();
    dirs.push(d);
    const { terms } = fixture(['clean\n']);
    commit(d, { files: { 'f.txt': 'base\n' } });
    git(d, ['checkout', '-q', '-b', 'side']);
    commit(d, { files: { 'f.txt': 'side\n' } });
    git(d, ['checkout', '-q', 'main']);
    commit(d, { files: { 'f.txt': 'mainline\n' } });
    try {
      git(d, ['merge', '--no-commit', 'side']);
    } catch {
      // conflito esperado
    }
    writeFileSync(join(d, 'f.txt'), `resolved ${TERM}\n`);
    git(d, ['add', '-A']);
    git(d, ['commit', '-q', '--no-verify', '-m', 'merge'], {
      GIT_AUTHOR_NAME: 'T',
      GIT_AUTHOR_EMAIL: 'x@example.com',
      GIT_COMMITTER_NAME: 'T',
      GIT_COMMITTER_EMAIL: 'x@example.com',
    });
    const r = await scanRange('HEAD~1..HEAD', terms, { cwd: d });
    expect(r.pass).toBe(false);
    expect(r.count).toBeGreaterThan(0);
  });

  it('refuses a terms list located inside the checkout', () => {
    const d = tmp();
    mkdirSync(join(d, 'repo'));
    const inside = join(d, 'repo', 'terms.txt');
    writeFileSync(inside, `${TERM}\n`);
    const cli = fileURLToPath(new URL('./scan-terms.mjs', import.meta.url));
    const p = spawnSync(
      process.execPath,
      [cli, '--terms-file', inside, '--outside-of', join(d, 'repo'), '--path', d],
      { encoding: 'utf8' },
    );
    expect(p.status).toBe(1);
    expect((p.stdout + p.stderr).toLowerCase()).not.toContain(TERM);
  });
});

describe('scan-terms, terms list location by path segment', () => {
  const cli = fileURLToPath(new URL('./scan-terms.mjs', import.meta.url));

  it('refuses a list named ..terms inside the checkout', () => {
    const d = tmp();
    mkdirSync(join(d, 'repo'));
    const inside = join(d, 'repo', '..terms');
    writeFileSync(inside, `${TERM}\n`);
    const p = spawnSync(process.execPath, [cli, '--terms-file', inside, '--outside-of', join(d, 'repo'), '--path', join(d, 'repo')], {
      encoding: 'utf8',
    });
    expect(p.status).toBe(1);
    expect(p.stderr).toMatch(/dentro do repositorio/);
  });

  it('accepts a list outside the checkout', () => {
    const d = tmp();
    mkdirSync(join(d, 'repo'));
    writeFileSync(join(d, 'repo', 'a.txt'), 'clean\n');
    writeFileSync(join(d, 'terms.txt'), `${TERM}\n`);
    const p = spawnSync(process.execPath, [cli, '--terms-file', join(d, 'terms.txt'), '--outside-of', join(d, 'repo'), '--path', join(d, 'repo')], {
      encoding: 'utf8',
    });
    expect(p.status).toBe(0);
    expect(p.stdout).toMatch(/PASS/);
  });
});

describe('scan-terms never follows links nor opens special files', () => {
  // Links de arquivo exigem privilegio no Windows sem modo desenvolvedor; junction (link de diretorio) nao.
  const canSymlink = (() => {
    const d = tmp();
    try {
      writeFileSync(join(d, 't'), 'x');
      symlinkSync(join(d, 't'), join(d, 'l'), 'file');
      return true;
    } catch {
      return false;
    }
  })();

  /** Lista sintetica fora da arvore varrida e uma arvore com um arquivo limpo. */
  function tree() {
    const d = tmp();
    const terms = join(d, 'terms.txt');
    writeFileSync(terms, `${TERM}\n`);
    const outside = join(d, 'outside');
    mkdirSync(outside);
    writeFileSync(join(outside, 'secret.txt'), `${TERM}\n`);
    const root = join(d, 'tree');
    mkdirSync(root);
    writeFileSync(join(root, 'a.txt'), 'clean\n');
    return { d, terms, outside, root };
  }

  /** Remove o link antes da limpeza recursiva (junction no Windows sai com rmdir). */
  function unlinkLink(link) {
    try {
      unlinkSync(link);
    } catch {
      rmdirSync(link);
    }
  }

  it.skipIf(!canSymlink)('reads a link to the terms list as its link text, not the list', async () => {
    const { terms, root } = tree();
    symlinkSync(terms, join(root, 'link'), 'file');
    expect(await scan([root], terms)).toEqual({ pass: true, count: 0 });
  });

  it.skipIf(!canSymlink)('reads a link to an outside file as its link text', async () => {
    const { terms, outside, root } = tree();
    symlinkSync(join(outside, 'secret.txt'), join(root, 'link'), 'file');
    expect(await scan([root], terms)).toEqual({ pass: true, count: 0 });
  });

  it.skipIf(!canSymlink)('counts a term written in the link text itself', async () => {
    const { terms, root } = tree();
    symlinkSync(`../${TERM}`, join(root, 'link'), 'file');
    expect(await scan([root], terms)).toEqual({ pass: false, count: 1 });
  });

  it.skipIf(!canSymlink)('accepts a dangling link (reads only the link text)', async () => {
    const { terms, root } = tree();
    symlinkSync(join(root, 'does-not-exist'), join(root, 'link'), 'file');
    expect(await scan([root], terms)).toEqual({ pass: true, count: 0 });
  });

  it('does not descend into a directory link (junction on Windows) to an outside directory', async () => {
    const { terms, outside, root } = tree();
    const link = join(root, 'dirlink');
    symlinkSync(outside, link, 'junction');
    try {
      expect(await scan([root], terms)).toEqual({ pass: true, count: 0 });
    } finally {
      unlinkLink(link);
    }
    expect(readFileSync(join(outside, 'secret.txt'), 'utf8')).toBe(`${TERM}\n`);
  });

  it.skipIf(process.platform === 'win32')('never opens a FIFO (the scan does not block)', async () => {
    const { terms, root } = tree();
    const r = spawnSync('mkfifo', [join(root, 'fifo')]);
    expect(r.status).toBe(0);
    expect(await scan([root], terms)).toEqual({ pass: true, count: 0 });
  });
});

describe('scan-terms range mode streams the git output under a byte budget', () => {
  const cli = fileURLToPath(new URL('./scan-terms.mjs', import.meta.url));

  it('counts the same for every split of the stream, including a term straddling a chunk boundary', () => {
    const text = `alpha\nx ${TERM} y\nbeta ${TERM.toUpperCase()}\n\n${TERM}`;
    const buf = Buffer.from(text, 'utf8');
    for (let cut = 0; cut <= buf.length; cut += 1) {
      const c = createLineCounter([TERM]);
      c.push(buf.subarray(0, cut));
      c.push(buf.subarray(cut));
      expect(c.end(), `cut=${cut}`).toBe(3);
    }
    const bytewise = createLineCounter([TERM]);
    for (const b of buf) bytewise.push(Buffer.from([b]));
    expect(bytewise.end()).toBe(3);
  });

  it('keeps only the incomplete line in memory', () => {
    const c = createLineCounter([TERM]);
    const line = `${'z'.repeat(99)}\n`;
    const chunk = Buffer.from(line.repeat(655)); // ~64 KiB, linhas de 100 bytes
    let maxPending = 0;
    for (let i = 0; i < 320; i += 1) {
      // ~20 MiB no total, cortado em posicoes que nao coincidem com o fim da linha
      c.push(chunk.subarray(0, 33));
      c.push(chunk.subarray(33));
      maxPending = Math.max(maxPending, c.pendingBytes);
    }
    expect(maxPending).toBeLessThan(100);
    expect(c.end()).toBe(0);
  });

  it('finds terms spread through a large diff', async () => {
    const d = makeRepo();
    dirs.push(d);
    const { terms } = fixture(['clean\n']);
    const filler = `${'f'.repeat(79)}\n`.repeat(4096); // 320 KiB
    commit(d, { files: { 'big.txt': `${filler}${TERM}\n${filler}x${TERM}x\n${filler}` } });
    const r = await scanRange('HEAD', terms, { cwd: d });
    expect(r).toEqual({ pass: false, count: 2 });
  });

  it('fails and stops git when the diff exceeds the byte budget', async () => {
    const d = makeRepo();
    dirs.push(d);
    const { terms } = fixture(['clean\n']);
    commit(d, { files: { 'big.txt': `${'f'.repeat(79)}\n`.repeat(64 * 1024) } }); // 5 MiB
    const r = await scanRange('HEAD', terms, { cwd: d, maxBytes: 4096 });
    expect(r).toEqual({ pass: false, count: 0, budgetExceeded: true });
    expect(await scanRange('HEAD', terms, { cwd: d, maxBytes: 64 * 1024 * 1024 })).toEqual({ pass: true, count: 0 });
  });

  it('CLI: --max-diff-bytes exceeded exits 3 with a fixed line, independent of the terms', () => {
    const d = makeRepo();
    dirs.push(d);
    const { terms } = fixture(['clean\n']);
    commit(d, { files: { 'a.txt': `${TERM}\n${'f'.repeat(2000)}\n` } });
    const over = spawnSync(process.execPath, [cli, '--terms-file', terms, '--range', 'HEAD', '--cwd', d, '--max-diff-bytes', '100'], { encoding: 'utf8' });
    expect(over.status).toBe(3);
    expect(over.stdout).toBe('FAIL diff-budget-exceeded\n');
    expect((over.stdout + over.stderr).toLowerCase()).not.toContain(TERM);
    const within = spawnSync(process.execPath, [cli, '--terms-file', terms, '--range', 'HEAD', '--cwd', d, '--max-diff-bytes', '1048576'], { encoding: 'utf8' });
    expect(within.status).toBe(1);
    expect(within.stdout).toBe('FAIL count=1\n');
    for (const bad of ['0', '-1', 'abc', '1e3']) {
      const r = spawnSync(process.execPath, [cli, '--terms-file', terms, '--range', 'HEAD', '--cwd', d, '--max-diff-bytes', bad], { encoding: 'utf8' });
      expect(r.status, bad).toBe(1);
    }
  });
});
