// Builds the four implementation variants (A React, A Angular, B React, B Angular) into static pages
// that the visual suite and the WebView2 smoke both load. Same consumption method as
// spike/consumers/run.mjs: the spike packages are packed into tarballs, a clean consumer is created from
// the (frozen, read-only) consumer template in a temp dir OUTSIDE the workspace, the tarballs are pinned
// by file: path, the closed world and license checks run, and only then the page is built.
//
//   node spike/visual/build-variants.mjs [--variants a-react,a-angular,b-react,b-angular]
//
// Output (git-ignored): spike/visual/.build/dist/<variant>/{index.html,main.js,...}
// Every page exposes window.__badger.mount(options, container), the same hook the consumers use.
// Nothing under spike/a-lit*, spike/b-*, spike/contract or spike/consumers is ever written.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveArtifacts } from '../consumers/artifacts.mjs';
import { diffExternal } from '../consumers/closed-world.mjs';
import { isInside } from '../consumers/contain.mjs';
import { pinInternalTarballs } from '../consumers/install-internal.mjs';
import { checkInstalledLicenses } from '../consumers/license-check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const spikeDir = resolve(here, '..');
const repoRoot = resolve(spikeDir, '..');
export const buildDir = join(here, '.build');
export const distDir = join(buildDir, 'dist');
const tarballsDir = join(buildDir, 'tarballs');

/** variant name -> implementation key and framework of spike/package-map.json */
export const VARIANTS = {
  'a-react': { impl: 'a-lit', framework: 'react' },
  'a-angular': { impl: 'a-lit', framework: 'angular' },
  'b-react': { impl: 'b', framework: 'react' },
  'b-angular': { impl: 'b', framework: 'angular' },
};

const INDEX_HTML = (variant) =>
  [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    `<title>badgerDS spike ${variant}</title>`,
    '<style>html,body{margin:0;padding:0;background:#1f1f1f;color:#ffffff;font-family:sans-serif}</style>',
    '</head>',
    '<body>',
    '<div id="root"></div>',
    '<script type="module" src="./main.js"></script>',
    '<script type="module" src="./fixture.js"></script>',
    '</body>',
    '</html>',
    '',
  ].join('\n');

// Manual use (NVDA pass): index.html?fixture=dialog|form|tooltip mounts that fixture into #root, so a person
// can open the variant by hand. Without the query nothing is mounted (the automated runs mount by themselves).
const FIXTURE_JS = (mode) =>
  [
    "const fixture = new URLSearchParams(location.search).get('fixture');",
    "if (['dialog', 'form', 'tooltip'].includes(fixture ?? '')) {",
    `  window.__badger.mount({ mode: '${mode}', fixture }, document.getElementById('root')).catch((e) => console.error(e));`,
    '}',
    '',
  ].join('\n');

const REACT_ENTRY = [
  "import { mountHarness } from './harness';",
  '(window as unknown as { __badger: unknown }).__badger = { mount: mountHarness };',
  '',
].join('\n');

function reactViteConfig(outDir) {
  return [
    'export default {',
    "  logLevel: 'warn',",
    "  esbuild: { jsx: 'automatic' },",
    '  build: {',
    `    outDir: ${JSON.stringify(outDir)},`,
    '    emptyOutDir: true,',
    '    minify: false,',
    '    sourcemap: false,',
    "    rollupOptions: { input: 'src/entry.tsx', output: { entryFileNames: 'main.js', chunkFileNames: '[name].js', inlineDynamicImports: true } },",
    '  },',
    '};',
    '',
  ].join('\n');
}

function run(label, command, cwd, env = {}) {
  console.log(`\n--- ${label}: ${command}`);
  const r = spawnSync(command, {
    cwd,
    shell: true,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, CI: '1', NG_CLI_ANALYTICS: 'false', ...env },
  });
  const output = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  process.stdout.write(output.endsWith('\n') ? output : `${output}\n`);
  if (r.status !== 0) throw new Error(`${label} failed (status ${r.status})`);
  return output;
}

const SKIP = new Set(['node_modules', 'dist', '.build', '.vitest', 'target', '.git', '.tools', '.turbo', 'frontend', '.results', 'gen', '.angular']);

/**
 * Packs the five spike packages (dependencies first) into a fresh tarball dir FROM A TEMPORARY COPY of the
 * workspace sources, made outside the repository and installed there with the committed lockfile. The
 * packages' prepack scripts (tsc, ng-packagr) therefore write their dist/ into the copy, and the checkout,
 * frozen spike directories included, is only ever read.
 */
