// The versioned reference that pins the adaptation classification (adaptation-classification.json) by sha256.
//
// Official use takes the reference ONLY from the fixed committed path tools/measure/classification.sha256 of the
// repository being measured or decided, and parses it STRICTLY: the whole content must be exactly
// "<64 lowercase hex>  adaptation-classification.json" followed by at most one LF. Anything else (a second line,
// a trailing token, uppercase, CRLF, another file name, an empty file) is refused, never truncated.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export const CLASSIFICATION_FILE = 'adaptation-classification.json';
export const REFERENCE_PATH = 'tools/measure/classification.sha256';
const STRICT = /^([0-9a-f]{64}) {2}adaptation-classification\.json\n?$/;

/**
 * @param {unknown} text the whole content of the reference file
 * @returns {string} the 64-hex digest
 */
export function parseClassificationReference(text) {
  const m = typeof text === 'string' ? STRICT.exec(text) : null;
  if (!m) {
    throw new TypeError(
      `refusing: ${REFERENCE_PATH} must contain exactly "<64 lowercase hex>  ${CLASSIFICATION_FILE}" with at most one trailing LF (no CR, no other line or token)`,
    );
  }
  return m[1];
}

function git(cwd, args) {
  // neutral git: no system or global configuration, no attributes file; blobs are read raw (cat-file)
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null', GIT_ATTR_NOSYSTEM: '1' };
  const r = spawnSync('git', ['-c', 'core.attributesFile=', ...args], { cwd, env, encoding: 'utf8', shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
  if (r.error) throw new Error(`could not run git ${args[0]} in the reference repository: ${r.error.message}`);
  return r;
}

/**
 * The reference committed at HEAD of `repoDir` (the committed bytes, not the working file); a local
 * modification of the reference file is refused.
 * @param {string} repoDir
 * @returns {{sha256: string, source: string, official: true}}
 */
export function readCommittedReference(repoDir) {
  const head = git(repoDir, ['rev-parse', '--verify', 'HEAD^{commit}']);
  if (head.status !== 0) throw new Error(`refusing: the reference repository has no commit (${head.stderr.trim()})`);
  const status = git(repoDir, ['-c', 'core.excludesFile=', 'status', '--porcelain', '--untracked-files=all', '--', REFERENCE_PATH]);
  if (status.status !== 0) throw new Error(`refusing: git status of ${REFERENCE_PATH} failed (${status.stderr.trim()})`);
  if (status.stdout.trim() !== '') throw new Error(`refusing: ${REFERENCE_PATH} has uncommitted changes; the reference is the committed file`);
  const shown = git(repoDir, ['cat-file', 'blob', `${head.stdout.trim()}:${REFERENCE_PATH}`]);
  if (shown.status !== 0) throw new Error(`refusing: ${REFERENCE_PATH} is not committed at HEAD`);
  return { sha256: parseClassificationReference(shown.stdout), source: `committed ${REFERENCE_PATH} at ${head.stdout.trim()}`, official: true };
}

/**
 * A reference from an arbitrary file: tests and dry runs only; it can never make a result official.
 * @param {string} file
 * @returns {{sha256: string, source: string, official: false}}
 */
export function readReferenceFile(file) {
  return { sha256: parseClassificationReference(readFileSync(file, 'utf8')), source: 'reference file given explicitly (tests or dry run; not official)', official: false };
}
