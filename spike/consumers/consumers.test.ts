import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findViolations } from '../../scripts/check-licenses.mjs';
import { diffExternal, externalPackages } from './closed-world.mjs';
import { isInside } from './contain.mjs';
import { checkInstalledLicenses } from './license-check.mjs';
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

describe('closed world for external dependencies', () => {
  const lockOf = (fw: string) => readFileSync(join(here, fw, 'pnpm-lock.yaml'), 'utf8');
  const map = JSON.parse(readFileSync(join(here, '..', 'package-map.json'), 'utf8'));

  it('resolves every external dependency of the internal packages in each consumer lockfile', () => {
    const external = new Map<string, string>();
    for (const pkg of Object.values<any>(map.packages)) {
      for (const [name, range] of Object.entries<string>(pkg.dependencies)) if (!map.packages[name]) external.set(name, range);
    }
    expect([...external.keys()]).toContain('lit');
    for (const fw of ['react', 'angular']) {
      const pkg = JSON.parse(readFileSync(join(here, fw, 'package.json'), 'utf8'));
      const locked = externalPackages(lockOf(fw));
      for (const [name, version] of external) {
        expect(pkg.dependencies[name], `${fw} ${name}`).toBe(version);
        expect(locked.has(`${name}@${version}`), `${fw} lock ${name}@${version}`).toBe(true);
      }
    }
  });

  it('parses registry name@version from packages, leaving file: entries and snapshots out', () => {
    const lock = [
      'lockfileVersion: 1',
      'packages:',
      '',
      "  '@scope/a@1.0.0':",
      '    resolution: {integrity: x}',
      '  lit@3.3.3:',
      '    resolution: {integrity: y}',
      '  spike-x-core@file:../t/spike-x-core-1.0.0.tgz:',
      '    resolution: {tarball: file:../t/spike-x-core-1.0.0.tgz}',
      'snapshots:',
      '  ghost@9.9.9: {}',
      '',
    ].join('\n');
    expect([...externalPackages(lock)].sort()).toEqual(['@scope/a@1.0.0', 'lit@3.3.3']);
  });

  // the runner validates and pins these tarballs; the lock sits in `lockDir` and names them relatively
  const lockDir = join(tmpdir(), 'badgerds-cw', 'consumer');
  const internal = {
    lockDir,
    tarballs: {
      'spike-a-lit': join(tmpdir(), 'badgerds-cw', 'tarballs', 'spike-a-lit-1.0.0.tgz'),
      'spike-a-lit-react': join(tmpdir(), 'badgerds-cw', 'tarballs', 'spike-a-lit-react-1.0.0.tgz'),
    },
  };
  const committed = 'packages:\n  lit@3.3.3:\n    resolution: {integrity: y}\n';
  const withPackage = (key: string, resolution: string) => `${committed}  ${key}:\n    resolution: ${resolution}\n`;
  const internalEntries = [
    "  spike-a-lit@file:../tarballs/spike-a-lit-1.0.0.tgz:",
    '    resolution: {integrity: a, tarball: file:../tarballs/spike-a-lit-1.0.0.tgz}',
    "  spike-a-lit-react@file:../tarballs/spike-a-lit-react-1.0.0.tgz:",
    '    resolution: {integrity: b, tarball: file:../tarballs/spike-a-lit-react-1.0.0.tgz}',
  ].join('\n');
  const closed = { added: [], removed: [], unvalidated: [] };

  it('fails when an internal tarball brings a new or changed external package', () => {
    expect(diffExternal(committed, committed, internal)).toEqual(closed);
    const extra = `${committed}  left-pad@1.3.0:\n    resolution: {integrity: z}\n`;
    expect(diffExternal(committed, extra, internal)).toEqual({ ...closed, added: ['left-pad@1.3.0'] });
    const changed = 'packages:\n  lit@3.3.4:\n    resolution: {integrity: y}\n';
    expect(diffExternal(committed, changed, internal)).toEqual({ ...closed, added: ['lit@3.3.4'], removed: ['lit@3.3.3'] });
  });

  it('passes the internal tarballs at the exact paths the runner validated', () => {
    expect(diffExternal(committed, `${committed}${internalEntries}\n`, internal)).toEqual(closed);
  });

  it('fails a third-party package supplied as a file: tarball', () => {
    const lock = withPackage('third-party@file:../tarballs/third-party-1.0.0.tgz', '{integrity: t, tarball: file:../tarballs/third-party-1.0.0.tgz}');
    expect(diffExternal(committed, lock, internal).unvalidated).toEqual([
      'third-party@file:../tarballs/third-party-1.0.0.tgz (resolution: {integrity: t, tarball: file:../tarballs/third-party-1.0.0.tgz})',
    ]);
  });

  it('fails an internal package name at a different tarball path than the validated one', () => {
    const lock = withPackage('spike-a-lit@file:../elsewhere/spike-a-lit-1.0.0.tgz', '{integrity: e, tarball: file:../elsewhere/spike-a-lit-1.0.0.tgz}');
    expect(diffExternal(committed, lock, internal).unvalidated).toEqual([
      'spike-a-lit@file:../elsewhere/spike-a-lit-1.0.0.tgz (resolution: {integrity: e, tarball: file:../elsewhere/spike-a-lit-1.0.0.tgz})',
    ]);
    // the right path under the name of another internal package is not validated either
    const swapped = withPackage('spike-a-lit-react@file:../tarballs/spike-a-lit-1.0.0.tgz', '{integrity: a}');
    expect(diffExternal(committed, swapped, internal).unvalidated).toHaveLength(1);
  });

  it('fails git, URL and link sources of any package, internal names included', () => {
    const git = withPackage('lit@https://codeload.github.com/lit/lit/tar.gz/abc123', '{tarball: https://codeload.github.com/lit/lit/tar.gz/abc123}');
    const gitRepo = withPackage("'x@git+https://github.com/o/x.git#abc'", '{commit: abc, repo: https://github.com/o/x.git, type: git}');
    const url = withPackage('spike-a-lit@https://example.test/spike-a-lit-1.0.0.tgz', '{tarball: https://example.test/spike-a-lit-1.0.0.tgz}');
    for (const lock of [git, gitRepo, url]) expect(diffExternal(committed, lock, internal).unvalidated, lock).toHaveLength(1);
    const link = [
      'importers:',
      '',
      '  .:',
      '    dependencies:',
      '      spike-a-lit:',
      '        specifier: link:../tarballs',
      '        version: link:../tarballs',
      committed,
    ].join('\n');
    expect(diffExternal(committed, link, internal).unvalidated).toEqual(['spike-a-lit@link:../tarballs (resolution: link)']);
  });
});

