// Tests that go through the official ENTRY points (not only helpers): the parent that starts the child, the
// child core past install and build, the dirty check with hostile git config, config isolation with a real
// package manager, and the esbuild module and executable validation. Isolated temp repos and temp dirs only.
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commit, git, makeRepo, removeDir } from '../../scripts/test-helpers.mjs';
import { ADR_PATH } from './check-rules-frozen.mjs';
import { CORE_DEFAULTS, childFacts, officialChildCore, officialPreflight, resolveCoreImplementations, runOfficialParent } from './run-measurements.mjs';
import {
  allowlistedPath,
  allowlistedPathValue,
  assertNoUserPnpmConfig,
  assertNoSharedLinks,
  assertPackageManager,
  corepackScript,
  createConfigIsolation,
  envIsIsolated,
  extractSnapshot,
  installIsolated,
  installSnapshot,
  isDirty,
  isolationEnv,
  isolationProblem,
  officialEnv,
  parsePackageManagerField,
  pathIsAllowlisted,
  removeSnapshot,
  runCorepack,
} from './snapshot.mjs';
import { validateEsbuild } from './toolchain.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, 'run-measurements.mjs');
const ROOT_PM = JSON.parse(readFileSync(join(here, '..', '..', 'package.json'), 'utf8')).packageManager;
const dirs = [];
afterEach(() => {
  while (dirs.length) removeDir(dirs.pop());
});
const tmp = (prefix) => {
  const d = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(d);
  return d;
};

const NAMES = ['pa-react', 'pa-ng', 'pb-react', 'pb-ng'];
const map = {
  implementations: { 'a-lit': { react: 'pa-react', angular: 'pa-ng' }, b: { react: 'pb-react', angular: 'pb-ng' } },
  packages: Object.fromEntries(
    NAMES.map((n) => [n, { workspace: `spike/${n}`, exports: { '.': { import: './dist/index.js' } }, dependencies: {} }]),
  ),
};
function repo() {
  const d = makeRepo();
  dirs.push(d);
  const files = { [ADR_PATH]: '# ADR\n\n## Regras pré-registradas\n\nN = 5\n', 'spike/package-map.json': JSON.stringify(map) };
  for (const n of NAMES) files[`spike/${n}/package.json`] = '{}';
  const head = commit(d, { files });
  return { d, head };
}
const capture = () => {
  const out = [];
  const err = [];
  return { out, err, io: { stdout: (s) => out.push(s), stderr: (s) => err.push(s) } };
};

describe('dirty check', () => {
  it('sees an untracked file even when the repository config hides untracked files', () => {
    const { d, head } = repo();
    expect(isDirty(d)).toBe(false);
    git(d, ['config', 'status.showUntrackedFiles', 'no']);
    writeFileSync(join(d, 'hidden.txt'), 'x\n');
    expect(git(d, ['status', '--porcelain'])).toBe(''); // the plain command is blind: this is the hole
    expect(isDirty(d)).toBe(true);
    expect(() => officialPreflight({ repo: d, sha: head, receipt: head })).toThrow(/uncommitted/);
  });
});

describe('official child core, past install and build', () => {
  const seamsFor = (head, tamper) => ({
    receipt: head,
    install() {},
    build(root) {
      for (const n of NAMES) {
        mkdirSync(join(root, 'spike', n, 'dist'), { recursive: true });
        writeFileSync(join(root, 'spike', n, 'dist', 'index.js'), `export const built = "${n}";\n`);
      }
      return { A: null, B: null };
    },
    afterBuild(root) {
      if (tamper) writeFileSync(join(root, 'spike', 'pa-react', 'dist', 'index.js'), 'export const built = "substituted";\n');
    },
  });

  it('control: untouched artifacts pass the verification and the run proceeds to the toolchain', async () => {
    const { d, head } = repo();
    const { io } = capture();
    await expect(officialChildCore({ repo: d, sha: head }, io, seamsFor(head, false))).rejects.toThrow(/not installed/);
  });

  it('refuses artifact content substituted inside the same snapshot between the build and the measurement', async () => {
    const { d, head } = repo();
    const { out, io } = capture();
    await expect(officialChildCore({ repo: d, sha: head }, io, seamsFor(head, true))).rejects.toThrow(
      /artifact spike\/pa-react\/dist\/index\.js changed between the build and the measurement/,
    );
    expect(out.join('')).toBe('');
  });
});

