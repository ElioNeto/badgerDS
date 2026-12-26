// Tests that go through the official ENTRY points (not only helpers): the parent that starts the child, the
// child core past install and build, the dirty check with hostile git config, config isolation with a real
// package manager, and the esbuild module and executable validation. Isolated temp repos and temp dirs only.
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { commit, git, makeRepo, removeDir } from '../../scripts/test-helpers.mjs';
import { ADR_PATH } from './check-rules-frozen.mjs';
import { officialChildCore, officialPreflight, runOfficialParent } from './run-measurements.mjs';
import { createConfigIsolation, envIsIsolated, isDirty, isolationEnv, officialEnv, removeSnapshot } from './snapshot.mjs';
import { validateEsbuild } from './toolchain.mjs';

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
    await expect(officialChildCore({ repo: d, sha: head, storeDir: tmpdir() }, io, seamsFor(head, false))).rejects.toThrow(/not installed/);
  });

  it('refuses artifact content substituted inside the same snapshot between the build and the measurement', async () => {
    const { d, head } = repo();
    const { out, io } = capture();
    await expect(officialChildCore({ repo: d, sha: head, storeDir: tmpdir() }, io, seamsFor(head, true))).rejects.toThrow(
      /artifact spike\/pa-react\/dist\/index\.js changed between the build and the measurement/,
    );
    expect(out.join('')).toBe('');
  });
});

describe('official parent starts the child with the sanitized, isolated environment', () => {
  it('ambient NODE_ENV, ESBUILD_BINARY_PATH, NODE_OPTIONS, VITE_* and npm_config_* do not reach the child', async () => {
    const { d, head } = repo();
    const hostile = { NODE_ENV: 'development', ESBUILD_BINARY_PATH: '/nonexistent/esbuild', NODE_OPTIONS: '--no-warnings', VITE_X: '1', npm_config_registry: 'http://example.invalid' };
    const saved = Object.fromEntries(Object.keys(hostile).map((k) => [k, process.env[k]]));
    Object.assign(process.env, hostile);
    const { err, io } = capture();
    let code;
    try {
      code = runOfficialParent({ repo: d, sha: head }, io, { receipt: head, storeDir: tmpdir() });
    } finally {
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
    const text = err.join('');
    // the child accepted its environment (no refusal about it) and went on to the gate, which fails because the
    // fixed receipt does not exist in this temp repository
    expect(text).not.toMatch(/sanitized allowlist|not isolated/);
    expect(text).toMatch(/merge-base/);
    expect(code).toBe(2);
  });

  it('the child refuses an environment that is sanitized but whose user config is not isolated', () => {
    const { d, head } = repo();
    const r = spawnSync(process.execPath, [join(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), 'run-measurements.mjs'), '--official-child', '--repo', d, '--sha', head, '--store-dir', tmpdir()], {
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
    const get = (env, key) => spawnSync(`corepack pnpm config get ${key}`, { cwd: project, encoding: 'utf8', shell: true, env }).stdout.trim();

    // control: the inherited profile really changes pnpm's behaviour
    expect(get(inherited, 'node-options')).toBe('--max-old-space-size=123');
    expect(get(inherited, 'script-shell')).toBe('C:/nonexistent/sh.exe');

    const isolation = createConfigIsolation(inherited);
    try {
      const env = officialEnv(inherited, isolation);
      expect(envIsIsolated(env)).toBe(true);
      expect(envIsIsolated(officialEnv(inherited))).toBe(false);
      expect(get(env, 'node-options')).toBe('undefined');
      expect(get(env, 'script-shell')).toBe('undefined');
      expect(env.HOME).not.toBe(fakeHome);
      expect(env.NPM_CONFIG_USERCONFIG).toContain('npmrc-user');
      expect(isolationEnv(isolation).COREPACK_HOME).toBe(corepackHome);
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
