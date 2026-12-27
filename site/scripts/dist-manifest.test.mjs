import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, linkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { ManifestError, buildManifest } from './dist-manifest.mjs';

const script = fileURLToPath(new URL('./dist-manifest.mjs', import.meta.url));
const dirs = [];
function tree(files) {
  const d = mkdtempSync(join(tmpdir(), 'badgerds-mf-'));
  dirs.push(d);
  for (const [name, body] of Object.entries(files)) {
    const p = join(d, name);
    mkdirSync(join(p, '..'), { recursive: true });
    writeFileSync(p, body);
  }
  return d;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});
const sha = (s) => createHash('sha256').update(s).digest('hex');

describe('dist-manifest', () => {
  it('emits two-space lines sorted by code unit (not locale), LF, and the digest of the text', () => {
    // Under a locale collation "a.txt" < "B.txt" < "b/c.js"; by code unit uppercase sorts first.
    const d = tree({ 'b/c.js': 'c', 'a.txt': 'a', 'B.txt': 'B', '_x': 'x' });
    const { manifest, digest } = buildManifest(d);
    expect(manifest).toBe(
      `${sha('B')}  B.txt\n${sha('x')}  _x\n${sha('a')}  a.txt\n${sha('c')}  b/c.js\n`,
    );
    expect(digest).toBe(sha(manifest));
  });

  it('is stable for the same content regardless of creation order', () => {
    const a = buildManifest(tree({ 'x.txt': '1', 'y/z.txt': '2' }));
    const b = buildManifest(tree({ 'y/z.txt': '2', 'x.txt': '1' }));
    expect(a.digest).toBe(b.digest);
  });

  it('refuses a hidden file and a hidden directory', () => {
    expect(() => buildManifest(tree({ 'ok.txt': '1', '.hidden': '2' }))).toThrow(ManifestError);
    expect(() => buildManifest(tree({ 'ok.txt': '1', 'sub/.git/config': '2' }))).toThrow(/hidden/);
  });

  it('refuses an empty tree', () => {
    const d = tree({ 'a.txt': '1' });
    rmSync(join(d, 'a.txt'));
    expect(() => buildManifest(d)).toThrow(/empty/);
  });

  it('refuses a hardlinked file', () => {
    const d = tree({ 'a.txt': '1' });
    try {
      linkSync(join(d, 'a.txt'), join(d, 'b.txt'));
    } catch {
      return;
    }
    expect(() => buildManifest(d)).toThrow(/hardlink/);
  });

  // Creating symlinks on Windows needs a privilege (or developer mode); skip there if it fails.
  it('refuses a symlink', (ctx) => {
    const d = tree({ 'a.txt': '1' });
    try {
      symlinkSync(join(d, 'a.txt'), join(d, 'l.txt'));
    } catch {
      ctx.skip('symlink creation is not permitted in this environment (Windows privilege)');
      return;
    }
    expect(() => buildManifest(d)).toThrow(/symlink/);
  });

  it('CLI prints only the digest, writes the manifest, and fails on a refused tree', () => {
    const d = tree({ 'a.txt': '1' });
    const out = join(d, '..', `mf-${Date.now()}.txt`);
    const ok = spawnSync(process.execPath, [script, d, '--out', out], { encoding: 'utf8' });
    expect(ok.status).toBe(0);
    expect(ok.stdout.trim()).toBe(sha(`${sha('1')}  a.txt\n`));
    rmSync(out, { force: true });
    const bad = spawnSync(process.execPath, [script, tree({ '.x': '1' })], { encoding: 'utf8' });
    expect(bad.status).toBe(1);
    expect(bad.stdout).toBe('');
    expect(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status).toBe(2);
  });
});