describe('official parent starts the child with the sanitized, isolated environment', () => {
  it('ambient NODE_ENV, ESBUILD_BINARY_PATH, NODE_OPTIONS, VITE_* and npm_config_* do not reach the child', async () => {
    const { d, head } = repo();
    const hostileDir = tmp('badgerds-hostile-tools-');
    mkdirSync(join(hostileDir, 'v1', 'pnpm', '0.0.1'), { recursive: true });
    const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
    const hostile = {
      NODE_ENV: 'development',
      ESBUILD_BINARY_PATH: '/nonexistent/esbuild',
      NODE_OPTIONS: '--no-warnings',
      VITE_X: '1',
      npm_config_registry: 'http://example.invalid',
      COREPACK_HOME: hostileDir,
      [pathKey]: [hostileDir, process.env[pathKey]].join(delimiter),
    };
    const saved = Object.fromEntries(Object.keys(hostile).map((k) => [k, process.env[k]]));
    Object.assign(process.env, hostile);
    const { err, io } = capture();
    let code;
    try {
      code = runOfficialParent({ repo: d, sha: head }, io, { receipt: head });
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
    const text = err.join('');
    // the child accepted its environment (no refusal about it) and went on to the gate, which fails because the
    // fixed receipt does not exist in this temp repository
    expect(text).not.toMatch(/sanitized allowlist|not isolated|PATH is not|--store-dir is absent/);
    expect(text).toMatch(/merge-base/);
    expect(code).toBe(2);
  });

  it('the child refuses an environment that is sanitized but whose user config is not isolated', () => {
    const { d, head } = repo();
    const r = spawnSync(process.execPath, [join(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), 'run-measurements.mjs'), '--official-child', '--repo', d, '--sha', head], {
      encoding: 'utf8',
      env: officialEnv(process.env),
    });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/not isolated/);
  });
});

describe('user-level configuration isolation', () => {
  it('a hostile pnpm user config (node-options, script-shell) in the inherited profile does not reach the isolated environment', () => {
    const fakeHome = tmp('badgerds-hostile-home-');
    mkdirSync(join(fakeHome, 'pnpm'), { recursive: true });
    const hostileRc = 'node-options=--max-old-space-size=123\nscript-shell=C:/nonexistent/sh.exe\n';
    writeFileSync(join(fakeHome, 'pnpm', 'rc'), hostileRc);
    writeFileSync(join(fakeHome, 'pnpm', 'config.yaml'), ['nodeOptions: "--max-old-space-size=123"', 'scriptShell: "C:/nonexistent/sh.exe"', ''].join(String.fromCharCode(10)));
    const project = tmp('badgerds-pnpm-project-');
    writeFileSync(join(project, 'package.json'), '{"name":"x","private":true,"packageManager":"pnpm@12.31.0"}\n');
    const corepackHome = process.env.COREPACK_HOME ?? join(process.env.LOCALAPPDATA ?? join(process.env.HOME ?? '', '.cache'), 'node', 'corepack');
    const inherited = {
      ...process.env,
      HOME: fakeHome,
      USERPROFILE: fakeHome,
      APPDATA: fakeHome,
      LOCALAPPDATA: fakeHome,
      XDG_CONFIG_HOME: fakeHome,
      COREPACK_HOME: corepackHome,
    };
    const get = (env, key) => spawnSync(process.execPath, [corepackScript(), 'pnpm', 'config', 'get', key], { cwd: project, encoding: 'utf8', env }).stdout.trim();
    const list = (env) => JSON.parse(spawnSync(process.execPath, [corepackScript(), 'pnpm', 'config', 'list', '--json'], { cwd: project, encoding: 'utf8', env }).stdout);

    // control: the inherited profile really changes pnpm's behaviour
    expect(get(inherited, 'node-options')).toBe('--max-old-space-size=123');
    expect(get(inherited, 'script-shell')).toBe('C:/nonexistent/sh.exe');
    expect(() => assertNoUserPnpmConfig(list(inherited))).toThrow(/beyond its defaults/);

    const isolation = createConfigIsolation();
    try {
      const env = officialEnv(inherited, isolation);
      expect(envIsIsolated(env)).toBe(true);
      expect(envIsIsolated(officialEnv(inherited))).toBe(false);
      expect(get(env, 'node-options')).toBe('undefined');
      expect(get(env, 'script-shell')).toBe('undefined');
      expect(env.HOME).not.toBe(fakeHome);
      expect(env.NPM_CONFIG_USERCONFIG).toContain('npmrc-user');
      expect(isolationEnv(isolation).COREPACK_HOME).toBe(join(isolation.dir, 'corepack'));
      expect(env.COREPACK_HOME).not.toBe(corepackHome);
      expect(assertNoUserPnpmConfig(list(env))).toMatchObject({ userLevelSettings: 'none' });
      expect(readdirSync(isolation.dir).includes('pnpm')).toBe(false);
    } finally {
      removeSnapshot(isolation.dir);
    }
  }, 60000);
});

