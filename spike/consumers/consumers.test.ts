import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isInside } from './contain.mjs';
import { pinInternalTarballs } from './install-internal.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

describe('temp dir containment', () => {
  it('treats another drive as outside (win32 relative() returns an absolute path)', () => {
    const lib = path.win32;
    expect(lib.isAbsolute(lib.relative('C:\\work\\repo', 'D:\\tmp\\x'))).toBe(true);
    expect(isInside('C:\\work\\repo', 'D:\\tmp\\x', lib)).toBe(false);
    expect(isInside('C:\\work\\repo', 'C:\\work\\other', lib)).toBe(false);
    expect(isInside('C:\\work\\repo', 'C:\\work', lib)).toBe(false);
    expect(isInside('C:\\work\\repo', 'C:\\work\\repo\\sub', lib)).toBe(true);
    expect(isInside('C:\\work\\repo', 'C:\\work\\repo', lib)).toBe(true);
  });

  it('compares by segment: a directory named ..tmp inside the worktree is inside, .. is not', () => {
    expect(isInside('C:\\work\\repo', 'C:\\work\\repo\\..tmp\\x', path.win32)).toBe(true);
    expect(isInside('/work/repo', '/work/repo/..tmp/x', path.posix)).toBe(true);
    expect(isInside('/work/repo', '/work/repo/../x', path.posix)).toBe(false);
    expect(isInside('/work/repo', '/work', path.posix)).toBe(false);
    expect(isInside('/work/repo', '/tmp/x', path.posix)).toBe(false);
  });
});

describe('consumer runner', () => {
  it('classifies an absent tarball as missing-artifact before creating a temp dir or installing', () => {
    const empty = mkdtempSync(join(tmpdir(), 'badgerds-no-tarballs-'));
    try {
      for (const framework of ['react', 'angular']) {
        const r = spawnSync(process.execPath, [join(here, 'run.mjs'), '--impl', 'a-lit', '--framework', framework, '--tarballs', empty], {
          encoding: 'utf8',
        });
        expect(r.status, framework).toBe(1);
        expect(r.stdout, framework).toContain('FAILURE-CLASS: missing-artifact');
        expect(r.stdout, framework).toContain('MISSING');
        expect(r.stdout, framework).not.toContain('install');
        expect(r.stdout, framework).not.toContain('temp dir');
      }
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it('keeps one lockfile per consumer template, with third-party packages only', () => {
    for (const fw of ['react', 'angular']) {
      const lock = readFileSync(join(here, fw, 'pnpm-lock.yaml'), 'utf8');
      expect(lock, fw).toContain('lockfileVersion');
      expect(lock, fw).not.toMatch(/spike-/);
      expect(lock, fw).not.toMatch(/(specifier|version|tarball): *'?file:/);
    }
  });
});

describe('internal packages resolve from local tarballs only', () => {
  const pnpm = (cwd: string, registry: string) =>
    spawnSync('corepack pnpm install --no-frozen-lockfile', {
      cwd,
      shell: true,
      encoding: 'utf8',
      env: { ...process.env, CI: '1', npm_config_registry: registry, npm_config_fetch_retries: '0', npm_config_fetch_retry_mintimeout: '1' },
    });

  function makeTarball(base: string, name: string, version: string, deps: Record<string, string>): string {
    const dir = join(base, `src-${name}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name, version, license: 'MIT', main: 'index.js', dependencies: deps }));
    writeFileSync(join(dir, 'index.js'), 'module.exports = {};\n');
    const out = join(base, 'tarballs');
    mkdirSync(out, { recursive: true });
    const r = spawnSync('npm pack --silent --pack-destination ' + JSON.stringify(out), { cwd: dir, shell: true, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    return join(out, `${name}-${version}.tgz`);
  }

  function consumer(base: string): string {
    const dir = join(base, 'consumer');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'c', private: true, version: '0.0.0', packageManager: 'pnpm@12.31.0' }));
    writeFileSync(join(dir, 'pnpm-workspace.yaml'), 'allowBuilds:\n  esbuild: false\n');
    return dir;
  }

  it('merges into an existing overrides block instead of duplicating the key', () => {
    const base = mkdtempSync(join(tmpdir(), 'badgerds-merge-'));
    try {
      const dir = consumer(base);
      writeFileSync(join(dir, 'pnpm-workspace.yaml'), 'allowBuilds:\n  esbuild: false\noverrides:\n  lightningcss: "-"\n');
      pinInternalTarballs(dir, { 'spike-x-core': '/t/spike-x-core-1.0.0.tgz' });
      const yaml = readFileSync(join(dir, 'pnpm-workspace.yaml'), 'utf8');
      expect(yaml.match(/^overrides:/gm)).toHaveLength(1);
      expect(yaml).toContain('lightningcss: "-"');
      expect(yaml).toContain('"spike-x-core": "file:/t/spike-x-core-1.0.0.tgz"');
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('never asks the registry for an internal name, even when a tarball references another one', () => {
    const base = mkdtempSync(join(tmpdir(), 'badgerds-internal-'));
    const unreachable = 'http://127.0.0.1:9/';
    try {
      const core = makeTarball(base, 'spike-x-core', '1.0.0', {});
      // the adapter tarball references the core by version, as a packed workspace dependency would
      const adapter = makeTarball(base, 'spike-x-adapter', '1.0.0', { 'spike-x-core': '1.0.0' });

      // control: pinning only the adapter makes pnpm ask the (unreachable) registry for the core
      const control = consumer(join(base, 'control'));
      pinInternalTarballs(control, { 'spike-x-adapter': adapter });
      writeFileSync(join(control, 'pnpm-workspace.yaml'), 'allowBuilds:\n  esbuild: false\n');
      expect(pnpm(control, unreachable).status).not.toBe(0);

      // real path: every internal name is a file: dependency and an override
      const dir = consumer(base);
      pinInternalTarballs(dir, { 'spike-x-core': core, 'spike-x-adapter': adapter });
      const r = pnpm(dir, unreachable);
      expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
      expect(existsSync(join(dir, 'node_modules', 'spike-x-adapter'))).toBe(true);
      expect(existsSync(join(dir, 'node_modules', 'spike-x-core'))).toBe(true);
      const yaml = readFileSync(join(dir, 'pnpm-workspace.yaml'), 'utf8');
      expect(yaml).toContain('overrides:');
      expect(yaml).toContain('"spike-x-core": "file:');
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 60000);
});
