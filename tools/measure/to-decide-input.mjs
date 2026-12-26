// Converts a measurement JSON (run-measurements.mjs) plus scenario and manual evidence into the input of
// decide() (tools/measure/decide.mjs).
//
//   node tools/measure/to-decide-input.mjs --measurements m.json [--scenarios s.json] [--manual man.json]
//        [--required-runtimes wkwebview,webkitgtk] [--request-c] [--c-authorized]
//
// scenarios.json: {"A": {"<mode>": {"<scenarioId>": boolean}}, "B": {...}}
// manual.json:    {"A": {"webview2Smoke": boolean, "screenReaderDialog": boolean, "extraRuntimes": {...}}, "B": {...}}
// A missing section becomes {} and counts as failure in decide (ADR: absent result = failure).
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * @param {any} measurements output of run-measurements.mjs
 * @param {{A?: any, B?: any} | undefined} scenarios
 * @param {{A?: any, B?: any} | undefined} manual
 * @param {{requiredRuntimes?: string[], requestC?: boolean, cAuthorized?: boolean}} [options]
 */
export function toDecideInput(measurements, scenarios, manual, options = {}) {
  if (measurements?.official !== true) {
    const why = (measurements?.officialBlockers ?? []).join('; ');
    throw new TypeError(`refusing a measurement that is not official (official: ${measurements?.official})${why ? `: ${why}` : ''}`);
  }
  if (measurements.runs !== 5) throw new TypeError(`refusing a measurement with N = ${measurements.runs}; the ADR value is 5`);
  const approaches = measurements?.approaches;
  if (!approaches?.A || !approaches?.B) throw new TypeError('measurements must contain both approach A and approach B');
  /** @param {'A' | 'B'} key */
  const side = (key) => {
    const evidence = { scenarios: scenarios?.[key] ?? {}, manual: manual?.[key] ?? {} };
    // An unmeasured variant (for instance it failed before producing a bundle) carries no entryPoints: decide
    // accepts that only for an ineligible variant and rejects an eligible one without complete measurements.
    if (!approaches[key].entryPoints) return evidence;
    /** @type {Record<string, {compressedBytes: number[], lines: number, files: number}>} */
    const entryPoints = {};
    for (const [name, ep] of Object.entries(approaches[key].entryPoints)) {
      entryPoints[name] = { compressedBytes: ep.runsBytes, lines: ep.lines, files: ep.files };
    }
    return { ...evidence, entryPoints };
  };
  const input = {
    A: side('A'),
    B: side('B'),
    requiredRuntimes: options.requiredRuntimes ?? [],
    // validity metadata of the measurement, preserved for the record (decide ignores it)
    provenance: {
      official: true,
      sha: measurements.provenance?.sha,
      measuredShas: measurements.measuredShas,
      rulesSha: measurements.rulesSha,
      runs: measurements.runs,
      mode: measurements.mode,
      packageMapSha256: measurements.provenance?.packageMapSha256,
      lockfileSha256: measurements.provenance?.lockfileSha256,
      unmeasured: Object.fromEntries(Object.entries(approaches).filter(([, v]) => v.unmeasured).map(([k, v]) => [k, v.unmeasured])),
    },
  };
  if (options.requestC !== undefined) input.requestC = options.requestC;
  if (options.cAuthorized !== undefined) input.cAuthorized = options.cAuthorized;
  return input;
}

function cli(argv) {
  const args = { requiredRuntimes: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--measurements') args.measurements = argv[++i];
    else if (a === '--scenarios') args.scenarios = argv[++i];
    else if (a === '--manual') args.manual = argv[++i];
    else if (a === '--required-runtimes') args.requiredRuntimes = argv[++i].split(',').filter(Boolean);
    else if (a === '--request-c') args.requestC = true;
    else if (a === '--c-authorized') args.cAuthorized = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  if (!args.measurements) throw new Error('--measurements is required');
  const read = (p) => (p ? JSON.parse(readFileSync(p, 'utf8')) : undefined);
  const input = toDecideInput(read(args.measurements), read(args.scenarios), read(args.manual), args);
  process.stdout.write(`${JSON.stringify(input, null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    cli(process.argv.slice(2));
  } catch (e) {
    process.stderr.write(`${e.message}\n`);
    process.exitCode = 1;
  }
}
