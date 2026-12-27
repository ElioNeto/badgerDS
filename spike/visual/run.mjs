// Visual baseline runner.
//
//   node spike/visual/run.mjs [--update] [--variants a-react,...]   (inside the pinned Linux image / CI)
//   node spike/visual/run.mjs [--update]                            (any other host: delegated to the image)
//
// The baseline is Linux-only (file names end in -chromium-linux.png). On a host that is not Linux the
// run is delegated to the pinned Playwright image through update-baseline.mjs, so `pnpm test:visual`
// always compares against the committed baseline in the same environment that generated it.
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VARIANTS } from './build-variants.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');

function main() {
  const argv = process.argv.slice(2);
  const update = argv.includes('--update');
  const at = argv.indexOf('--variants');
  const variants = at >= 0 ? argv[at + 1].split(',') : Object.keys(VARIANTS);
  for (const v of variants) if (!VARIANTS[v]) throw new Error(`unknown variant ${v}`);

  if (process.platform !== 'linux') {
    const args = [join(here, 'update-baseline.mjs'), update ? 'update' : 'verify'];
    return spawnSync(process.execPath, args, { cwd: repoRoot, stdio: 'inherit' }).status ?? 1;
  }

  let status = spawnSync(process.execPath, [join(here, 'build-variants.mjs'), '--variants', variants.join(',')], { cwd: repoRoot, stdio: 'inherit' }).status ?? 1;
  if (status !== 0) return status;
  for (const variant of variants) {
    console.log(`\n> visual ${variant}${update ? ' (update)' : ''}`);
    const args = [join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--config', join(here, 'vitest.config.ts')];
    if (update) args.push('--update');
    const r = spawnSync(process.execPath, args, { cwd: repoRoot, stdio: 'inherit', env: { ...process.env, VISUAL_VARIANT: variant, CI: update ? '' : '1' } });
    if (r.status !== 0) status = r.status ?? 1;
  }
  return status;
}

process.exitCode = main();
