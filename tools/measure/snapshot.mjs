// Clean snapshot of one measured SHA (official mode). Package map, sources, lockfile, build and toolchain all
// come from this directory, which is created under os.tmpdir() (outside every worktree), never reuses a
// pre-existing dist/ or node_modules/, and is removed after the run.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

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

/** Runs a command (corepack pnpm ...) in the snapshot; throws with the output tail on failure. */
export function runIn(dir, command, args) {
  const r = spawnSync([command, ...args].join(' '), { cwd: dir, encoding: 'utf8', shell: true, maxBuffer: 256 * 1024 * 1024, env: officialEnv(process.env) });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  if (r.status !== 0) throw new Error(`${command} ${args.join(' ')} failed (${r.status}): ${out.split('\n').slice(-15).join('\n')}`);
  return out;
}

/** Install flags that matter, explicit (the lockfile decides versions and tarballs; no scripts, no pnpmfile). */
export const INSTALL_ARGS = ['pnpm', 'install', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile'];

/** Frozen install of the snapshot's own lockfile; the content-addressed store is passed explicitly. */
export function installSnapshot(dir, storeDir) {
  runIn(dir, 'corepack', storeDir ? [...INSTALL_ARGS, '--store-dir', storeDir] : INSTALL_ARGS);
}

/** Builds the given workspace packages in the snapshot. Returns the failure message or null. */
export function buildPackages(dir, names) {
  const args = ['pnpm', ...names.flatMap((n) => ['--filter', n]), 'run', 'build'];
  try {
    runIn(dir, 'corepack', args);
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
 * npm_config_*, BROWSERSLIST*, pnpm overrides, ...) is simply not passed on. NODE_ENV is fixed to production.
 * Proxy and CA variables stay because they only affect transport; package integrity is checked by the lockfile.
 */
export const ENV_ALLOWLIST = Object.freeze([
  'PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR', 'HOME', 'HOMEDRIVE', 'HOMEPATH',
  'USERPROFILE', 'LOGONSERVER', 'USERDOMAIN', 'COMPUTERNAME', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMW6432', 'USERNAME', 'LANG',
  'LC_ALL', 'COREPACK_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'NPM_CONFIG_USERCONFIG', 'NPM_CONFIG_GLOBALCONFIG', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE',
]);
const FIXED_ENV = Object.freeze({ NODE_ENV: 'production', CI: '1', NG_CLI_ANALYTICS: 'false' });

/** Value of an environment variable, case-insensitive (Windows). */
function envGet(env, name) {
  const k = Object.keys(env).find((x) => x.toUpperCase() === name.toUpperCase());
  return k === undefined ? undefined : env[k];
}

/**
 * Fresh, empty user-level configuration for the child: a new directory under os.tmpdir() used as HOME, USERPROFILE,
 * APPDATA, LOCALAPPDATA and XDG_*; empty npm user and global config files; the corepack cache location made
 * explicit (it is a cache of the pinned package manager, not configuration). Remove with removeSnapshot(dir).
 * @param {NodeJS.ProcessEnv} parent
 */
export function createConfigIsolation(parent) {
  const dir = mkdtempSync(join(tmpdir(), `${PREFIX}cfg-`));
  const userConfig = join(dir, 'npmrc-user');
  const globalConfig = join(dir, 'npmrc-global');
  writeFileSync(userConfig, '');
  writeFileSync(globalConfig, '');
  const corepackHome =
    envGet(parent, 'COREPACK_HOME') ??
    (process.platform === 'win32' ? join(envGet(parent, 'LOCALAPPDATA') ?? '', 'node', 'corepack') : join(envGet(parent, 'HOME') ?? '', '.cache', 'node', 'corepack'));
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

/** True when the child's environment really is the isolated one (fresh dir under tmpdir, empty npm config files). */
export function envIsIsolated(env) {
  try {
    const home = envGet(env, 'HOME');
    const user = envGet(env, 'NPM_CONFIG_USERCONFIG');
    const glob = envGet(env, 'NPM_CONFIG_GLOBALCONFIG');
    if (!home || !user || !glob) return false;
    const tmp = resolve(tmpdir());
    if (dirname(resolve(home)) !== tmp || !basename(resolve(home)).startsWith(PREFIX)) return false;
    for (const k of ['USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME']) {
      if (envGet(env, k) !== home) return false;
    }
    return statSync(user).size === 0 && statSync(glob).size === 0;
  } catch {
    return false;
  }
}

/**
 * @param {NodeJS.ProcessEnv} parent
 * @param {ReturnType<typeof createConfigIsolation>} [isolation] when given, user-level configuration is isolated
 * @returns {Record<string, string>}
 */
export function officialEnv(parent, isolation) {
  const allowed = new Set(ENV_ALLOWLIST.map((k) => k.toUpperCase()));
  const env = {};
  for (const [k, v] of Object.entries(parent)) if (v !== undefined && allowed.has(k.toUpperCase())) env[k] = v;
  return { ...env, ...(isolation ? isolationEnv(isolation) : {}), ...FIXED_ENV };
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
