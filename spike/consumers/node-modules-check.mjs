// Checks that a consumer's node_modules does not contain the other framework.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const isAngular = (name) => name.startsWith('@angular/');
const isReact = (name) => name === 'react' || name === 'react-dom' || name === '@types/react' || name === '@types/react-dom';
const otherFramework = { react: isAngular, angular: isReact };

// pnpm store directory names look like `@angular+core@22.3.4_...` or `react@19.3.1`.
function storeDirToName(dir) {
  const decoded = dir.startsWith('@') ? dir.replace('+', '/') : dir;
  const at = decoded.indexOf('@', 1);
  return at === -1 ? decoded : decoded.slice(0, at);
}

/**
 * Returns the offending package names found in `nodeModulesDir` for a consumer of `framework`
 * ('react' or 'angular'): top-level packages, scoped packages and the pnpm store.
 */
export function findOtherFramework(nodeModulesDir, framework) {
  const isOther = otherFramework[framework];
  if (!isOther) throw new Error(`unknown framework: ${framework}`);
  if (!existsSync(nodeModulesDir)) return [];
  const found = new Set();
  for (const entry of readdirSync(nodeModulesDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    if (entry.name.startsWith('@')) {
      for (const sub of readdirSync(join(nodeModulesDir, entry.name))) {
        if (isOther(`${entry.name}/${sub}`)) found.add(`${entry.name}/${sub}`);
      }
    } else if (isOther(entry.name)) found.add(entry.name);
  }
  const store = join(nodeModulesDir, '.pnpm');
  if (existsSync(store)) {
    for (const dir of readdirSync(store)) {
      const name = storeDirToName(dir);
      if (isOther(name)) found.add(name);
    }
  }
  return [...found].sort();
}
