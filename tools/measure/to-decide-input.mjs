// Converts a measurement JSON (run-measurements.mjs) plus scenario and manual evidence into the input of
// decide() (tools/measure/decide.mjs).
//
//   node tools/measure/to-decide-input.mjs --measurements m.json [--scenarios s.json] [--manual man.json]
//        [--required-runtimes wkwebview,webkitgtk] [--request-c] [--c-authorized]
//
// The classification reference is ALWAYS resolved internally: the git blob of tools/measure/classification.sha256
// at HEAD of the repository this converter belongs to (the repository being decided), parsed strictly
// (classification-reference.mjs). `--reference <file>` exists for tests and dry runs only: it must equal the
// committed blob and it marks the output provenance.official false.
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
 * @param {{classificationReference?: unknown, requiredRuntimes?: string[], requestC?: boolean, cAuthorized?: boolean}} options
 *   classificationReference (tests and dry runs only): a digest string or an object with `sha256`; it must equal
 *   the committed reference and it makes the output provenance.official false. Any `official` flag it carries is
 *   ignored.
 */
export function toDecideInput(measurements, scenarios, manual, options = {}) {
  // The official reference is resolved HERE, from the git blob of tools/measure/classification.sha256 at the
  // commit of the repository being decided; nothing the caller passes can make the output official.
  const committed = readCommittedReference(repoOfConverter);
  const presented = options.classificationReference;
  let official = true;
  if (presented !== undefined) {
    official = false;
    const digest = typeof presented === 'string' ? presented : presented?.sha256;
    if (typeof digest !== 'string' || !/^[0-9a-f]{64}$/.test(digest)) {
      throw new TypeError('refusing: a presented classification reference must be 64 lowercase hex characters');
    }
    if (digest !== committed.sha256) {
      throw new TypeError(`refusing: the presented classification reference (${digest}) differs from the committed reference (${committed.sha256})`);
    }
  }
  const reference = committed.sha256;
  const ref = { sha256: reference, source: official ? committed.source : `${committed.source}; a reference was presented by the caller (tests or dry run; not official)`, official };
  const measuredDigest = measurements?.provenance?.classification?.sha256;
  if (typeof measuredDigest !== 'string' || !/^[0-9a-f]{64}$/.test(measuredDigest)) {
    throw new TypeError('refusing: the measurement carries no valid classification sha256');
  }
  if (measuredDigest !== reference) {
    throw new TypeError(`refusing: the classification used (${measuredDigest}) differs from the committed reference (${reference})`);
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
      official,
      classificationReference: ref,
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
  // --reference: parsed strictly, must equal the committed blob, and makes the output not official
  if (args.referenceFile) args.classificationReference = readReferenceFile(args.referenceFile);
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
