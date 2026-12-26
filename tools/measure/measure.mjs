// Measurement of the A-versus-B decision (ADR-0001, section "Medicao"; rules frozen by the author's receipt).
//
// Meter: size-limit 14.3.0 with @size-limit/file 14.3.0 (ADR "Versoes fixadas"), called programmatically on EVERY
// emitted artifact (subdirectories included); the plugin measures Brotli quality 11 through node:zlib. Each size
// is cross-checked against an own node:zlib Brotli q11 call. The plan text of Task 8 says `gzipBytes`; the ADR
// wins, so there is no gzip here.
//
// Bundler: vite 7.3.8 (pinned in the ADR) in library mode, programmatic API, no new dependency. Each run is a
// fresh build into a fresh directory under os.tmpdir(). The entry is the BUILT module a consumer would import
// (the dist/ file of the package exports). Framework runtimes are EXTERNAL (React, React DOM, @angular/*, rxjs,
// tslib: peerDependencies, they do not count); everything else reachable, including lit and the approach-A core,
// is bundled and counts. Angular entries go through the Angular linker first (see toolchain.mjs), A and B alike.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';
import { createLinkerPlugin, loadToolchain } from './toolchain.mjs';

export { measureAdaptation } from './adaptation.mjs';

/** Framework peers that are never bundled (ADR: "nao entram as peerDependencies de framework"). */
export const DEFAULT_EXTERNAL = [/^react(\/|$)/, /^react-dom(\/|$)/, /^@angular\//, /^rxjs(\/|$)/, /^tslib$/];

/** Own Brotli q11 size of a buffer: the cross-check of the pinned meter. */
export function brotliSize(buffer) {
  return brotliCompressSync(buffer, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
}

function median(values) {
  const s = [...values].sort((x, y) => x - y);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Median (the entry point's weight) and variation = (max - min) / median (dimensionless) of the N runs.
 * @param {number[]} values
 */
export function summarizeRuns(values) {
  if (!Array.isArray(values) || values.length === 0) throw new TypeError('no runs to summarize');
  const m = median(values);
  return { median: m, variation: (Math.max(...values) - Math.min(...values)) / m };
}

/** Every file under dir, subdirectories included. */
export function listFiles(dir) {
  const out = [];
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, d.name);
    if (d.isDirectory()) out.push(...listFiles(abs));
    else if (d.isFile()) out.push(abs);
  }
  return out.sort();
}

let defaultToolchain;
/** Toolchain of the harness's own checkout (fixtures, dry runs); official runs pass the snapshot's. */
function ownToolchain() {
  defaultToolchain ??= loadToolchain(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'));
  return defaultToolchain;
}

/** Effective bundling policy, recorded in the output metadata (identical for A and B). */
export function bundlingPolicy() {
  return {
    bundler: 'vite library mode (programmatic build), one fresh build and output directory per run',
    format: 'es',
    minify: 'esbuild (in es library mode vite keeps whitespace and pure annotations)',
    target: 'es2022',
    external: DEFAULT_EXTERNAL.map(String),
    bundled:
      'everything else reachable from the entry: third-party dependencies (lit), the approach-A core, sibling entry points of the same package',
    nodeEnv: 'production, forced during every build whatever the ambient NODE_ENV is',
    treeShaking: 'rollup default; the whole public API of the entry is retained (library entry), no consumer-side pruning',
    angularLinker: 'applied to Angular entries of A and of B alike, before bundling (see tools.angularLinker)',
    meter:
      'size-limit with @size-limit/file at the ADR pins, called on every emitted artifact (subdirectories included); cross-checked against node:zlib Brotli quality 11',
  };
}

/**
 * One fresh production build of one entry into a fresh temp directory, measured with the pinned size-limit.
 * @param {string} entryPath
 * @param {{external?: (string | RegExp)[], keepOutput?: boolean, toolchain?: any, linker?: {plugin: any}}} [options]
 * @returns {Promise<{bytes: number, compressedBytes: number, artifacts: number, output?: string}>}
 */
export async function buildOnce(entryPath, { external = DEFAULT_EXTERNAL, keepOutput = false, toolchain, linker } = {}) {
  const entry = resolve(entryPath);
  const tc = toolchain ?? (await ownToolchain());
  const out = mkdtempSync(join(tmpdir(), 'badgerds-bundle-'));
  // The condition set vite resolves with (lit's development builds, for one) follows NODE_ENV, which an ambient
  // variable could change for the same SHA: production is forced for the duration of the build.
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    await tc.vite.build({
      root: dirname(entry),
      configFile: false,
      envFile: false,
      publicDir: false,
      logLevel: 'silent',
      clearScreen: false,
      mode: 'production',
      cacheDir: join(out, '.cache'),
      plugins: linker ? [linker.plugin] : [],
      build: {
        lib: { entry, formats: ['es'], fileName: () => 'bundle.js' },
        outDir: join(out, 'dist'),
        emptyOutDir: true,
        minify: 'esbuild',
        target: 'es2022',
        sourcemap: false,
        reportCompressedSize: false,
        copyPublicDir: false,
        rollupOptions: { external },
      },
    });
    const artifacts = listFiles(join(out, 'dist'));
    if (artifacts.length === 0) throw new Error('the build emitted no artifacts');
    let bytes = 0;
    let compressedBytes = 0;
    let output = '';
    for (const f of artifacts) {
      const buf = readFileSync(f);
      const [{ size }] = await tc.sizeLimit([tc.filePlugin], [f]);
      const own = brotliSize(buf);
      if (size !== own) throw new Error(`compressor cross-check failed: size-limit ${size} vs node:zlib ${own}`);
      bytes += buf.length;
      compressedBytes += size;
      if (keepOutput) output += buf.toString('utf8');
    }
    return keepOutput
      ? { bytes, compressedBytes, artifacts: artifacts.length, output }
      : { bytes, compressedBytes, artifacts: artifacts.length };
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    rmSync(out, { recursive: true, force: true });
  }
}

/**
 * Weight of one entry point: N independent builds of the same entry, median of the compressed sizes.
 * `link: true` applies the Angular linker (resolved from `linkerContext`, a package directory) before bundling.
 * @param {string} entry absolute path of the entry module
 * @param {number} runs N (5 in the ADR)
 * @param {{build?: typeof buildOnce, external?: (string | RegExp)[], keepOutput?: boolean, toolchain?: any, link?: boolean, linkerContext?: string, confine?: string}} [options]
 * @returns {Promise<{bytes: number, compressedBytes: number, variation: number, runsBytes: number[], output?: string}>}
 */
export async function measureBundle(entry, runs, options = {}) {
  if (!Number.isInteger(runs) || runs < 1) throw new TypeError(`runs must be a positive integer, got ${runs}`);
  const build = options.build ?? buildOnce;
  let linker;
  if (options.link) {
    if (!options.linkerContext) throw new TypeError('link requires linkerContext (an Angular package directory)');
    linker = await createLinkerPlugin(options.linkerContext, options.confine);
  }
  const results = [];
  for (let i = 0; i < runs; i++) results.push(await build(entry, { ...options, linker }));
  const runsBytes = results.map((r) => r.compressedBytes);
  const { median: weight, variation } = summarizeRuns(runsBytes);
  const rawMedian = median(results.map((r) => r.bytes));
  const last = results[results.length - 1];
  return { bytes: rawMedian, compressedBytes: weight, variation, runsBytes, ...(last.output === undefined ? {} : { output: last.output }) };
}

/**
 * ADR aggregation for one approach: weight = SUM of the medians of ALL entry points, variation = MAX of the
 * per-entry variations, lines and files = sum per entry point.
 * @param {{compressedBytes: number, variation: number, lines: number, files: number}[]} entries
 */
export function aggregateEntries(entries) {
  return {
    weight: entries.reduce((n, e) => n + e.compressedBytes, 0),
    variation: entries.reduce((m, e) => Math.max(m, e.variation), 0),
    lines: entries.reduce((n, e) => n + e.lines, 0),
    files: entries.reduce((n, e) => n + e.files, 0),
  };
}
