// Which tarballs a consumer needs: the entry package plus its internal dependencies from package-map.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Entry package plus its internal (package-map) dependencies, dependencies first. */
export function closure(map, entry) {
  const out = [];
  const visit = (name) => {
    if (out.includes(name)) return;
    const pkg = map.packages[name];
    if (!pkg) throw new Error(`package-map.json has no package ${name}`);
    for (const dep of Object.keys(pkg.dependencies)) if (map.packages[dep]) visit(dep);
    out.push(name);
  };
  visit(entry);
  return out;
}

export function findTarball(dir, name) {
  if (!existsSync(dir)) return null;
  const prefix = `${name}-`;
  const hit = readdirSync(dir).find((f) => f.startsWith(prefix) && f.endsWith('.tgz') && /^\d/.test(f.slice(prefix.length)));
  return hit ? join(dir, hit) : null;
}

/** `found`: name to absolute tarball path; `missing`: names with no tarball in `dir`. */
export function resolveArtifacts(map, entry, dir) {
  const found = {};
  const missing = [];
  for (const name of closure(map, entry)) {
    const tgz = findTarball(dir, name);
    if (tgz) found[name] = tgz;
    else missing.push(name);
  }
  return { found, missing };
}
