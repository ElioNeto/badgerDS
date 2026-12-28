// Produces (update) or checks (verify) the Linux visual baseline of a package inside the pinned Playwright
// image, the same flow as the F0 spike: any host, Windows included, is delegated to the image, so the
// baseline is always generated and compared in the environment that made it.
//
//   node packages/contract/visual/run.mjs update [packages/<name>]   rewrites <package>/visual/__screenshots__/
//   node packages/contract/visual/run.mjs verify [packages/<name>]   compares against the committed baseline
//
// The package defaults to packages/contract; a component package (packages/react, packages/angular) has its own
// visual/vitest.config.ts and is built in the image before its snapshots run.
//
// The repository is mounted read-only at /src and copied to /work without node_modules, .git or build
// output; only update mounts a writable directory (the screenshots) at /out.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Playwright 1.66.1 (noble) by digest; the same image as the `visual` job in .github/workflows/ci.yml.
export const IMAGE = 'mcr.microsoft.com/playwright@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199';
const NODE_VERSION = '24.18.1';
const NODE_SHA256 = '9f5eb6ac21845a66c493c91a253b1da32fd684e89e9b7202d4936982336be4ca';

/** The script that runs inside the image, from /work (the copy of the repository), for one package directory. */
export function containerScript(mode, pkg = 'packages/contract') {
  if (!/^packages\/[a-z][a-z0-9-]*$/.test(pkg)) throw new Error(`not a package directory: ${pkg}`);
  const archive = `node-v${NODE_VERSION}-linux-x64.tar.gz`;
  return [
    'set -eu',
    `dl="$(mktemp -d)"`,
    `curl -fsSL -o "$dl/${archive}" "https://nodejs.org/dist/v${NODE_VERSION}/${archive}"`,
    `echo "${NODE_SHA256}  $dl/${archive}" | sha256sum -c -`,
    'mkdir -p /opt/node',
    `tar -xzf "$dl/${archive}" -C /opt/node --strip-components=1`,
    'export PATH="/opt/node/bin:$PATH" COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CI=1',
    'corepack enable',
    'corepack pnpm install --frozen-lockfile --ignore-scripts',
    'corepack pnpm --filter @teamcode/badgerds-tokens run build',
    `corepack pnpm --dir ${pkg} run --if-present build`,
    `node node_modules/vitest/vitest.mjs run --config ${pkg}/visual/vitest.config.ts${mode === 'update' ? ' --update' : ''}`,
    mode === 'update' ? `rm -rf /out/* && cp -R ${pkg}/visual/__screenshots__/. /out/` : 'true',
  ].join('\n');
}

function main() {
  const mode = process.argv[2];
  if (mode !== 'update' && mode !== 'verify') {
    console.error('usage: node packages/contract/visual/run.mjs update|verify [packages/<name>]');
    return 2;
  }
  const pkg = process.argv[3] ?? 'packages/contract';
  const here = dirname(fileURLToPath(import.meta.url));
  const root = resolve(here, '..', '..', '..');
  if (!existsSync(join(root, 'pnpm-workspace.yaml'))) throw new Error(`not the repository root: ${root}`);
  if (!existsSync(join(root, pkg, 'visual', 'vitest.config.ts'))) throw new Error(`no visual config: ${pkg}/visual/vitest.config.ts`);
  const shots = join(root, pkg, 'visual', '__screenshots__');
  const args = ['run', '--rm', '--init', '--ipc=host', '-v', `${root}:/src:ro`];
  if (mode === 'update') {
    mkdirSync(shots, { recursive: true });
    args.push('-v', `${shots}:/out`);
  }
  const script = [
    'set -eu',
    'mkdir -p /work',
    'cd /src',
    'tar -cf - --exclude=node_modules --exclude=.git --exclude=.build --exclude=target --exclude=.tools --exclude=dist . | tar -xf - -C /work',
    'cd /work',
    containerScript(mode, pkg),
  ].join('\n');
  args.push(IMAGE, 'sh', '-c', script);
  return spawnSync('docker', args, { stdio: 'inherit' }).status ?? 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exitCode = main();