describe('esbuild module and executable validation in the measured snapshot', () => {
  const platform = `@esbuild/${process.platform}-${process.arch}`;
  const exeRel = process.platform === 'win32' ? 'esbuild.exe' : join('bin', 'esbuild');
  const writePkg = (dir, json) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify(json));
  };
  function snapshotWith({ moduleOutside = false, binaryOutside = false }) {
    const root = tmp('badgerds-esb-root-');
    const outside = tmp('badgerds-esb-out-');
    const nm = join(root, 'node_modules');
    writePkg(join(nm, 'vite'), { name: 'vite', version: '7.3.8' });
    const esbuildReal = moduleOutside ? join(outside, 'esbuild') : join(nm, 'esbuild');
    writePkg(esbuildReal, { name: 'esbuild', version: '0.0.1', main: 'lib/main.js' });
    mkdirSync(join(esbuildReal, 'lib'), { recursive: true });
    writeFileSync(join(esbuildReal, 'lib', 'main.js'), '');
    if (moduleOutside) symlinkSync(esbuildReal, join(nm, 'esbuild'), 'junction');
    const platReal = binaryOutside ? join(outside, 'plat') : join(nm, ...platform.split('/'));
    writePkg(platReal, { name: platform, version: '0.0.1' });
    mkdirSync(dirname(join(platReal, exeRel)), { recursive: true });
    writeFileSync(join(platReal, exeRel), '');
    if (binaryOutside) {
      mkdirSync(join(nm, '@esbuild'), { recursive: true });
      symlinkSync(platReal, join(nm, ...platform.split('/')), 'junction');
    } else if (!moduleOutside) {
      // platform package sits next to esbuild, as in a flat install
    }
    return { root, viteDir: join(nm, 'vite') };
  }

  it('accepts a module and an executable that really live inside the snapshot (real paths recorded)', () => {
    const { root, viteDir } = snapshotWith({});
    const r = validateEsbuild(viteDir, root, { checkVersion: false });
    expect(r.module).toBe('node_modules/esbuild/lib/main.js');
    expect(r.executable).toBe(`node_modules/${platform}/${exeRel.split('\\').join('/')}`);
  });

  it('refuses an esbuild module whose real path is outside the snapshot', () => {
    const { root, viteDir } = snapshotWith({ moduleOutside: true });
    expect(() => validateEsbuild(viteDir, root, { checkVersion: false })).toThrow(/outside the snapshot/);
  });

  it('refuses an executable that reaches outside the snapshot through a directory inside an in-snapshot package', () => {
    const { root, viteDir } = snapshotWith({});
    const outside = tmp('badgerds-esb-bin-');
    writeFileSync(join(outside, 'esbuild'), '');
    symlinkSync(outside, join(root, 'node_modules', ...platform.split('/'), 'linked'), 'junction');
    expect(() => validateEsbuild(viteDir, root, { checkVersion: false, binaryRel: join('linked', 'esbuild') })).toThrow(/esbuild executable.*outside the snapshot/);
  });

  it('refuses an esbuild executable whose real path is outside the snapshot', () => {
    const { root, viteDir } = snapshotWith({ binaryOutside: true });
    expect(() => validateEsbuild(viteDir, root, { checkVersion: false })).toThrow(/outside the snapshot/);
  });
});

