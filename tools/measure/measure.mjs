// Measurement of the A-versus-B decision (ADR-0001, section "Medicao"; rules frozen by the author's receipt).
//
// Compressor: Brotli quality 11 through node:zlib, exactly the call of @size-limit/file 14.3.0 (ADR "Versoes
// fixadas", "Compressor efetivo"). The plan text of Task 8 says `gzipBytes`; the ADR wins, so there is no gzip here.
//
// Bundler: vite 7.3.8 (pinned in the ADR) in library mode, programmatic API, no new dependency. Each run is a
// fresh build into a fresh directory under os.tmpdir(). The entry is the BUILT module a consumer would import
// (the dist/ file of the package exports). Framework runtimes are EXTERNAL (React, React DOM, @angular/*, rxjs,
// tslib: peerDependencies, they do not count); everything else reachable, including lit and the approach-A core,
// is bundled and counts.
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createBrotliCompress, brotliCompressSync, constants } from 'node:zlib';

export { measureAdaptation } from './adaptation.mjs';

/** Framework peers that are never bundled (ADR: "nao entram as peerDependencies de framework"). */
export const DEFAULT_EXTERNAL = [/^react(\/|$)/, /^react-dom(\/|$)/, /^@angular\//, /^rxjs(\/|$)/, /^tslib$/];

/** Brotli q11 size of a buffer, same parameters as @size-limit/file. */
export function brotliSize(buffer) {
  return brotliCompressSync(buffer, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
}

/** Brotli q11 size of a file, streamed exactly as @size-limit/file does. */
function brotliSizeOfFile(path) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const pipe = createReadStream(path).pipe(createBrotliCompress({ params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }));
    pipe.on('error', reject);
    pipe.on('data', (b) => (size += b.length));
    pipe.on('end', () => resolve(size));
  });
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

/**
 * One fresh production build of one entry into a fresh temp directory.
 * @returns {Promise<{bytes: number, compressedBytes: number, output?: string}>}
 */
export async function buildOnce(entryPath, { external = DEFAULT_EXTERNAL, keepOutput = false } = {}) {
  const entry = resolve(entryPath);
  const { build } = await import('vite');
  const out = mkdtempSync(join(tmpdir(), 'badgerds-bundle-'));
  try {
    await build({
      root: dirname(entry),
      configFile: false,
      envFile: false,
      publicDir: false,
      logLevel: 'silent',
      clearScreen: false,
      mode: 'production',
      cacheDir: join(out, '.cache'),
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
    const dist = join(out, 'dist');
    const files = readdirSync(dist).filter((f) => statSync(join(dist, f)).isFile());
    let bytes = 0;
    let compressedBytes = 0;
    let output = '';
    for (const f of files) {
      bytes += statSync(join(dist, f)).size;
      compressedBytes += await brotliSizeOfFile(join(dist, f));
      if (keepOutput) output += readFileSync(join(dist, f), 'utf8');
    }
    return keepOutput ? { bytes, compressedBytes, output } : { bytes, compressedBytes };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

/**
 * Weight of one entry point: N independent builds of the same entry, median of the compressed sizes.
 * @param {string} entry absolute path of the entry module
 * @param {number} runs N (5 in the ADR)
 * @param {{build?: typeof buildOnce, external?: (string | RegExp)[], keepOutput?: boolean}} [options]
 * @returns {Promise<{bytes: number, compressedBytes: number, variation: number, runsBytes: number[], output?: string}>}
 */
export async function measureBundle(entry, runs, options = {}) {
  if (!Number.isInteger(runs) || runs < 1) throw new TypeError(`runs must be a positive integer, got ${runs}`);
  const build = options.build ?? buildOnce;
  const results = [];
  for (let i = 0; i < runs; i++) results.push(await build(entry, options));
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
