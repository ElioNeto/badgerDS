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

  // the runner validates and pins these tarballs; the lock sits in `lockDir` and names them relatively
  const base = join(tmpdir(), 'badgerds-cw');
  const lockDir = join(base, 'consumer');
  const internal = {
    lockDir,
    tarballs: {
      'spike-a-lit': join(base, 'tar balls', 'spike-a-lit-1.0.0.tgz'),
      'spike-a-lit-react': join(base, 'tar balls', 'spike-a-lit-react-1.0.0.tgz'),
    },
  };
  const none = { lockDir, tarballs: {} };
  const closed = { added: [], removed: [], unvalidated: [] };

  // a v9 lockfile: committed third-party tree (lit) plus, when given, extra packages/snapshots/edges
  function lock(o: { packages?: string[]; snapshots?: string[]; litDeps?: string[]; importerDeps?: string[]; head?: string[] } = {}) {
    return [
      ...(o.head ?? ["lockfileVersion: '9.0'"]),
      '',
      'importers:',
      '',
      '  .:',
      '    dependencies:',
      '      lit:',
      '        specifier: 3.3.3',
      '        version: 3.3.3',
      ...(o.importerDeps ?? []),
      '',
      'packages:',
      '',
      '  lit@3.3.3:',
      '    resolution: {integrity: sha512-lit}',
      ...(o.packages ?? []),
      '',
      'snapshots:',
      '',
      '  lit@3.3.3:',
      ...(o.litDeps ?? ['    dependencies: {}']),
      ...(o.snapshots ?? []),
      '',
    ].join('\n');
  }
  const committed = lock();
  const internalPackages = [
    "  spike-a-lit@file:../tar balls/spike-a-lit-1.0.0.tgz:",
    "    resolution: {integrity: sha512-a, tarball: 'file:../tar balls/spike-a-lit-1.0.0.tgz'}",
    '    version: 1.0.0',
    "  spike-a-lit-react@file:../tar balls/spike-a-lit-react-1.0.0.tgz:",
    "    resolution: {integrity: sha512-b, tarball: 'file:../tar balls/spike-a-lit-react-1.0.0.tgz'}",
    '    version: 1.0.0',
  ];
  const internalSnapshots = [
    "  spike-a-lit@file:../tar balls/spike-a-lit-1.0.0.tgz:",
    '    dependencies:',
    '      lit: 3.3.3',
    "  spike-a-lit-react@file:../tar balls/spike-a-lit-react-1.0.0.tgz:",
    '    dependencies:',
    "      spike-a-lit: 'file:../tar balls/spike-a-lit-1.0.0.tgz'",
  ];
  const internalImporters = [
    '      spike-a-lit-react:',
    "        specifier: 'file:../tar balls/spike-a-lit-react-1.0.0.tgz'",
    "        version: 'file:../tar balls/spike-a-lit-react-1.0.0.tgz'",
  ];
  const withInternal = (extra: { packages?: string[]; snapshots?: string[] } = {}, aLitDeps: string[] = []) =>
    lock({
      packages: [...internalPackages, ...(extra.packages ?? [])],
      snapshots: [
        "  spike-a-lit@file:../tar balls/spike-a-lit-1.0.0.tgz:",
        '    dependencies:',
        '      lit: 3.3.3',
        ...aLitDeps,
        ...internalSnapshots.slice(3),
        ...(extra.snapshots ?? []),
      ],
      importerDeps: internalImporters,
    });

  it('passes the committed lockfile of each consumer against itself', () => {
    for (const fw of ['react', 'angular']) expect(diffExternal(lockOf(fw), lockOf(fw), none), fw).toEqual(closed);
  });

  it('passes the internal tarballs at the exact paths the runner validated (path with a space)', () => {
    expect(diffExternal(committed, withInternal(), internal)).toEqual(closed);
  });

  it('reports a new or changed registry package as added/removed', () => {
    const extra = lock({ packages: ['  left-pad@1.3.0:', '    resolution: {integrity: sha512-lp}'], snapshots: ['  left-pad@1.3.0: {}'] });
    expect(diffExternal(committed, extra, none)).toEqual({ ...closed, added: ['left-pad@1.3.0'] });
    const changed = committed.replaceAll('3.3.3', '3.3.4');
    expect(diffExternal(committed, changed, none)).toEqual({ ...closed, added: ['lit@3.3.4'], removed: ['lit@3.3.3'] });
  });

  it('fails a registry package whose integrity differs from the committed one', () => {
    const r = diffExternal(committed, committed.replace('sha512-lit', 'sha512-other'), none);
    expect(r.unvalidated).toHaveLength(1);
    expect(r.unvalidated[0]).toContain('lit@3.3.3');
  });

  it('fails a transitive third-party tarball whose path contains a space', () => {
    const tp = "third-party@file:../my tarballs/third-party-1.0.0.tgz";
    const r = diffExternal(
      committed,
      withInternal(
        {
          packages: [`  '${tp}':`, "    resolution: {integrity: sha512-t, tarball: 'file:../my tarballs/third-party-1.0.0.tgz'}", '    version: 1.0.0'],
          snapshots: [`  '${tp}': {}`],
        },
        ["      third-party: 'file:../my tarballs/third-party-1.0.0.tgz'"],
      ),
      internal,
    );
    expect(r.unvalidated.length).toBeGreaterThan(0);
    expect(r.unvalidated.join('\n')).toContain(tp);
    expect(r.unvalidated.join('\n')).toContain('tarball');
  });

  it('fails an internal package name at a different tarball path than the validated one', () => {
    const moved = withInternal().replaceAll('../tar balls/spike-a-lit-1.0.0.tgz', '../elsewhere/spike-a-lit-1.0.0.tgz');
    expect(diffExternal(committed, moved, internal).unvalidated.join('\n')).toContain('spike-a-lit@file:../elsewhere/spike-a-lit-1.0.0.tgz');
    // the right path under the name of another internal package is not validated either
    const swapped = withInternal().replaceAll('spike-a-lit-react@file:../tar balls/spike-a-lit-react-1.0.0.tgz', 'spike-a-lit-react@file:../tar balls/spike-a-lit-1.0.0.tgz');
    expect(diffExternal(committed, swapped, internal).unvalidated.length).toBeGreaterThan(0);
  });

  it('fails a link: that appears only on a snapshots edge', () => {
    const r = diffExternal(committed, lock({ litDeps: ['    dependencies:', '      local-thing: link:../local-thing'] }), none);
    expect(r).toMatchObject({ added: [], removed: [] });
    expect(r.unvalidated).toHaveLength(1);
    expect(r.unvalidated[0]).toContain('lit@3.3.3');
    expect(r.unvalidated[0]).toContain('local-thing');
    expect(r.unvalidated[0]).toContain('link:../local-thing');
  });

  it('fails a link: or file: importer dependency and an edge to a package missing from packages:', () => {
    const link = lock({ importerDeps: ['      spike-a-lit:', '        specifier: link:../x', '        version: link:../x'] });
    expect(diffExternal(committed, link, internal).unvalidated.join('\n')).toContain('link:../x');
    const dangling = lock({ litDeps: ['    dependencies:', '      ghost: 9.9.9'] });
    expect(diffExternal(committed, dangling, none).unvalidated.join('\n')).toContain('ghost@9.9.9');
  });

  it('fails git, URL and directory sources of any package, internal names included', () => {
    const cases = [
      ['  lit@https://codeload.github.com/lit/lit/tar.gz/abc123:', '    resolution: {tarball: https://codeload.github.com/lit/lit/tar.gz/abc123}'],
      ["  'x@git+https://github.com/o/x.git#abc':", '    resolution: {commit: abc, repo: https://github.com/o/x.git, type: git}'],
      ['  spike-a-lit@https://example.test/spike-a-lit-1.0.0.tgz:', '    resolution: {tarball: https://example.test/spike-a-lit-1.0.0.tgz}'],
      ['  spike-a-lit@file:../tar balls:', "    resolution: {directory: '../tar balls', type: directory}"],
      // a registry-shaped key whose resolution points at a tarball is not a registry resolution
      ['  left-pad@1.3.0:', '    resolution: {integrity: sha512-lp, tarball: https://example.test/left-pad.tgz}'],
    ];
    for (const packages of cases) expect(diffExternal(committed, lock({ packages }), internal).unvalidated, packages[0]).toHaveLength(1);
  });

  it('fails unknown key shapes instead of skipping them', () => {
    const shapes = [
      lock({ packages: ['  left-pad@1.3.0:', '    resolution: {integrity: sha512-lp}', '    futureField: x'] }),
      lock({ litDeps: ['    futureEdges:', '      left-pad: 1.3.0'] }),
      lock({ head: ["lockfileVersion: '9.0'", 'catalogs:', '  default: {}'] }),
      lock({ head: ["lockfileVersion: '10.0'"] }),
      lock({ packages: ['  not-a-key:', '    resolution: {integrity: sha512-x}'] }),
    ];
    for (const s of shapes) expect(diffExternal(committed, s, none).unvalidated.length, s).toBeGreaterThan(0);
  });

  it('fails on invalid YAML, in the final or in the committed lockfile', () => {
    const broken = "lockfileVersion: '9.0'\npackages:\n  lit@3.3.3: {resolution: [\n";
    expect(diffExternal(committed, broken, none).unvalidated.join('\n')).toMatch(/parse error/);
    expect(diffExternal(broken, committed, none).unvalidated.join('\n')).toMatch(/parse error/);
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