describe('official child core: injection, per-entry and final artifact verification', () => {
  const adaptation = () => ({
    entries: { '.': { lines: 1, files: 1, sourceFiles: [], sharedCore: null } },
    sharedTooling: [],
    classified: [],
    unassigned: [],
    identicalInGraph: [],
    outside: [],
  });
  const throughTheEnd = (head, onBundle) => {
    const calls = [];
    const seams = {
      receipt: head,
      install() {},
      build(root) {
        for (const n of NAMES) {
          mkdirSync(join(root, 'spike', n, 'dist'), { recursive: true });
          writeFileSync(join(root, 'spike', n, 'dist', 'index.js'), `export const built = "${n}";\n`);
        }
        return { A: null, B: null };
      },
      toolchain: async () => ({ toolchain: null, typescript: null }),
      measureAdaptation: adaptation,
      async measureBundle(file) {
        calls.push(file);
        onBundle?.(calls.length, file);
        return { bytes: 10, compressedBytes: 5, runsBytes: [5, 5, 5, 5, 5], variation: 0 };
      },
    };
    return { calls, seams };
  };

  it('any seam marks the core injected, so the result is never official', async () => {
    const { d, head } = repo();
    const { out, io } = capture();
    const { calls, seams } = throughTheEnd(head);
    const code = await officialChildCore({ repo: d, sha: head }, io, seams);
    expect(calls).toHaveLength(4);
    const result = JSON.parse(out.join(''));
    expect(code).toBe(1);
    expect(result.official).toBe(false);
    expect(result.officialBlockers).toContain('measurers were injected (not the pinned toolchain)');
    expect(childFacts(resolveCoreImplementations({}), {}).injected).toBe(false);
    expect(childFacts(resolveCoreImplementations({ install() {} }), {}).injected).toBe(true);
  });

  it('an artifact changed while the first entry is measured is refused before the second entry (per-entry verification)', async () => {
    const { d, head } = repo();
    const { out, io } = capture();
    const { calls, seams } = throughTheEnd(head, (n, file) => {
      if (n === 1) writeFileSync(file, 'export const built = "changed during measurement";\n');
    });
    await expect(officialChildCore({ repo: d, sha: head }, io, seams)).rejects.toThrow(/changed between the build and the measurement/);
    expect(calls).toHaveLength(1);
    expect(out.join('')).toBe('');
  });

  it('an artifact changed while the last entry is measured is refused at the end (final verification)', async () => {
    const { d, head } = repo();
    const { out, io } = capture();
    const { calls, seams } = throughTheEnd(head, (n, file) => {
      if (n === 4) writeFileSync(file, 'export const built = "changed during the last measurement";\n');
    });
    await expect(officialChildCore({ repo: d, sha: head }, io, seams)).rejects.toThrow(/changed between the build and the measurement/);
    expect(calls).toHaveLength(4);
    expect(out.join('')).toBe('');
  });
});

