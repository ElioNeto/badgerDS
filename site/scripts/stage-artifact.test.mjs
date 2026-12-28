import { createHash } from 'node:crypto';
import { cpSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { buildManifest } from './dist-manifest.mjs';
import { StageError, removeProjectJson, stageArtifact } from './stage-artifact.mjs';

const script = fileURLToPath(new URL('./stage-artifact.mjs', import.meta.url));
const dirs = [];
function root() {
  const d = mkdtempSync(join(tmpdir(), 'badgerds-stage-'));
  dirs.push(d);
  return d;
}
function write(base, files) {
  for (const [name, body] of Object.entries(files)) {
    const p = join(base, name);
    mkdirSync(join(p, '..'), { recursive: true });
    writeFileSync(p, body);
  }
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});
const sha = (s) => createHash('sha256').update(s).digest('hex');

// A site tree and a Storybook tree like the real ones, under a fresh root.
function fixture({ site = {}, storybook = {} } = {}) {
  const r = root();
  const paths = { site: join(r, 'site-dist'), storybook: join(r, 'storybook'), stage: join(r, 'stage') };
  write(paths.site, { 'index.html': 'site', 'guide/a.html': 'a', ...site });
  write(paths.storybook, { 'index.html': 'sb', 'iframe.html': 'if', 'assets/x.js': 'x', 'project.json': '{"generatedAt":1}', ...storybook });
  return paths;
}

