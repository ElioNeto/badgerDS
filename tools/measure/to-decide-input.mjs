// Converts a measurement JSON (run-measurements.mjs) plus scenario and manual evidence into the input of
// decide() (tools/measure/decide.mjs).
//
//   node tools/measure/to-decide-input.mjs --measurements m.json [--scenarios s.json] [--manual man.json]
//        [--required-runtimes wkwebview,webkitgtk] [--request-c] [--c-authorized]
//
// The classification reference is ALWAYS the committed tools/measure/classification.sha256 of the repository this
// converter belongs to (the repository being decided), parsed strictly (classification-reference.mjs). There is no
// path option for official use; `--reference <file>` exists for tests and dry runs only and marks the output
// provenance.official false.
//
// scenarios.json: {"A": {"<mode>": {"<scenarioId>": boolean}}, "B": {...}}
// manual.json:    {"A": {"webview2Smoke": boolean, "screenReaderDialog": boolean, "extraRuntimes": {...}}, "B": {...}}
// A missing section becomes {} and counts as failure in decide (ADR: absent result = failure).
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readCommittedReference, readReferenceFile } from './classification-reference.mjs';

const repoOfConverter = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * @param {any} measurements output of run-measurements.mjs
 * @param {{A?: any, B?: any} | undefined} scenarios
 * @param {{A?: any, B?: any} | undefined} manual
 * @param {{classificationReference: {sha256: string, source: string, official: boolean} | string, requiredRuntimes?: string[], requestC?: boolean, cAuthorized?: boolean}} options
 *   classificationReference: the object of readCommittedReference (official) or readReferenceFile; a bare string
 *   is accepted as a caller-supplied digest and is never official
 */
export function toDecideInput(measurements, scenarios, manual, options = {}) {
  // The classification the adaptation numbers rest on is pinned by a versioned reference supplied as input
  // (tools/measure/classification.sha256, committed with the official JSON at the decision step).
  const given = options.classificationReference;
  const ref = typeof given === 'string' ? { sha256: given, source: 'caller-supplied digest (not official)', official: false } : given;
  const reference = ref?.sha256;
  if (typeof reference !== 'string' || !/^[0-9a-f]{64}$/.test(reference)) {
    throw new TypeError('refusing: a versioned classification reference (64 hex characters) is required');
  }
  const measuredDigest = measurements?.provenance?.classification?.sha256;
  if (typeof measuredDigest !== 'string' || !/^[0-9a-f]{64}$/.test(measuredDigest)) {
    throw new TypeError('refusing: the measurement carries no valid classification sha256');
  }
  if (measuredDigest !== reference) {
    throw new TypeError(`refusing: the classification used (${measuredDigest}) differs from the versioned reference (${reference})`);
  }
  if (measurements?.official !== true) {
    const why = (measurements?.officialBlockers ?? []).join('; ');
    throw new TypeError(`refusing a measurement that is not official (official: ${measurements?.official})${why ? `: ${why}` : ''}`);
  }
  if (measurements.runs !== 5) throw new TypeError(`refusing a measurement with N = ${measurements.runs}; the ADR value is 5`);
  const p = measurements.provenance;
  for (const k of ['A', 'B']) {
    const rf = measurements.rulesFrozen?.[k];
    if (rf?.ancestor !== true || rf?.sectionUnchanged !== true) throw new TypeError(`refusing: the rules gate is not proven for ${k} (rulesFrozen)`);
  }
  if (p?.treeClean !== true) throw new TypeError('refusing: the measured tree was not clean (provenance.treeClean)');
  const declared = p?.declaredEntryPointSets;
  if (!declared?.A || !declared?.B) throw new TypeError('refusing: the declared entry-point sets are absent from the provenance');
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  for (const fw of new Set([...Object.keys(declared.A), ...Object.keys(declared.B)])) {
    if (!same(declared.A[fw], declared.B[fw])) throw new TypeError(`refusing: declared entry-point sets of A and B differ for ${fw}`);
  }
  for (const k of ['A', 'B']) {
    const m = p.entryPointSets?.[k];
    if (m && !same(m, declared[k])) throw new TypeError(`refusing: the measured entry points of ${k} differ from the declared ones`);
  }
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
      // official only when the reference is the committed file of this repository
      official: ref.official === true,
      classificationReference: { sha256: reference, source: ref.source, official: ref.official === true },
      sha: p.sha,
      measuredShas: measurements.measuredShas,
      rulesSha: measurements.rulesSha,
      rulesFrozen: measurements.rulesFrozen,
      treeClean: p.treeClean,
      runs: measurements.runs,
      mode: measurements.mode,
      packageMapSha256: p.packageMapSha256,
      lockfileSha256: p.lockfileSha256,
      declaredEntryPointSets: declared,
      measuredEntryPointSets: p.entryPointSets,
      classification: p.classification,
      artifactHashes: p.artifactHashes,
      tools: measurements.tools,
      environment: measurements.environment,
      bundlingPolicy: measurements.bundlingPolicy,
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
    else if (a === '--reference') args.referenceFile = argv[++i];
    else if (a === '--required-runtimes') args.requiredRuntimes = argv[++i].split(',').filter(Boolean);
    else if (a === '--request-c') args.requestC = true;
    else if (a === '--c-authorized') args.cAuthorized = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  if (!args.measurements) throw new Error('--measurements is required');
  args.classificationReference = args.referenceFile ? readReferenceFile(args.referenceFile) : readCommittedReference(repoOfConverter);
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
