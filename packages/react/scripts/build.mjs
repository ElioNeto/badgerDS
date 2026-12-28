// Builds dist/ from scratch: tsc emits ESM and .d.ts (tsconfig.build.json), then every .css under src/ is copied
// next to its module, because the components import their stylesheet (`import './icon.css'`) and the consumer's
// bundler resolves it. Fails closed: dist/ is removed first, and a tsc error stops the build.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });

const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
const result = spawnSync(process.execPath, [tsc, '-p', join(root, 'tsconfig.build.json')], { stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);

cpSync(join(root, 'src'), dist, { recursive: true, filter: (source) => !/\.[^\\/]+$/.test(source) || source.endsWith('.css') });
if (!existsSync(join(dist, 'index.js')) || !existsSync(join(dist, 'index.d.ts'))) {
  console.error('build: dist/index.js or dist/index.d.ts is missing');
  process.exit(1);
}