describe('stage-artifact', () => {
  it('stages the site with the Storybook under storybook/ and writes the manifest of the final tree', () => {
    const p = fixture();
    const { digest, removed } = stageArtifact(p);
    expect(removed).toBe(true);
    const manifest = readFileSync(join(p.stage, 'dist.manifest.txt'), 'utf8');
    expect(manifest).toBe(
      [
        `${sha('a')}  guide/a.html\n`,
        `${sha('site')}  index.html\n`,
        `${sha('x')}  storybook/assets/x.js\n`,
        `${sha('if')}  storybook/iframe.html\n`,
        `${sha('sb')}  storybook/index.html\n`,
      ].join(''),
    );
    expect(digest).toBe(sha(manifest));
    expect(buildManifest(join(p.stage, 'dist')).digest).toBe(digest);
  });

  it('removes project.json so two builds that differ only there give the same digest', () => {
    const a = fixture({ storybook: { 'project.json': '{"generatedAt":1}' } });
    const b = fixture({ storybook: { 'project.json': '{"generatedAt":2}' } });
    expect(stageArtifact(a).digest).toBe(stageArtifact(b).digest);
    expect(existsSync(join(a.storybook, 'project.json'))).toBe(false);
    expect(existsSync(join(a.stage, 'dist', 'storybook', 'project.json'))).toBe(false);
  });

  it('works when project.json is absent, and removes only the root project.json', () => {
    const p = fixture({ storybook: { 'sub/project.json': 'kept' } });
    rmSync(join(p.storybook, 'project.json'));
    const { removed } = stageArtifact(p);
    expect(removed).toBe(false);
    expect(readFileSync(join(p.stage, 'dist.manifest.txt'), 'utf8')).toContain('  storybook/sub/project.json\n');
  });

  it('refuses a project.json that is not a regular file', () => {
    const p = fixture();
    rmSync(join(p.storybook, 'project.json'));
    mkdirSync(join(p.storybook, 'project.json'));
    writeFileSync(join(p.storybook, 'project.json', 'x'), 'x');
    expect(() => stageArtifact(p)).toThrow(/project.json in the Storybook is not a regular, unlinked file/);
  });

  it('validates the whole Storybook tree before removing anything: a symlinked root fails closed', () => {
    const p = fixture();
    const real = join(p.storybook, '..', 'real-storybook');
    cpSync(p.storybook, real, { recursive: true });
    rmSync(p.storybook, { recursive: true });
    // A junction on Windows needs no privilege and is reported as a symlink, like a POSIX symlink.
    symlinkSync(real, p.storybook, process.platform === 'win32' ? 'junction' : 'dir');
    expect(() => stageArtifact(p)).toThrow(/the Storybook build has entries outside the Pages contract: not a regular directory/);
    expect(readFileSync(join(real, 'project.json'), 'utf8')).toBe('{"generatedAt":1}');
    expect(existsSync(p.stage)).toBe(false);
  });

  it('refuses a project.json hardlinked to another file of the tree, before removing it', (ctx) => {
    const p = fixture({ storybook: { 'other.txt': 'other' } });
    rmSync(join(p.storybook, 'project.json'));
    try {
      linkSync(join(p.storybook, 'other.txt'), join(p.storybook, 'project.json'));
    } catch (err) {
      if (!['EPERM', 'EACCES', 'ENOTSUP', 'EOPNOTSUPP'].includes(err.code)) throw err;
      ctx.skip('hardlink creation is not permitted in this environment');
      return;
    }
    expect(() => stageArtifact(p)).toThrow(/the Storybook build has entries outside the Pages contract: hardlinked file not allowed/);
    expect(lstatSync(join(p.storybook, 'project.json')).nlink).toBe(2);
    expect(readFileSync(join(p.storybook, 'other.txt'), 'utf8')).toBe('other');
    expect(existsSync(p.stage)).toBe(false);
  });

  // Creating file symlinks on Windows needs a privilege (or developer mode); skip there if it fails.
  it('refuses a symlinked project.json without touching its target', (ctx) => {
    const p = fixture();
    const target = join(p.storybook, '..', 'outside.json');
    writeFileSync(target, 'outside');
    rmSync(join(p.storybook, 'project.json'));
    try {
      symlinkSync(target, join(p.storybook, 'project.json'), 'file');
    } catch (err) {
      if (!['EPERM', 'EACCES', 'ENOTSUP', 'EOPNOTSUPP'].includes(err.code)) throw err;
      ctx.skip('symlink creation is not permitted in this environment (Windows privilege)');
      return;
    }
    expect(() => stageArtifact(p)).toThrow(/symlink not allowed: project.json/);
    expect(readFileSync(target, 'utf8')).toBe('outside');
    expect(lstatSync(join(p.storybook, 'project.json')).isSymbolicLink()).toBe(true);
    expect(existsSync(p.stage)).toBe(false);
  });

  it.each(['EACCES', 'ENOTDIR', 'EIO'])('propagates a %s from inspecting project.json (only ENOENT means absent)', (code) => {
    const p = fixture();
    const err = Object.assign(new Error(`injected ${code}`), { code });
    let removed = false;
    const fs = {
      lstatSync: () => {
        throw err;
      },
      rmSync: () => {
        removed = true;
      },
    };
    expect(() => removeProjectJson(p.storybook, fs)).toThrow(err);
    expect(removed).toBe(false);
    expect(existsSync(join(p.storybook, 'project.json'))).toBe(true);
  });

  it('treats a real ENOENT as absent, and a path through a file as an error where the OS reports ENOTDIR', () => {
    const p = fixture();
    rmSync(join(p.storybook, 'project.json'));
    expect(removeProjectJson(p.storybook)).toBe(false);
    const file = join(p.storybook, 'index.html');
    // Windows reports ENOENT for a path through a file; POSIX reports ENOTDIR, which must propagate.
    if (process.platform === 'win32') expect(removeProjectJson(file)).toBe(false);
    else expect(() => removeProjectJson(file)).toThrow(/ENOTDIR/);
  });

  it('refuses a hidden file in the Storybook build, without filtering it', () => {
    const p = fixture({ storybook: { '.hidden': 'h' } });
    expect(() => stageArtifact(p)).toThrow(StageError);
    expect(() => stageArtifact(fixture({ storybook: { 'sb-addons/.cache/x': 'h' } }))).toThrow(
      /the Storybook build has entries outside the Pages contract: hidden entry not allowed/,
    );
    expect(existsSync(join(p.stage, 'dist'))).toBe(false);
  });

  it('refuses a hidden file in the site build', () => {
    expect(() => stageArtifact(fixture({ site: { '.nojekyll': '' } }))).toThrow(/the site build has entries outside the Pages contract/);
  });

  it('refuses a site build that already has a storybook entry (collision)', () => {
    expect(() => stageArtifact(fixture({ site: { 'storybook/index.html': 'other' } }))).toThrow(/would collide/);
    expect(() => stageArtifact(fixture({ site: { storybook: 'file' } }))).toThrow(/would collide/);
  });

  it('refuses an existing staged tree instead of merging into it', () => {
    const p = fixture();
    write(join(p.stage, 'dist'), { 'stale.html': 'old' });
    expect(() => stageArtifact(p)).toThrow(/already exists/);
  });

  it.each([
    ['an extra file', (to) => writeFileSync(join(to, 'extra.html'), 'extra')],
    ['a changed file', (to) => writeFileSync(join(to, 'index.html'), 'changed')],
    ['a missing file', (to) => rmSync(join(to, 'index.html'))],
  ])('refuses when the staged tree differs from the built trees (mismatch: %s)', (_name, damage) => {
    const p = fixture();
    let calls = 0;
    const faulty = (from, to) => {
      cpSync(from, to, { recursive: true });
      if (++calls === 2) damage(to);
    };
    expect(() => stageArtifact(p, faulty)).toThrow(/staged tree differs from the built trees/);
    expect(existsSync(join(p.stage, 'dist.manifest.txt'))).toBe(false);
  });

  it('CLI prints only the digest, and fails closed with a usage or refusal message', () => {
    const p = fixture();
    const ok = spawnSync(process.execPath, [script, '--site', p.site, '--storybook', p.storybook, '--stage', p.stage], { encoding: 'utf8' });
    expect(ok.status).toBe(0);
    expect(ok.stdout).toMatch(/^[0-9a-f]{64}\n$/);
    expect(ok.stdout.trim()).toBe(sha(readFileSync(join(p.stage, 'dist.manifest.txt'))));

    const again = spawnSync(process.execPath, [script, '--site', p.site, '--storybook', p.storybook, '--stage', p.stage], { encoding: 'utf8' });
    expect(again.status).toBe(1);
    expect(again.stderr).toMatch(/stage refused: .*already exists/);

    const usage = spawnSync(process.execPath, [script, '--site', p.site, '--stage', p.stage], { encoding: 'utf8' });
    expect(usage.status).toBe(2);
  });
});