describe('PATH allowlist and fresh COREPACK_HOME', () => {
  it('PATH is rebuilt from the allowlist (no inherited entry, no user directory); COREPACK_HOME is the fresh one', () => {
    const hostileDir = tmp('badgerds-hostile-path-');
    const isolation = createConfigIsolation();
    try {
      const env = officialEnv({ ...process.env, PATH: [hostileDir, process.env.PATH].join(delimiter), Path: hostileDir, COREPACK_HOME: hostileDir }, isolation);
      expect(Object.keys(env).filter((k) => k.toUpperCase() === 'PATH')).toEqual(['PATH']);
      expect(env.PATH).toBe(allowlistedPathValue());
      expect(env.PATH.split(delimiter)).not.toContain(hostileDir);
      expect(pathIsAllowlisted(env)).toBe(true);
      expect(env.COREPACK_HOME).toBe(join(isolation.dir, 'corepack'));
      expect(isolationProblem(env, { fresh: true })).toBeNull();
      const entries = allowlistedPath();
      expect(entries[0]).toEqual({ dir: dirname(process.execPath), kind: 'directory of the running node executable' });
      for (const e of entries.slice(1)) expect(e.dir.toLowerCase().startsWith(homedir().toLowerCase())).toBe(false);
      expect(new Set(entries.map((e) => e.kind))).toEqual(
        new Set(['directory of the running node executable', 'OS system directory', ...(entries.some((e) => e.kind.includes('git')) ? ['directory of the system-wide git installation'] : [])]),
      );
    } finally {
      removeSnapshot(isolation.dir);
    }
  });
});

describe('the child refuses a HOME that is not fresh, foreign config files, a foreign COREPACK_HOME and a foreign PATH', () => {
  const runChild = (prepare, tweak = (e) => e) => {
    const { d, head } = repo();
    const isolation = createConfigIsolation();
    try {
      prepare(isolation);
      return spawnSync(process.execPath, [script, '--official-child', '--repo', d, '--sha', head], {
        encoding: 'utf8',
        env: tweak(officialEnv(process.env, isolation), isolation),
      });
    } finally {
      removeSnapshot(isolation.dir);
    }
  };

  it('control: a fresh isolated HOME is accepted and the child goes on to the gate', () => {
    const r = runChild(() => {});
    expect(r.stderr).not.toMatch(/not isolated|PATH is not/);
    expect(r.stderr).toMatch(/merge-base/);
  });

  it.each([
    ['a pre-populated HOME (pnpm user config)', (i) => (mkdirSync(join(i.dir, 'pnpm')), writeFileSync(join(i.dir, 'pnpm', 'rc'), 'node-options=--x\n')), undefined, /HOME is not fresh/],
    ['a pre-populated COREPACK_HOME', (i) => mkdirSync(join(i.corepackHome, 'v1')), undefined, /COREPACK_HOME is not empty/],
    ['a non-empty npm user config', (i) => writeFileSync(i.userConfig, 'node-options=--x\n'), undefined, /NPM_CONFIG_USERCONFIG is not an empty regular file/],
    [
      'an npm user config that is another empty file',
      () => {},
      (e) => {
        const other = join(tmp('badgerds-other-'), 'empty');
        writeFileSync(other, '');
        return { ...e, NPM_CONFIG_USERCONFIG: other };
      },
      /NPM_CONFIG_USERCONFIG is not the one created/,
    ],
    ['a foreign COREPACK_HOME', () => {}, (e) => ({ ...e, COREPACK_HOME: tmp('badgerds-foreign-corepack-') }), /COREPACK_HOME is not the one created/],
    ['a PATH with an extra directory', () => {}, (e) => ({ ...e, PATH: [tmp('badgerds-extra-path-'), e.PATH].join(delimiter) }), /PATH is not the allowlisted/],
  ])('refuses %s', (_label, prepare, tweak, message) => {
    const r = runChild(prepare, tweak);
    expect(r.status).toBe(2);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(message);
  });
});

