// Runs the repository's permissive-license policy (scripts/check-licenses.mjs and
// .license-allowlist.json) over a consumer's final installed tree, internal packages included.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findViolations } from '../../scripts/check-licenses.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Returns the violations (name, versions, license) over the WHOLE tree installed in `dir`, internal
 * spike packages included: they must declare a permitted license (MIT) like any other package.
 */
export function checkInstalledLicenses(dir) {
  const allowlist = JSON.parse(readFileSync(join(repoRoot, '.license-allowlist.json'), 'utf8'));
  const out = execSync('corepack pnpm licenses list --json', { cwd: dir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return findViolations(JSON.parse(out), allowlist.allowed, allowlist.exceptions ?? [], allowlist.packageExceptions ?? []);
}
