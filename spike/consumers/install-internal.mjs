// Resolves internal (spike) packages from local tarballs only. After the frozen install of the
// third-party tree, every internal name is pinned to a `file:` path both as a direct dependency and
// as a pnpm override, so a nested reference (an adapter tarball depending on the core tarball) never
// reaches the registry.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const toFileSpec = (tgz) => `file:${tgz.replaceAll('\\', '/')}`;

/** `entries`: { [packageName]: absolute tarball path }. Updates package.json and pnpm-workspace.yaml. */
export function pinInternalTarballs(dir, entries) {
  const pkgPath = join(dir, 'package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  pkg.dependencies ??= {};
  for (const [name, tgz] of Object.entries(entries)) pkg.dependencies[name] = toFileSpec(tgz);
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

  const wsPath = join(dir, 'pnpm-workspace.yaml');
  const base = existsSync(wsPath) ? readFileSync(wsPath, 'utf8').replace(/\s*$/, '\n') : '';
  const lines = Object.entries(entries).map(([name, tgz]) => `  ${JSON.stringify(name)}: ${JSON.stringify(toFileSpec(tgz))}`);
  // merge into an existing top-level `overrides:` block (a second key would be a duplicate in YAML)
  const rows = base.split('\n');
  const at = rows.indexOf('overrides:');
  if (at === -1) writeFileSync(wsPath, `${base}overrides:\n${lines.join('\n')}\n`);
  else {
    rows.splice(at + 1, 0, ...lines);
    writeFileSync(wsPath, rows.join('\n'));
  }
}
