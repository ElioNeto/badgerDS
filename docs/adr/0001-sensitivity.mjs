// Supplementary sensitivity of ADR-0001 ("Decisão"): bundle weight with shared chunks emitted once per package.
// NOT part of the pre-registered rule; it reuses the harness functions without changing them.
//
//   node docs/adr/0001-sensitivity.mjs <harness-repo> <clean-clone-at-the-measured-sha> [--full]
//
// <harness-repo> supplies tools/measure; <clean-clone> is an installed checkout at the measured SHA whose spike
// packages were built (corepack pnpm --filter <spike packages> run build). Without --full prints only the
// measured part (fields A and B). With --full prints the complete content of docs/adr/0001-sensitivity.json
// (schema, kind, measuredSha, method, harness, A, B, summary), with two-space indentation and a final newline, so
// that the committed file can be regenerated and compared with cmp.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';

const full = process.argv.includes('--full');
const [harness, root] = process.argv.slice(2).filter((a) => a !== '--full');
if (!harness || !root) throw new Error('usage: node docs/adr/0001-sensitivity.mjs <harness-repo> <clean-clone>');
const load = (f) => import(pathToFileURL(join(harness, 'tools/measure', f)).href);
const toolchain = await load('toolchain.mjs');
const entryPoints = await load('entry-points.mjs');
const measure = await load('measure.mjs');
const map = JSON.parse(readFileSync(join(root, 'spike/package-map.json'), 'utf8'));
const tc = await toolchain.loadToolchain(root);
const brotli = (b) => brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length;
const result = {};
for (const [key, impl] of Object.entries({ A: 'a-lit', B: 'b' })) {
  result[key] = { perFramework: {}, total: 0, totalRaw: 0, files: 0 };
  for (const fw of ['react', 'angular']) {
    const pkg = map.implementations[impl][fw];
    const dir = join(root, map.packages[pkg].workspace);
    const eps = entryPoints.discoverEntryPoints(map, pkg, root);
    const entry = Object.fromEntries(eps.map((e) => [e.key === '.' ? 'index' : e.key.slice(2), e.file]));
    const linker = fw === 'angular' ? await toolchain.createLinkerPlugin(dir) : undefined;
    const out = mkdtempSync(join(tmpdir(), 'badgerds-sens-'));
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await tc.vite.build({
        root: dir, configFile: false, envFile: false, publicDir: false, logLevel: 'silent', clearScreen: false, mode: 'production',
        cacheDir: join(out, '.cache'), plugins: linker ? [linker.plugin] : [],
        build: {
          lib: { entry, formats: ['es'], fileName: (_format, name) => `${name}.js` },
          outDir: join(out, 'dist'), emptyOutDir: true, minify: 'esbuild', target: 'es2022', sourcemap: false,
          reportCompressedSize: false, copyPublicDir: false, rollupOptions: { external: measure.DEFAULT_EXTERNAL },
        },
      });
      const dist = join(out, 'dist');
      let total = 0;
      let raw = 0;
      const list = [];
      for (const f of measure.listFiles(dist)) {
        const buf = readFileSync(f);
        const [{ size }] = await tc.sizeLimit([tc.filePlugin], [f]);
        if (size !== brotli(buf)) throw new Error('compressor cross-check failed');
        total += size;
        raw += buf.length;
        list.push([f.slice(dist.length + 1).replaceAll(sep, '/'), size]);
      }
      result[key].perFramework[fw] = { package: pkg, entries: Object.keys(entry), files: list, compressedBytes: total };
      result[key].total += total;
      result[key].totalRaw += raw;
      result[key].files += list.length;
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
      rmSync(out, { recursive: true, force: true });
    }
  }
}
if (!full) console.log(JSON.stringify(result, null, 1));
else {
  const git = spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
  if (git.status !== 0) throw new Error('could not read the SHA of the clean clone');
  const doc = {
    schema: 1,
    kind: 'supplementary calculation, NOT part of the pre-registered rule and NOT a decide() output',
    measuredSha: git.stdout.trim(),
    method:
      'one multi-entry vite library build per package (the four entry points of the package map together, shared chunks emitted once), same external list, target, minify, Angular linker and Brotli q11 meter as the official measurement; weight = sum of the unique emitted files; N = 1, so this calculation does not measure variation (the zero variation used in the comparison is borrowed from the official measurement, where all 5 runs of every entry point were identical)',
    harness: 'tools/measure at the repository commit that holds this file, toolchain from the clean clone at the measured SHA',
    ...result,
    summary: { A: result.A.total, B: result.B.total, excessOfAOverB: Number(((result.A.total - result.B.total) / result.B.total).toFixed(4)) },
  };
  process.stdout.write(`${JSON.stringify(doc, null, 2)}\n`);
}
