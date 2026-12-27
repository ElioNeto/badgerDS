// Generates (update) or checks (verify) the Linux visual baseline inside the pinned Playwright image.
//
//   node spike/visual/update-baseline.mjs update [--variants a-react,...]  -> rewrites spike/visual/__screenshots__/ (only those variants if given)
//   node spike/visual/update-baseline.mjs verify [--variants a-react,...]  -> compares against the committed baseline
//
// The repository is mounted READ-ONLY at /src (literal host path, derived from this file) and copied to
// /work inside the container without node_modules, .git or build output, so the host tree is never
// touched and the host's Windows node_modules never reach Linux. Only update mounts a writable
// directory (spike/visual/__screenshots__) at /out.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Official Playwright image for 1.66.1 (Ubuntu 24.04 "noble"), by digest of the multi-arch index.
// Source: GET https://mcr.microsoft.com/v2/playwright/manifests/v1.66.1-noble, header Docker-Content-Digest,
// read 2026-12-27 (UTC). Must match the `visual` job image in .github/workflows/ci.yml (pin.test.mjs checks it).
export const IMAGE = 'mcr.microsoft.com/playwright@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199';

function main() {
  const mode = process.argv[2];
  if (mode !== 'update' && mode !== 'verify') {
    console.error('usage: node spike/visual/update-baseline.mjs update|verify [--variants a-react,...]');
    return 2;
  }
  const at = process.argv.indexOf('--variants');
  const variants = at >= 0 ? (process.argv[at + 1] ?? '') : '';
  if (at >= 0 && !variants.split(',').every((v) => ['a-react', 'a-angular', 'b-react', 'b-angular'].includes(v))) {
    console.error('unknown variant in --variants: ' + variants);
    return 2;
  }
  const here = dirname(fileURLToPath(import.meta.url));
  const root = resolve(here, '..', '..');
  if (!existsSync(join(root, 'pnpm-workspace.yaml'))) throw new Error(`not the repository root: ${root}`);
  const shots = join(here, '__screenshots__');

  const args = ['run', '--rm', '--init', '--ipc=host', '-v', `${root}:/src:ro`];
  const env = variants ? [`VISUAL_VARIANTS=${variants}`] : [];
  if (mode === 'update') {
    mkdirSync(shots, { recursive: true });
    args.push('-v', `${shots}:/out`);
    env.push('OUT_DIR=/out');
  }
  const script = [
    'set -eu',
    'mkdir -p /work',
    'cd /src',
    'tar -cf - --exclude=node_modules --exclude=.git --exclude=.build --exclude=target --exclude=.tools . | tar -xf - -C /work',
    'cd /work',
    `${env.join(' ')} sh spike/visual/in-container.sh ${mode}`.trim(),
  ].join('\n');
  args.push(IMAGE, 'sh', '-c', script);
  console.log(`docker ${args.slice(0, -1).join(' ')} <script>`);
  const r = spawnSync('docker', args, { stdio: 'inherit' });
  return r.status ?? 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main();
