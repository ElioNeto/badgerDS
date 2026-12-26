// Clean snapshot of one measured SHA (official mode). Package map, sources, lockfile, build and toolchain all
// come from this directory, which is created under os.tmpdir() (outside every worktree), never reuses a
// pre-existing dist/ or node_modules/, and is removed after the run.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

export const MARKER = '.badgerds-snapshot.json';
const PREFIX = 'badgerds-snapshot-';

function git(repo, args, env = {}) {
  const r = spawnSync('git', args, { cwd: repo, encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.error?.message ?? r.stderr.trim()}`);
  return r.stdout;
}

/** Full SHA of a commit-ish; throws when it does not name a commit of the repository. */
export function resolveSha(repo, rev) {
  let out;
  try {
    out = git(repo, ['rev-parse', '--verify', '--quiet', `${rev}^{commit}`]).trim();
  } catch {
    throw new Error(`commit ${rev} not found in ${repo}`);
  }
  if (!/^[0-9a-f]{40}$/.test(out)) throw new Error(`commit ${rev} not found in ${repo}`);
  return out;
}

/** True when the repository has ANY uncommitted change (tracked or untracked): git status --porcelain not empty. */
export function isDirty(repo) {
  // explicit flags and neutralized config: neither status.showUntrackedFiles=no nor a user-level excludes file may hide a file
  return git(repo, ['-c', 'status.showUntrackedFiles=all', '-c', 'core.excludesFile=', 'status', '--porcelain', '--untracked-files=all']).trim() !== '';
}

/** Full SHA of the checked-out HEAD. */
export function headOf(repo) {
  return resolveSha(repo, 'HEAD');
}

/** Exact tree of `sha` written to a new temp directory (no archive filters, no line-ending conversion). */
export function extractSnapshot(repo, sha) {
  const tracked = git(repo, ['ls-tree', '-r', '--name-only', sha]).split('\n').filter(Boolean);
  const built = tracked.filter((p) => /(^|\/)(dist|node_modules)\//.test(p));
  if (built.length > 0) throw new Error(`the measured SHA tracks build output (${built[0]}); refusing to use it as a clean snapshot`);
  const dir = mkdtempSync(join(tmpdir(), PREFIX));
  const idxDir = mkdtempSync(join(tmpdir(), `${PREFIX}idx-`));
  try {
    const env = { GIT_INDEX_FILE: join(idxDir, 'index') };
    git(repo, ['-c', 'core.autocrlf=false', 'read-tree', sha], env);
    git(repo, ['-c', 'core.autocrlf=false', 'checkout-index', '-a', '-f', `--prefix=${dir.split(sep).join('/')}/`], env);
    writeFileSync(join(dir, MARKER), `${JSON.stringify({ sha })}\n`);
  } catch (e) {
    removeSnapshot(dir);
    throw e;
  } finally {
    rmSync(idxDir, { recursive: true, force: true });
  }
  return dir;
}

/** Throws unless dir is a snapshot of exactly `sha` (guards a valid SHA paired with another tree). */
export function verifySnapshot(dir, sha) {
  const marker = join(dir, MARKER);
  if (!existsSync(marker)) throw new Error(`${dir} is not a measurement snapshot`);
  const got = JSON.parse(readFileSync(marker, 'utf8')).sha;
  if (got !== sha) throw new Error(`snapshot is of ${got}, not of the measured SHA ${sha}`);
}

/** Throws unless file lies inside root (an artifact of another tree is refused). */
export function assertInside(root, file) {
  const rel = relative(resolve(root), resolve(file));
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) throw new Error(`${file} is outside the measured snapshot ${root}`);
}

/** Corepack of the running Node installation, executed as a script by this node (no shell, no PATH lookup). */
export function corepackScript() {
  const file = join(dirname(process.execPath), 'node_modules', 'corepack', 'dist', 'corepack.js');
  if (!existsSync(file)) throw new Error('corepack is not present next to the running node executable');
  return file;
}

/**
 * Runs `corepack <args>` in `dir`. Every path and value is one argv element (no shell, no string concatenation),
 * so a path with spaces or shell metacharacters stays one argument. Throws with the output tail on failure.
 * @param {string} dir
 * @param {string[]} args
 * @param {Record<string, string>} [env] defaults to officialEnv(process.env)
 * @returns {string} stdout
 */
export function runCorepack(dir, args, env = officialEnv(process.env)) {
  const r = spawnSync(process.execPath, [corepackScript(), ...args], { cwd: dir, encoding: 'utf8', shell: false, maxBuffer: 256 * 1024 * 1024, env });
  if (r.error || r.status !== 0) {
    const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
    throw new Error(`corepack ${args.join(' ')} failed (${r.status ?? r.error?.message}): ${out.split('\n').slice(-15).join('\n')}`);
  }
  return r.stdout ?? '';
}

/** Install flags that matter, explicit (the lockfile decides versions and tarballs; no scripts, no pnpmfile). */
export const INSTALL_ARGS = ['pnpm', 'install', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile'];

/** Frozen install of the snapshot's own lockfile; the content-addressed store is passed explicitly (argv). */
export function installSnapshot(dir, storeDir) {
  runCorepack(dir, storeDir ? [...INSTALL_ARGS, '--store-dir', storeDir] : INSTALL_ARGS);
}

/** Builds the given workspace packages in the snapshot. Returns the failure message or null. */
export function buildPackages(dir, names) {
  const args = ['pnpm', ...names.flatMap((n) => ['--filter', n]), 'run', 'build'];
  try {
    runCorepack(dir, args);
    return null;
  } catch (e) {
    return e.message;
  }
}

/** Removes a snapshot directory; refuses anything that is not a snapshot under os.tmpdir(). */
export function removeSnapshot(dir) {
  const root = resolve(dir);
  const tmp = resolve(tmpdir());
  if (dirname(root) !== tmp || !basename(root).startsWith(PREFIX)) throw new Error(`refusing to remove ${dir}: not a snapshot directory`);
  rmSync(root, { recursive: true, force: true });
}

/**
 * Environment of every child process of the official path: an ALLOWLIST (never a denylist). Anything that could
 * change resolution, the bundler or the package manager (NODE_OPTIONS, NODE_PATH, ESBUILD_BINARY_PATH, VITE_*,
 * npm_config_*, BROWSERSLIST*, pnpm overrides, ...) is simply not passed on. NODE_ENV is fixed to production and
 * PATH is never inherited: it is rebuilt from allowlistedPath().
 * Proxy and CA variables stay because they only affect transport; package integrity is checked by the lockfile.
 */
export const ENV_ALLOWLIST = Object.freeze([
  'PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'HOMEDRIVE', 'HOMEPATH',
  'USERPROFILE', 'LOGONSERVER', 'USERDOMAIN', 'COMPUTERNAME', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMW6432', 'USERNAME', 'LANG',
  'LC_ALL', 'COREPACK_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'NPM_CONFIG_USERCONFIG', 'NPM_CONFIG_GLOBALCONFIG', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE',
]);
const FIXED_ENV = Object.freeze({ NODE_ENV: 'production', CI: '1', NG_CLI_ANALYTICS: 'false' });

/** Value of an environment variable, case-insensitive (Windows). */
export function envGet(env, name) {
  const k = Object.keys(env).find((x) => x.toUpperCase() === name.toUpperCase());
  return k === undefined ? undefined : env[k];
}

const samePath = (a, b) => (process.platform === 'win32' ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b));

/** The Windows directory, from the system (validated shape), never a user-chosen location. */
function windowsDir() {
  const v = envGet(process.env, 'SystemRoot') ?? envGet(process.env, 'WINDIR');
  if (!v || !/^[A-Za-z]:\\Windows$/i.test(v)) throw new Error('could not determine the Windows system directory (SystemRoot)');
  return v;
}

/** git is needed by the child (snapshot extraction, rules gate): only a system-wide installation is accepted. */
function systemGitDir() {
  if (process.platform === 'win32') {
    for (const name of ['ProgramW6432', 'ProgramFiles']) {
      const pf = envGet(process.env, name);
      if (pf && /^[A-Za-z]:\\Program Files$/i.test(pf) && existsSync(join(pf, 'Git', 'cmd', 'git.exe'))) return join(pf, 'Git', 'cmd');
    }
  } else {
    for (const d of ['/usr/bin', '/bin', '/usr/local/bin']) if (existsSync(join(d, 'git'))) return d;
  }
  throw new Error('git was not found in a system-wide location (Program Files\\Git\\cmd, /usr/bin, /bin, /usr/local/bin)');
}

/**
 * The child's PATH, built from an ALLOWLIST (no inherited entry, no user directory): the directory of the running
 * node executable, the OS system directories, and the directory of a system-wide git (the child runs git).
 * @returns {{dir: string, kind: string}[]}
 */
export function allowlistedPath() {
  const out = [{ dir: dirname(process.execPath), kind: 'directory of the running node executable' }];
  let system = ['/usr/bin', '/bin', '/usr/sbin', '/sbin'];
  if (process.platform === 'win32') {
    const w = windowsDir();
    system = [join(w, 'System32'), w, join(w, 'System32', 'Wbem'), join(w, 'System32', 'WindowsPowerShell', 'v1.0')];
  }
  for (const dir of system) out.push({ dir, kind: 'OS system directory' });
  const g = systemGitDir();
  if (!out.some((e) => samePath(e.dir, g))) out.push({ dir: g, kind: 'directory of the system-wide git installation' });
  return out;
}

/** PATH value of the official environment. */
export const allowlistedPathValue = () =>
  allowlistedPath()
    .map((e) => e.dir)
    .join(delimiter);

/** True when the PATH of `env` is exactly the allowlisted one. */
export const pathIsAllowlisted = (env) => envGet(env, 'PATH') === allowlistedPathValue();

const CFG_PREFIX = `${PREFIX}cfg-`;
const ISOLATION_ENTRIES = Object.freeze(['corepack', 'npmrc-global', 'npmrc-user']);

/**
 * Fresh, empty user-level configuration for the child: a NEW directory with a random name under os.tmpdir(),
 * asserted empty, used as HOME, USERPROFILE, APPDATA, LOCALAPPDATA and XDG_*; two empty npm config files and an
 * empty COREPACK_HOME are created inside it, so the package manager is obtained per the repository's
 * packageManager field (no inherited Corepack cache). Remove with removeSnapshot(dir).
 */
export function createConfigIsolation() {
  const dir = mkdtempSync(join(tmpdir(), CFG_PREFIX));
  if (readdirSync(dir).length !== 0) throw new Error('the new isolation directory is not empty');
  const userConfig = join(dir, 'npmrc-user');
  const globalConfig = join(dir, 'npmrc-global');
  const corepackHome = join(dir, 'corepack');
  writeFileSync(userConfig, '', { flag: 'wx' });
  writeFileSync(globalConfig, '', { flag: 'wx' });
  mkdirSync(corepackHome);
  return { dir, userConfig, globalConfig, corepackHome };
}

/** Environment overlay that points every user-level configuration location at the isolation directory. */
export function isolationEnv({ dir, userConfig, globalConfig, corepackHome }) {
  // Windows derives HOMEDRIVE and HOMEPATH from the profile directory: they follow the isolated home too
  const drive = /^([A-Za-z]:)(.*)$/.exec(dir);
  return {
    ...(process.platform === 'win32' && drive ? { HOMEDRIVE: drive[1], HOMEPATH: drive[2] } : {}),
    HOME: dir,
    USERPROFILE: dir,
    APPDATA: dir,
    LOCALAPPDATA: dir,
    XDG_CONFIG_HOME: dir,
    XDG_DATA_HOME: dir,
    XDG_CACHE_HOME: dir,
    NPM_CONFIG_USERCONFIG: userConfig,
    NPM_CONFIG_GLOBALCONFIG: globalConfig,
    COREPACK_HOME: corepackHome,
  };
}

/**
 * Why `env` is not the isolated environment, or null. Structural check: HOME is a real directory created by
 * createConfigIsolation under os.tmpdir(), every profile variable points at it, and the npm config files and
 * COREPACK_HOME are the ones created inside it. With `fresh` (checked by the child before anything runs), HOME
 * must still be exactly as created: only those three entries, both files empty, COREPACK_HOME empty.
 * @param {NodeJS.ProcessEnv} env
 * @param {{fresh?: boolean}} [o]
 * @returns {string | null}
 */
export function isolationProblem(env, { fresh = false } = {}) {
  try {
    const home = envGet(env, 'HOME');
    if (!home) return 'HOME is not set';
    if (dirname(resolve(home)) !== resolve(tmpdir()) || !basename(resolve(home)).startsWith(CFG_PREFIX)) return 'HOME is not an isolation directory under os.tmpdir()';
    const h = lstatSync(home);
    if (!h.isDirectory() || h.isSymbolicLink()) return 'HOME is not a real directory';
    for (const k of ['USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME']) {
      if (envGet(env, k) !== home) return `${k} does not point at the isolated HOME`;
    }
    const expected = { NPM_CONFIG_USERCONFIG: join(home, 'npmrc-user'), NPM_CONFIG_GLOBALCONFIG: join(home, 'npmrc-global'), COREPACK_HOME: join(home, 'corepack') };
    for (const [k, v] of Object.entries(expected)) if (envGet(env, k) !== v) return `${k} is not the one created in the isolated HOME`;
    for (const k of ['NPM_CONFIG_USERCONFIG', 'NPM_CONFIG_GLOBALCONFIG']) {
      const st = lstatSync(expected[k]);
      if (!st.isFile() || st.size !== 0) return `${k} is not an empty regular file`;
    }
    const cp = lstatSync(expected.COREPACK_HOME);
    if (!cp.isDirectory() || cp.isSymbolicLink()) return 'COREPACK_HOME is not a real directory';
    if (fresh) {
      const entries = readdirSync(home).sort();
      if (JSON.stringify(entries) !== JSON.stringify(ISOLATION_ENTRIES)) return `HOME is not fresh (entries: ${entries.join(', ')})`;
      if (readdirSync(expected.COREPACK_HOME).length !== 0) return 'HOME is not fresh (COREPACK_HOME is not empty)';
    }
    return null;
  } catch (e) {
    return `isolation check failed: ${e.message}`;
  }
}

/** True when the environment is the isolated one (structural; see isolationProblem). */
export const envIsIsolated = (env) => isolationProblem(env) === null;

/**
 * @param {NodeJS.ProcessEnv} parent
 * @param {ReturnType<typeof createConfigIsolation>} [isolation] when given, user-level configuration is isolated
 * @returns {Record<string, string>}
 */
export function officialEnv(parent, isolation) {
  const allowed = new Set(ENV_ALLOWLIST.map((k) => k.toUpperCase()));
  const env = {};
  for (const [k, v] of Object.entries(parent)) if (v !== undefined && k.toUpperCase() !== 'PATH' && allowed.has(k.toUpperCase())) env[k] = v;
  return { ...env, PATH: allowlistedPathValue(), ...(isolation ? isolationEnv(isolation) : {}), ...FIXED_ENV };
}

/** `pnpm@x.y.z` with an optional `+<algo>.<hex>` suffix, as Corepack reads the packageManager field. */
export function parsePackageManagerField(field) {
  const m = typeof field === 'string' ? /^(pnpm)@(\d+\.\d+\.\d+)(?:\+(sha(?:1|224|256|384|512))\.([0-9a-f]+))?$/.exec(field) : null;
  if (!m) throw new Error(`refusing: the packageManager field ${JSON.stringify(field)} is not pnpm@<x.y.z>[+<algo>.<hex>]`);
  return { name: m[1], version: m[2], hash: m[3] ? `${m[3]}.${m[4]}` : null };
}

/**
 * Asserts that the package manager actually run is the one of the packageManager field, obtained by Corepack in
 * the fresh COREPACK_HOME, and, when the field carries a hash, that Corepack recorded exactly that hash.
 * @param {{field: string, versionRun: string, corepackHome: string}} o
 */
export function assertPackageManager({ field, versionRun, corepackHome }) {
  const pm = parsePackageManagerField(field);
  if (versionRun !== pm.version) throw new Error(`refusing: the package manager run is ${pm.name} ${versionRun}, the packageManager field says ${pm.version}`);
  const metaFile = join(corepackHome, 'v1', pm.name, pm.version, '.corepack');
  if (!existsSync(metaFile)) throw new Error(`refusing: ${pm.name} ${pm.version} was not obtained by Corepack into the fresh COREPACK_HOME`);
  const recorded = JSON.parse(readFileSync(metaFile, 'utf8')).hash ?? null;
  if (pm.hash && recorded !== pm.hash) throw new Error(`refusing: Corepack recorded ${recorded} for ${pm.name} ${pm.version}, the packageManager field says ${pm.hash}`);
  return {
    field,
    name: pm.name,
    versionRun,
    hashInField: pm.hash,
    hashAsserted: Boolean(pm.hash),
    corepackRecordedHash: recorded,
    obtainedBy: 'Corepack of the running node, into a fresh empty COREPACK_HOME, per the packageManager field',
  };
}

/** What `pnpm config list --json` prints when no user-level or global setting exists (registry defaults only). */
export const PNPM_DEFAULT_CONFIG = Object.freeze({
  '@jsr:registry': 'https://npm.jsr.io/',
  registries: {
    'https://npm.jsr.io/': { scopes: ['@jsr'] },
    'https://npm.pkg.github.com/': { prefix: 'gh' },
    'https://registry.npmjs.org/': { scopes: ['@'], prefix: 'npmjs' },
  },
  registry: 'https://registry.npmjs.org/',
});

/** Throws unless the parsed `pnpm config list --json` holds only pnpm's defaults (userAgent aside). */
export function assertNoUserPnpmConfig(list) {
  const rest = { ...(list ?? {}) };
  delete rest.userAgent;
  const extra = Object.keys(rest).filter((k) => !(k in PNPM_DEFAULT_CONFIG));
  const changed = Object.keys(PNPM_DEFAULT_CONFIG).filter((k) => JSON.stringify(rest[k]) !== JSON.stringify(PNPM_DEFAULT_CONFIG[k]));
  if (extra.length || changed.length) {
    throw new Error(`refusing: pnpm reports configuration beyond its defaults in the isolated environment (${[...extra, ...changed].join(', ')})`);
  }
  return { command: 'pnpm config list --json', keys: Object.keys(list ?? {}).sort(), userLevelSettings: 'none' };
}

/**
 * In the isolated child, before the install: obtains the package manager per the snapshot's packageManager field
 * (fresh COREPACK_HOME), asserts its version (and hash when the field carries one) and confirms that pnpm sees no
 * user-level configuration (probe project inside the isolated HOME). Returns what goes into the provenance.
 * @param {string} root snapshot directory
 */
export function preparePackageManager(root) {
  const field = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).packageManager;
  parsePackageManagerField(field);
  const versionRun = runCorepack(root, ['pnpm', '--version']).trim();
  const packageManager = assertPackageManager({ field, versionRun, corepackHome: envGet(process.env, 'COREPACK_HOME') ?? '' });
  const probe = join(envGet(process.env, 'HOME') ?? '', 'pm-probe');
  mkdirSync(probe);
  writeFileSync(join(probe, 'package.json'), `${JSON.stringify({ name: 'pm-probe', private: true, packageManager: field })}\n`);
  const pnpmConfig = assertNoUserPnpmConfig(JSON.parse(runCorepack(probe, ['pnpm', 'config', 'list', '--json'])));
  return { packageManager: { ...packageManager, corepackVersion: runCorepack(root, ['--version']).trim() }, pnpmConfig };
}

/** Keys of `env` that are neither allowlisted nor fixed. */
export function unexpectedEnvKeys(env) {
  const allowed = new Set([...ENV_ALLOWLIST, ...Object.keys(FIXED_ENV)].map((k) => k.toUpperCase()));
  return Object.keys(env).filter((k) => !allowed.has(k.toUpperCase()));
}

/** True when every key of `env` is allowlisted or fixed (the child checks its own environment with this). */
export function envIsSanitized(env) {
  const allowed = new Set([...ENV_ALLOWLIST, ...Object.keys(FIXED_ENV)].map((k) => k.toUpperCase()));
  return Object.keys(env).every((k) => allowed.has(k.toUpperCase())) && env.NODE_ENV === 'production';
}

function filesUnder(dir) {
  const out = [];
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, d.name);
    if (d.isDirectory()) out.push(...filesUnder(abs));
    else if (d.isFile()) out.push(abs);
  }
  return out.sort();
}

/** sha256 of every file under <pkgDir>/dist for the given package directories, keyed by path relative to root. */
export function recordArtifactHashes(root, pkgDirs) {
  const hashes = {};
  for (const pkg of pkgDirs) {
    const dist = join(pkg, 'dist');
    if (!existsSync(dist)) continue;
    for (const f of filesUnder(dist)) hashes[relative(root, f).split(sep).join('/')] = createHash('sha256').update(readFileSync(f)).digest('hex');
  }
  return hashes;
}

/** Throws unless the artifacts on disk are exactly the ones recorded right after the build (same files, same bytes). */
export function verifyArtifactHashes(root, pkgDirs, recorded) {
  const now = recordArtifactHashes(root, pkgDirs);
  const keys = new Set([...Object.keys(recorded), ...Object.keys(now)]);
  for (const k of [...keys].sort()) {
    if (recorded[k] !== now[k]) throw new Error(`artifact ${k} changed between the build and the measurement (${recorded[k] ? 'content differs or file removed' : 'unexpected file'})`);
  }
}