function packAll(map) {
  rmSync(tarballsDir, { recursive: true, force: true });
  mkdirSync(tarballsDir, { recursive: true });
  const copy = realpathSync(mkdtempSync(join(tmpdir(), 'badgerds-pack-')));
  if (isInside(repoRoot, copy)) {
    rmSync(copy, { recursive: true, force: true });
    throw new Error('pack copy must be outside the workspace');
  }
  try {
    cpSync(repoRoot, copy, { recursive: true, filter: (src) => !SKIP.has(basename(src)) });
    run('install the copy (frozen)', 'corepack pnpm install --frozen-lockfile --ignore-scripts', copy);
    const order = ['spike-a-lit', 'spike-a-lit-react', 'spike-a-lit-angular', 'spike-b-react', 'spike-b-angular'];
    for (const name of order) {
      run(`pack ${name}`, `npm pack --silent --pack-destination ${JSON.stringify(tarballsDir)}`, join(copy, map.packages[name].workspace));
    }
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

function buildOne(variant, map) {
  const { impl, framework } = VARIANTS[variant];
  const entry = map.implementations[impl][framework];
  const { found, missing } = resolveArtifacts(map, entry, tarballsDir);
  if (missing.length) throw new Error(`missing tarballs: ${missing.join(', ')}`);

  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'badgerds-visual-')));
  if (isInside(repoRoot, tmp)) {
    rmSync(tmp, { recursive: true, force: true });
    throw new Error('temp dir must be outside the workspace');
  }
  const out = join(distDir, variant);
  try {
    console.log(`\n=== ${variant} (${entry}) in ${tmp}`);
    cpSync(join(spikeDir, 'consumers', framework), tmp, { recursive: true });
    mkdirSync(join(tmp, 'contract'), { recursive: true });
    for (const f of ['scenarios.ts', 'browser-host.ts', 'visibility.ts']) cpSync(join(spikeDir, 'contract', f), join(tmp, 'contract', f));
    writeFileSync(join(tmp, 'src', 'impl.ts'), `export * from '${entry}';\n`);

    run('install third-party (frozen)', 'corepack pnpm install --frozen-lockfile --ignore-scripts', tmp);
    const committedLock = readFileSync(join(tmp, 'pnpm-lock.yaml'), 'utf8');
    pinInternalTarballs(tmp, found);
    run('resolve internal tarballs (lockfile only)', 'corepack pnpm install --lockfile-only --no-frozen-lockfile', tmp);
    const drift = diffExternal(committedLock, readFileSync(join(tmp, 'pnpm-lock.yaml'), 'utf8'), { lockDir: tmp, tarballs: found });
    if (drift.added.length || drift.removed.length || drift.unvalidated.length) {
      throw new Error(`closed world violated: ${JSON.stringify(drift)}`);
    }
    console.log('closed world: external packages identical to the committed lockfile');
    run('install internal tarballs (frozen)', 'corepack pnpm install --frozen-lockfile --ignore-scripts', tmp);
    const violations = checkInstalledLicenses(tmp);
    if (violations.length) throw new Error(`license outside allowlist: ${JSON.stringify(violations)}`);
    console.log('licenses: all within the allowlist');

    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    if (framework === 'react') {
      writeFileSync(join(tmp, 'src', 'entry.tsx'), REACT_ENTRY);
      writeFileSync(join(tmp, 'vite.build.config.mjs'), reactViteConfig(out));
      run('build (vite)', 'node node_modules/vite/bin/vite.js build --config vite.build.config.mjs', tmp);
    } else {
      run('build (ng build)', 'node node_modules/@angular/cli/bin/ng.js build', tmp);
      cpSync(join(tmp, 'dist', 'browser'), out, { recursive: true });
    }
    writeFileSync(join(out, 'index.html'), INDEX_HTML(variant));
    writeFileSync(join(out, 'fixture.js'), FIXTURE_JS(framework === 'angular' ? 'angular-reactive' : 'react-uncontrolled'));
    if (!existsSync(join(out, 'main.js'))) throw new Error(`${variant}: no main.js in the output (${readdirSync(out).join(', ')})`);
    console.log(`built ${variant}: ${out}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function main() {
  const argv = process.argv.slice(2);
  const at = argv.indexOf('--variants');
  const wanted = at >= 0 ? argv[at + 1].split(',') : Object.keys(VARIANTS);
  for (const v of wanted) if (!VARIANTS[v]) throw new Error(`unknown variant ${v}`);
  const map = JSON.parse(readFileSync(join(spikeDir, 'package-map.json'), 'utf8'));
  packAll(map);
  for (const v of wanted) buildOne(v, map);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
