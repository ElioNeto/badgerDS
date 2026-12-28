import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { buildManifest } from './dist-manifest.mjs';
import { StageError, stageArtifact } from './stage-artifact.mjs';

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
    expect(() => stageArtifact(p)).toThrow(/project.json in the Storybook is not a regular file/);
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
