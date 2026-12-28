// Builds dist/ from scratch with ng-packagr (Angular Package Format, partial compilation) and checks that every
// file the package.json "exports" map points to was produced. Fails closed: dist/ is removed first, the ng-packagr
// cache is off, so every build compiles from the sources, and an error or a missing export target stops the build.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
rmSync(join(root, 'dist'), { recursive: true, force: true });

const { ngPackagr } = createRequire(import.meta.url)('ng-packagr');
try {
  await ngPackagr().forProject(join(root, 'ng-package.json')).withTsConfig(join(root, 'tsconfig.build.json')).withOptions({ cacheEnabled: false }).build();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

// ng-packagr writes an APF manifest at dist/package.json, merged from the package's own exports, so its relative paths
// point nowhere and it carries files: ["dist"]. The package is consumed and packed from its root package.json, whose
// exports name the built files directly, so the nested manifest is removed.
rmSync(join(root, 'dist', 'package.json'));

const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const targets = [manifest.types, ...Object.values(manifest.exports).flatMap((t) => (typeof t === 'string' ? [t] : Object.values(t)))];
const missing = targets.filter((target) => !existsSync(join(root, target)));
if (missing.length > 0) {
  console.error(`build: export targets missing after ng-packagr: ${missing.join(', ')}`);
  process.exit(1);
}