describe('package manager per the packageManager field', () => {
  const corepackHomeWith = (version, hash) => {
    const d = tmp('badgerds-corepack-');
    mkdirSync(join(d, 'v1', 'pnpm', version), { recursive: true });
    writeFileSync(join(d, 'v1', 'pnpm', version, '.corepack'), JSON.stringify({ locator: { name: 'pnpm', reference: version }, hash }));
    return d;
  };
  const H = `sha512.${'ab'.repeat(64)}`;

  it('parses the field strictly', () => {
    expect(parsePackageManagerField('pnpm@12.31.0')).toEqual({ name: 'pnpm', version: '12.31.0', hash: null });
    expect(parsePackageManagerField(`pnpm@12.31.0+${H}`)).toEqual({ name: 'pnpm', version: '12.31.0', hash: H });
    for (const bad of ['pnpm@latest', 'yarn@4.0.0', 'pnpm@12.31.0 ', `pnpm@12.31.0+${H.toUpperCase()}`, undefined]) {
      expect(() => parsePackageManagerField(bad)).toThrow(/packageManager field/);
    }
  });

  it('asserts the version run and records the hash Corepack obtained', () => {
    const home = corepackHomeWith('12.31.0', H);
    expect(assertPackageManager({ field: 'pnpm@12.31.0', versionRun: '12.31.0', corepackHome: home })).toMatchObject({
      versionRun: '12.31.0',
      hashInField: null,
      hashAsserted: false,
      corepackRecordedHash: H,
    });
    expect(() => assertPackageManager({ field: 'pnpm@12.31.0', versionRun: '12.30.0', corepackHome: home })).toThrow(/run is pnpm 12\.30\.0/);
    expect(() => assertPackageManager({ field: 'pnpm@12.31.0', versionRun: '12.31.0', corepackHome: tmp('badgerds-empty-cp-') })).toThrow(/not obtained by Corepack/);
  });

  it('asserts the hash when the field carries one', () => {
    const home = corepackHomeWith('12.31.0', H);
    expect(assertPackageManager({ field: `pnpm@12.31.0+${H}`, versionRun: '12.31.0', corepackHome: home })).toMatchObject({ hashAsserted: true, hashInField: H });
    const other = `sha512.${'cd'.repeat(64)}`;
    expect(() => assertPackageManager({ field: `pnpm@12.31.0+${other}`, versionRun: '12.31.0', corepackHome: home })).toThrow(/Corepack recorded/);
  });

  it('pnpm config: only the defaults pass', () => {
    const defaults = {
      '@jsr:registry': 'https://npm.jsr.io/',
      registries: {
        'https://npm.jsr.io/': { scopes: ['@jsr'] },
        'https://npm.pkg.github.com/': { prefix: 'gh' },
        'https://registry.npmjs.org/': { scopes: ['@'], prefix: 'npmjs' },
      },
      registry: 'https://registry.npmjs.org/',
      userAgent: 'pnpm/x',
    };
    expect(assertNoUserPnpmConfig(defaults).userLevelSettings).toBe('none');
    expect(() => assertNoUserPnpmConfig({ ...defaults, 'node-options': '--x' })).toThrow(/node-options/);
    expect(() => assertNoUserPnpmConfig({ ...defaults, registry: 'http://example.invalid/' })).toThrow(/registry/);
  });
});

describe('every path and value is one argv element', () => {
  it('a snapshot directory and a store directory whose names contain spaces and & work for the frozen install', () => {
    const base = tmp('badgerds-argv-');
    const project = join(base, 'snap shot & x');
    const store = join(base, 'store dir & y');
    mkdirSync(project);
    writeFileSync(join(project, 'package.json'), `${JSON.stringify({ name: 'argv-probe', private: true, packageManager: ROOT_PM, dependencies: { 'is-number': '7.0.0' } })}\n`);
    runCorepack(project, ['pnpm', 'install', '--ignore-scripts', '--store-dir', store]); // writes the lockfile
    rmSync(join(project, 'node_modules'), { recursive: true, force: true });
    installSnapshot(project, store);
    expect(existsSync(join(project, 'pnpm-lock.yaml'))).toBe(true);
    // import by copy: no installed file shares an inode with the store
    const links = assertNoSharedLinks(join(project, 'node_modules'));
    expect(links.filesChecked).toBeGreaterThan(0);
    expect(links.maxLinks).toBe(1);
    expect(existsSync(store)).toBe(true);
    expect(runCorepack(project, ['pnpm', 'store', 'path', '--store-dir', store]).trim().startsWith(store)).toBe(true);
    expect(readdirSync(base).sort()).toEqual(['snap shot & x', 'store dir & y']);
  }, 60000);
});

