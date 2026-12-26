// Runs the repository's permissive-license policy (scripts/check-licenses.mjs and
// .license-allowlist.json) over a consumer's final installed tree.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findViolations } from '../../scripts/check-licenses.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * Returns the violations (name, versions, license) in the tree installed in `dir`. Internal spike
 * packages are skipped by name: their own license is checked where they are built.
 */
export function checkInstalledLicenses(dir, internalNames = []) {
  const allowlist = JSON.parse(readFileSync(join(repoRoot, '.license-allowlist.json'), 'utf8'));
  const out = execSync('corepack pnpm licenses list --json', { cwd: dir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const byLicense = JSON.parse(out);
  const skip = new Set(internalNames);
  const filtered = Object.fromEntries(
    Object.entries(byLicense).map(([license, pkgs]) => [license, pkgs.filter((p) => !skip.has(p.name))]),
  );
  return findViolations(filtered, allowlist.allowed, allowlist.exceptions ?? [], allowlist.packageExceptions ?? []);
}