describe('license gate covers internal packages', () => {
  const pkgs = JSON.parse(readFileSync(join(here, '..', 'package-map.json'), 'utf8')).packages;
  const allowlist = JSON.parse(readFileSync(join(here, '..', '..', '.license-allowlist.json'), 'utf8'));

  it('declares MIT for every spike package in the map', () => {
    for (const [name, pkg] of Object.entries<any>(pkgs)) expect(pkg.license, name).toBe('MIT');
  });

  it('flags an internal package with CC-BY-4.0 (the caniuse-lite exception is exact by name)', () => {
    const v = findViolations(
      { 'CC-BY-4.0': [{ name: 'spike-a-lit', versions: ['1.0.0'] }] },
      allowlist.allowed,
      allowlist.exceptions,
      allowlist.packageExceptions,
    );
    expect(v).toEqual([{ name: 'spike-a-lit', versions: ['1.0.0'], license: 'CC-BY-4.0' }]);
  });

  it('flags it in a really installed tree, with no skip of internal names', () => {
    const base = mkdtempSync(join(tmpdir(), 'badgerds-lic-'));
    try {
      const src = join(base, 'src');
      mkdirSync(src, { recursive: true });
      writeFileSync(join(src, 'package.json'), JSON.stringify({ name: 'spike-x-core', version: '1.0.0', license: 'CC-BY-4.0', main: 'index.js' }));
      writeFileSync(join(src, 'index.js'), 'module.exports = {};\n');
      const out = join(base, 'tarballs');
      mkdirSync(out);
      const packed = spawnSync('npm pack --silent --pack-destination ' + JSON.stringify(out), { cwd: src, shell: true, encoding: 'utf8' });
      expect(packed.status, packed.stderr).toBe(0);
      const dir = join(base, 'consumer');
      mkdirSync(dir);
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'c', private: true, version: '0.0.0', packageManager: 'pnpm@12.31.0' }));
      writeFileSync(join(dir, 'pnpm-workspace.yaml'), 'allowBuilds:\n  esbuild: false\n');
      pinInternalTarballs(dir, { 'spike-x-core': join(out, 'spike-x-core-1.0.0.tgz') });
      const r = spawnSync('corepack pnpm install --no-frozen-lockfile', {
        cwd: dir,
        shell: true,
        encoding: 'utf8',
        env: { ...process.env, CI: '1', npm_config_registry: 'http://127.0.0.1:9/' },
      });
      expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
      expect(checkInstalledLicenses(dir)).toEqual([expect.objectContaining({ name: 'spike-x-core', license: 'CC-BY-4.0' })]);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  }, 60000);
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