describe('injection is computed from the implementations the core effectively selects', () => {
  const fn = () => {};

  it('the defaults themselves, or no seam at all, are not injected; any other implementation is', () => {
    expect(resolveCoreImplementations({}).injected).toBe(false);
    expect(resolveCoreImplementations(undefined).injected).toBe(false);
    expect(resolveCoreImplementations({ ...CORE_DEFAULTS }).injected).toBe(false);
    expect(resolveCoreImplementations({ measureBundle: fn })).toMatchObject({ injected: true, replaced: ['measureBundle'] });
    expect(resolveCoreImplementations({ receipt: 'f'.repeat(40) })).toMatchObject({ injected: true, replaced: ['receipt'] });
  });

  it('an inherited callback counts', () => {
    const seams = Object.create({ install: fn });
    expect(Object.keys(seams)).toEqual([]);
    const r = resolveCoreImplementations(seams);
    expect(r).toMatchObject({ injected: true, replaced: ['install'] });
    expect(r.impl.install).toBe(fn);
  });

  it('a non-enumerable callback counts', () => {
    const seams = {};
    Object.defineProperty(seams, 'build', { value: fn, enumerable: false });
    expect(Object.keys(seams)).toEqual([]);
    expect(resolveCoreImplementations(seams)).toMatchObject({ injected: true, replaced: ['build'] });
  });

  it('a prototype getter counts, and is read once (the resolved value is what runs)', () => {
    let reads = 0;
    class Seams {
      get toolchain() {
        reads += 1;
        return fn;
      }
    }
    const r = resolveCoreImplementations(new Seams());
    expect(r).toMatchObject({ injected: true, replaced: ['toolchain'] });
    expect(r.impl.toolchain).toBe(fn);
    expect(reads).toBe(1);
  });

  it('through the core: inherited and non-enumerable seams make the result not official', async () => {
    for (const shape of ['inherited', 'non-enumerable']) {
      const { d, head } = repo();
      const { out, io } = capture();
      const NAMES_ = NAMES;
      const own = {
        receipt: head,
        install() {},
        build(root) {
          for (const n of NAMES_) {
            mkdirSync(join(root, 'spike', n, 'dist'), { recursive: true });
            writeFileSync(join(root, 'spike', n, 'dist', 'index.js'), `export const built = "${n}";\n`);
          }
          return { A: null, B: null };
        },
        toolchain: async () => ({ toolchain: null, typescript: null }),
        measureAdaptation: () => ({ entries: { '.': { lines: 1, files: 1, sourceFiles: [], sharedCore: null } }, sharedTooling: [], classified: [], unassigned: [], identicalInGraph: [], outside: [] }),
        measureBundle: async () => ({ bytes: 10, compressedBytes: 5, runsBytes: [5, 5, 5, 5, 5], variation: 0 }),
      };
      let seams;
      if (shape === 'inherited') seams = Object.create(own);
      else {
        seams = {};
        for (const [k, v] of Object.entries(own)) Object.defineProperty(seams, k, { value: v, enumerable: false });
      }
      expect(Object.keys(seams)).toEqual([]);
      const code = await officialChildCore({ repo: d, sha: head }, io, seams);
      const result = JSON.parse(out.join(''));
      expect(code).toBe(1);
      expect(result.official).toBe(false);
      expect(result.officialBlockers).toContain('measurers were injected (not the pinned toolchain)');
    }
  });
});

