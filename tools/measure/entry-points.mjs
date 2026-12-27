// Entry points of a package come from the exports of spike/package-map.json (the consumer-facing set;
// ADR-0001, "Entry points e pacotes"): one entry per exports key, the same set in A and B.
import { join } from 'node:path';

/**
 * @param {{packages: Record<string, {workspace: string, exports: Record<string, {import?: string}>}>}} packageMap
 * @param {string} packageName
 * @param {string} repoRoot
 * @returns {{key: string, importTarget: string, file: string}[]} file = absolute path of the built (dist) module.
 */
export function discoverEntryPoints(packageMap, packageName, repoRoot) {
  const pkg = packageMap.packages?.[packageName];
  if (!pkg) throw new Error(`package ${packageName} is not in the package map`);
  return Object.entries(pkg.exports).map(([key, target]) => {
    const importTarget = target?.import;
    if (typeof importTarget !== 'string') throw new Error(`export ${key} of ${packageName} has no import target`);
    return { key, importTarget, file: join(repoRoot, pkg.workspace, importTarget) };
  });
}
