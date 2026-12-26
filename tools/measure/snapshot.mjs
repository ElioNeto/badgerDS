// Clean snapshot of one measured SHA (official mode). Package map, sources, lockfile, build and toolchain all
// come from this directory, which is created under os.tmpdir() (outside every worktree), never reuses a
// pre-existing dist/ or node_modules/, and is removed after the run.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
  return git(repo, ['status', '--porcelain']).trim() !== '';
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

export const INSTALL_ARGS = ['pnpm', 'install', '--frozen-lockfile', '--ignore-scripts'];

/** Frozen install of the snapshot's own lockfile. */
export function installSnapshot(dir) {
  runIn(dir, 'corepack', INSTALL_ARGS);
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
  'LC_ALL', 'COREPACK_HOME', 'PNPM_HOME', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE',
]);
const FIXED_ENV = Object.freeze({ NODE_ENV: 'production', CI: '1', NG_CLI_ANALYTICS: 'false' });

/** @param {NodeJS.ProcessEnv} parent @returns {Record<string, string>} */
export function officialEnv(parent) {
  const allowed = new Set(ENV_ALLOWLIST.map((k) => k.toUpperCase()));
  const env = {};
  for (const [k, v] of Object.entries(parent)) if (v !== undefined && allowed.has(k.toUpperCase())) env[k] = v;
  return { ...env, ...FIXED_ENV };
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