describe('the classification pair comes from the committed blobs only', () => {
  it('a classification and reference written into the snapshot after the build, absent from the commit, are refused', async () => {
    const { d, head } = repo();
    const { out, io } = capture();
    const bytes = '{}\n';
    const digest = createHash('sha256').update(bytes).digest('hex');
    const seams = {
      receipt: head,
      install() {},
      build(root) {
        for (const n of NAMES) {
          mkdirSync(join(root, 'spike', n, 'dist'), { recursive: true });
          writeFileSync(join(root, 'spike', n, 'dist', 'index.js'), `export const built = "${n}";\n`);
        }
        return { A: null, B: null };
      },
      afterBuild(root) {
        mkdirSync(join(root, 'tools', 'measure'), { recursive: true });
        writeFileSync(join(root, 'tools', 'measure', 'adaptation-classification.json'), bytes);
        writeFileSync(join(root, 'tools', 'measure', 'classification.sha256'), `${digest}  adaptation-classification.json\n`);
      },
      toolchain: async () => ({ toolchain: null, typescript: null }),
    };
    await expect(officialChildCore({ repo: d, sha: head }, io, seams)).rejects.toThrow(/present in the snapshot but not in the measured commit/);
    expect(out.join('')).toBe('');
  });
});

describe('snapshot bytes are the blobs, whatever the source repository config and attributes say', () => {
  it('eol, ident and autocrlf from .git/info/attributes and local config do not transform the snapshot', () => {
    const d = makeRepo();
    dirs.push(d);
    const files = { 'a.txt': 'line one\nline two\n', 'b.js': 'export const id = "$Id$";\n', 'spike/c.json': '{"x":1}\n' };
    const head = commit(d, { files });
    writeFileSync(join(d, '.git', 'info', 'attributes'), '* text eol=crlf ident\n');
    git(d, ['config', 'core.autocrlf', 'true']);
    git(d, ['config', 'core.eol', 'crlf']);
    // control: a normal checkout in this repository really transforms the files
    const control = tmp('badgerds-control-');
    git(d, ['--work-tree', control, 'checkout', head, '--', '.']);
    expect(readFileSync(join(control, 'a.txt'), 'utf8')).toBe('line one\r\nline two\r\n');
    expect(readFileSync(join(control, 'b.js'), 'utf8')).toMatch(/\$Id: [0-9a-f]{40} \$/);

    const snap = extractSnapshot(d, head);
    try {
      for (const [rel, content] of Object.entries(files)) {
        expect(readFileSync(join(snap, ...rel.split('/')))).toEqual(Buffer.from(content));
        expect(readFileSync(join(snap, ...rel.split('/')))).toEqual(Buffer.from(git(d, ['cat-file', 'blob', `${head}:${rel}`]), 'utf8'));
      }
    } finally {
      removeSnapshot(snap);
    }
  });
});

describe('installed files share no inode', () => {
  it('a file with a second hard link is refused; single-link files pass', () => {
    const d = tmp('badgerds-links-');
    mkdirSync(join(d, 'pkg', 'lib'), { recursive: true });
    writeFileSync(join(d, 'pkg', 'lib', 'a.js'), 'a\n');
    writeFileSync(join(d, 'pkg', 'b.js'), 'b\n');
    expect(assertNoSharedLinks(d)).toEqual({ filesChecked: 2, maxLinks: 1 });
    const outside = tmp('badgerds-store-like-');
    linkSync(join(d, 'pkg', 'b.js'), join(outside, 'cas-entry'));
    expect(() => assertNoSharedLinks(d)).toThrow(/pkg\/b\.js has 2 links/);
  });

  it('the isolated install refuses to run outside the isolated environment', () => {
    expect(() => installIsolated(tmp('badgerds-not-isolated-'))).toThrow(/outside the isolated environment/);
  });
});
