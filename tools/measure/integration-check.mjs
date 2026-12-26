// Slow end-to-end check of the OFFICIAL path (not part of `vitest run`): clean snapshot of a SHA in os.tmpdir(),
// frozen install, builds, linker, pinned size-limit, N = 5, rules gate. Takes minutes.
//
//   node tools/measure/integration-check.mjs [--repo <git checkout>] [--sha <commit>]
//
// Defaults: this checkout and its HEAD (HEAD must descend from the rules receipt). Exit 0 only if the run is
// official and the numbers are consistent; prints the summary line.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMeasurements } from './run-measurements.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const opt = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
const repo = resolve(opt('--repo', resolve(here, '..', '..')));
const sha = opt('--sha', 'HEAD');
const dir = mkdtempSync(join(tmpdir(), 'badgerds-integration-'));
const out = join(dir, 'measurements.json');
let code = 1;
try {
  const started = Date.now();
  code = await runMeasurements(['--repo', repo, '--sha', sha, '--out', out], {
    stdout: (s) => process.stdout.write(s),
    stderr: (s) => process.stderr.write(s),
  });
  if (code !== 0) throw new Error(`runner exited with ${code}`);
  const r = JSON.parse(readFileSync(out, 'utf8'));
  if (r.official !== true) throw new Error(`not official: ${r.officialBlockers.join('; ')}`);
  if (r.runs !== 5) throw new Error('N is not 5');
  for (const k of ['A', 'B']) {
    const a = r.approaches[k];
    if (!a.entryPoints || a.aggregate.weight <= 0) throw new Error(`variant ${k} was not measured`);
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`official=true sha=${r.provenance.sha} A=${JSON.stringify(r.approaches.A.aggregate)} B=${JSON.stringify(r.approaches.B.aggregate)} seconds=${seconds}`);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
