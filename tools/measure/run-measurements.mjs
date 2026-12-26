// Measurement runner for the A-versus-B decision (ADR-0001, "Medicao"). Writes JSON (stdout or --out).
//
// OFFICIAL (the only mode whose numbers may feed decide):
//   node tools/measure/run-measurements.mjs --repo <clean git checkout at the SHA> --sha <sha>
//        [--out docs/adr/0001-measurements.json] [--scenarios s.json] [--manual m.json]
//   One internal code path, no injectable hooks. Preflight, before anything is built: the checkout must be
//   clean (git status --porcelain empty) and HEAD must equal the measured SHA; the entry-point sets DECLARED in
//   the package map of that SHA must be equal in A and B per framework; the rules gate checkRulesFrozen(receipt,
//   sha) must pass for A and for B. Then a child process with an ALLOWLISTED environment (NODE_ENV=production,
//   nothing ambient that could alter resolution or the bundler; PATH rebuilt from an allowlist: the running node's
//   directory, the OS system directories and a system-wide git), a FRESH isolated HOME asserted empty before use,
//   and a fresh COREPACK_HOME inside it (the package manager is obtained per the packageManager field, its version
//   asserted, and pnpm must report no user-level configuration). Every path and value reaches a child process as
//   one argv element (no shell). The classification and its reference (tools/measure/classification.sha256, parsed
//   strictly) are git BLOBS of the measured commit when it carries them, else of the harness commit at HEAD.
//   The child writes a clean snapshot of exactly that SHA from raw blobs (no attributes, filters or eol conversion)
//   under os.tmpdir(), runs the frozen install with a per-run empty store and import by copy (no file of
//   node_modules may have more than one link) and the spike builds there, records the hash of every built
//   artifact, resolves every tool by real path inside the snapshot's node_modules, re-verifies the artifact hashes at
//   measurement time, measures with N = 5 and removes the snapshot. A pre-existing dist/ is never read.
// DRY RUN (never feeds decide; output marked official:false):
//   node tools/measure/run-measurements.mjs --dry-run [--repo <checkout>] [--runs n] [--rules-sha <sha>] ...
//   Measures the checkout as it is (build the spikes first: corepack pnpm run typecheck).
//
// A refusal (gate, dirty tree, HEAD different from the SHA, unequal declared sets) prints nothing on stdout and
// writes no --out. `official` is true only when no blocker is present; the converter to decide's input refuses
// anything else. Scenario results and manual evidence are passed through (see to-decide-input.mjs).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { arch, platform, release } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkRulesFrozen } from './check-rules-frozen.mjs';
import { discoverEntryPoints } from './entry-points.mjs';
import { aggregateEntries, bundlingPolicy, measureAdaptation as defaultAdaptation, measureBundle as defaultBundle } from './measure.mjs';
import {
  allowlistedPath,
  assertInside,
  buildPackages,
  ENV_ALLOWLIST,
  createConfigIsolation,
  envIsIsolated,
  envIsSanitized,
  gitBlob,
  installIsolated,
  isolationProblem,
  pathIsAllowlisted,
  preparePackageManager,
  extractSnapshot,
  headOf,
  INSTALL_ARGS,
    isDirty,
  officialEnv,
  recordArtifactHashes,
  removeSnapshot,
  resolveSha,
  unexpectedEnvKeys,
  verifyArtifactHashes,
  verifySnapshot,
} from './snapshot.mjs';
import { createLinkerPlugin, installedVersion, LINKER_CONFIG, loadToolchain, assertConfined, PINS } from './toolchain.mjs';
import { readCommittedReference, REFERENCE_PATH, parseClassificationReference } from './classification-reference.mjs';

/** SHA of the pre-registration commit: the author's receipt. */
export const RULES_SHA = '2070b81d1c59cac63b2628d9678a1f98ab06f082';
/** N of the ADR ("Medicao"): the only value an official run accepts. */
export const OFFICIAL_RUNS = 5;
const here = dirname(fileURLToPath(import.meta.url));
const defaultRepo = resolve(here, '..', '..');
const FRAMEWORKS = ['react', 'angular'];
const APPROACHES = /** @type {const} */ ({ A: 'a-lit', B: 'b' });

/**
 * The official flag: true only when no blocker is present.
 * @param {{mode: string, runs: number, injected: boolean, gatePassed: boolean, snapshotBound: boolean, receiptIsFixed: boolean,
 *   setsEqual: boolean, anyMeasured: boolean, toolchainVerified: boolean, linkerEqual: boolean, envSanitized: boolean}} f
 * @returns {string[]} blockers (empty = official)
 */
export function officialBlockers(f) {
  const b = [];
  if (f.mode !== 'official') b.push('dry run: the checkout was measured as it is, not a clean snapshot of the measured SHA');
  if (f.runs !== OFFICIAL_RUNS) b.push(`N is ${f.runs}, the ADR value is ${OFFICIAL_RUNS}`);
  if (f.injected) b.push('measurers were injected (not the pinned toolchain)');
  if (!f.gatePassed) b.push('rules gate did not pass');
  if (!f.snapshotBound) b.push('build and sources were not established as bound to a clean snapshot of the measured SHA');
  if (!f.receiptIsFixed) b.push(`rules SHA is not the author's receipt ${RULES_SHA}`);
  if (!f.setsEqual) b.push('entry-point sets of A and B differ for some framework');
  if (!f.anyMeasured) b.push('no variant was measured');
  if (!f.toolchainVerified) b.push('toolchain versions were not verified against the ADR pins');
  if (!f.linkerEqual) b.push('A and B Angular entries did not go through the same linker version');
  if (!f.envSanitized) b.push('the environment was not the sanitized allowlist');
  return b;
}

/** Entry-point keys declared by the package map, per approach and framework: "<framework>:<exports key>". */
export function declaredEntrySets(packageMap) {
  const out = { A: {}, B: {} };
  for (const [key, impl] of Object.entries(APPROACHES)) {
    for (const fw of FRAMEWORKS) {
      const pkg = packageMap.implementations?.[impl]?.[fw];
      const exp = packageMap.packages?.[pkg]?.exports;
      if (!exp) throw new Error(`the package map declares no package for ${impl}/${fw}`);
      out[key][fw] = Object.keys(exp).map((k) => `${fw}:${k}`).sort();
    }
  }
  return out;
}

export const declaredSetsEqual = (d) => FRAMEWORKS.every((f) => JSON.stringify(d.A[f]) === JSON.stringify(d.B[f]));

/** A refusal with its exit code (1 = rules or declared-set refusal, 2 = usage or environment error). */
export class Refusal extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

function gitShow(repo, rev, path) {
  const r = spawnSync('git', ['show', `${rev}:${path}`], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Refusal(`${path} does not exist in ${rev}`, 2);
  return r.stdout;
}

/**
 * Everything that can be refused before anything is built, in this order: dirty tree, HEAD different from the
 * measured SHA, unequal DECLARED entry-point sets (read from the package map of the SHA), the rules gate.
 * @param {{repo: string, sha: string, receipt: string}} o
 */
export function officialPreflight({ repo, sha: rev, receipt }) {
  const sha = resolveSha(repo, rev);
  if (isDirty(repo)) throw new Refusal(`refusing: ${repo} has uncommitted changes (git status --porcelain is not empty); measure a clean checkout`, 1);
  const head = headOf(repo);
  if (head !== sha) throw new Refusal(`refusing: HEAD is ${head}, not the measured SHA ${sha}; check out the measured SHA`, 1);
  const mapText = gitShow(repo, sha, 'spike/package-map.json');
  const packageMap = JSON.parse(mapText);
  const declaredSets = declaredEntrySets(packageMap);
  if (!declaredSetsEqual(declaredSets)) {
    throw new Refusal(`refusing: the entry-point sets declared by the package map of ${sha} differ between A and B: ${JSON.stringify(declaredSets)}`, 1);
  }
  const rulesFrozen = {};
  for (const key of ['A', 'B']) {
    const r = checkRulesFrozen(receipt, sha, { cwd: repo });
    rulesFrozen[key] = r;
    if (!r.ancestor || !r.sectionUnchanged) {
      throw new Refusal(
        `refusing to emit numbers for ${key} (${sha}): rules SHA ${receipt} not frozen: ancestor: ${r.ancestor}, sectionUnchanged: ${r.sectionUnchanged}`,
        1,
      );
    }
  }
  return { sha, rulesFrozen, declaredSets, packageMap, mapSha256: createHash('sha256').update(mapText).digest('hex') };
}

function parseArgs(argv) {
  const args = { repo: defaultRepo, repoGiven: false, rulesSha: RULES_SHA, rulesShaGiven: false, runs: OFFICIAL_RUNS, dryRun: false, child: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '--out') args.out = resolve(next());
    else if (a === '--runs') args.runs = Number(next());
    else if (a === '--scenarios') args.scenarios = resolve(next());
    else if (a === '--manual') args.manual = resolve(next());
    else if (a === '--repo') ((args.repo = resolve(next())), (args.repoGiven = true));
    else if (a === '--sha') args.sha = next();
    else if (a === '--rules-sha') ((args.rulesSha = next()), (args.rulesShaGiven = true));
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--official-child') args.child = true;
    else if (a === '--package-map') throw new Error('--package-map is not accepted: the package map always comes from the measured tree');
    else throw new Error(`unknown argument: ${a}`);
  }
  if (!Number.isInteger(args.runs) || args.runs < 1) throw new Error('--runs must be a positive integer');
  if (args.dryRun && args.child) throw new Error('--official-child cannot be combined with --dry-run');
  if (!args.dryRun) {
    if (!args.sha) throw new Error('official mode needs --sha <commit> (or pass --dry-run)');
    if (!args.repoGiven) throw new Error('official mode needs --repo <git checkout> (or pass --dry-run)');
    if (args.runs !== OFFICIAL_RUNS) throw new Error(`official mode uses N = ${OFFICIAL_RUNS} (the ADR value); --runs is only for --dry-run`);
    if (args.rulesShaGiven && args.rulesSha !== RULES_SHA) throw new Error('official mode verifies the fixed receipt; --rules-sha is only for --dry-run');
  }
  return args;
}

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

const CLASSIFICATION_PATH = 'tools/measure/adaptation-classification.json';

/**
 * Classification of source files without an entry point, and the versioned reference that pins it.
 * OFFICIAL: both come from git BLOBS, never from a file on disk: from the measured commit when it carries
 * tools/measure/adaptation-classification.json (then it must carry tools/measure/classification.sha256 too),
 * otherwise from the commit at HEAD of the harness repository. A classification or reference present in the
 * snapshot but absent from the measured commit (for instance written by a build step) is refused, and so is an
 * absent, malformed or mismatching reference.
 * DRY RUN: read from the working tree of `root`; a reference problem is recorded, not refused.
 * @param {string} root
 * @param {{official: boolean, repo?: string, sha?: string}} o
 */
export function loadClassification(root, { official, repo, sha } = { official: false }) {
  if (official) {
    try {
      return classificationFromBlobs(root, repo, sha);
    } catch (e) {
      throw new Refusal(e.message, 2);
    }
  }
  const inTree = join(root, ...CLASSIFICATION_PATH.split('/'));
  const fromTree = existsSync(inTree);
  const file = fromTree ? inTree : join(here, 'adaptation-classification.json');
  if (!existsSync(file)) throw new Error('adaptation-classification.json is absent');
  const bytes = readFileSync(file); // ONE read: the digest is of the very bytes that are parsed
  const digest = createHash('sha256').update(bytes).digest('hex');
  let ref;
  try {
    if (fromTree) {
      const refFile = join(root, ...REFERENCE_PATH.split('/'));
      if (!existsSync(refFile)) throw new Error(`the measured tree carries the classification but not ${REFERENCE_PATH}`);
      ref = { sha256: parseClassificationReference(readFileSync(refFile, 'utf8')), source: `${REFERENCE_PATH} of the working tree (dry run)`, official: false };
    } else ref = readCommittedReference(defaultRepo);
    if (ref.sha256 !== digest) throw new Error(`the classification used (${digest}) differs from the versioned reference (${ref.sha256})`);
  } catch (e) {
    ref = { error: e.message };
  }
  return { data: JSON.parse(bytes.toString('utf8')), source: fromTree ? 'measured-tree' : 'harness', sha256: digest, reference: ref };
}

function classificationFromBlobs(root, repo, sha) {
  if (!repo || !sha) throw new Error('refusing: the official classification needs the measured repository and SHA');
  const inCommit = gitBlob(repo, sha, CLASSIFICATION_PATH);
  const refInCommit = gitBlob(repo, sha, REFERENCE_PATH);
  let bytes;
  let refText;
  let source;
  if (inCommit) {
    if (!refInCommit) throw new Error(`refusing: the measured commit carries the classification but not ${REFERENCE_PATH}`);
    bytes = inCommit;
    refText = refInCommit;
    source = `measured commit ${sha}`;
  } else {
    if (refInCommit) throw new Error(`refusing: the measured commit carries ${REFERENCE_PATH} but not the classification`);
    for (const p of [CLASSIFICATION_PATH, REFERENCE_PATH]) {
      if (existsSync(join(root, ...p.split('/')))) throw new Error(`refusing: ${p} is present in the snapshot but not in the measured commit ${sha}`);
    }
    const harnessHead = resolveSha(defaultRepo, 'HEAD');
    bytes = gitBlob(defaultRepo, harnessHead, CLASSIFICATION_PATH);
    refText = gitBlob(defaultRepo, harnessHead, REFERENCE_PATH);
    if (!bytes || !refText) throw new Error(`refusing: the harness commit ${harnessHead} does not carry ${CLASSIFICATION_PATH} and ${REFERENCE_PATH}`);
    source = `harness commit ${harnessHead}`;
  }
  const digest = createHash('sha256').update(bytes).digest('hex');
  const reference = parseClassificationReference(refText.toString('utf8'));
  if (reference !== digest) throw new Error(`refusing: the committed classification (${digest}) differs from the committed reference (${reference}) in the ${source}`);
  return {
    data: JSON.parse(bytes.toString('utf8')),
    source: inCommit ? 'measured-commit' : 'harness-commit',
    sha256: digest,
    reference: { sha256: reference, source: `committed ${REFERENCE_PATH} blob of the ${source}`, official: true },
  };
}

/**
 * Measures both approaches in `root`. Shared by the dry run and the official child.
 * @returns {Promise<{approaches: Record<string, any>, linkers: Record<string, any>}>}
 */
async function collect(c) {
  const { root, packageMap, runs, measureBundle, measureAdaptation, toolchain, typescript, classification, buildFailures, confine, verify } = c;
  const allDirs = Object.fromEntries(Object.entries(packageMap.packages).map(([n, p]) => [n, join(root, p.workspace)]));
  const linkers = {};
  const approaches = {};
  for (const [key, impl] of Object.entries(APPROACHES)) {
    const entryPoints = {};
    const packages = {};
    const packageInfo = {};
    let unmeasured = null;
    for (const framework of FRAMEWORKS) {
      const pkgName = packageMap.implementations[impl][framework];
      packages[framework] = pkgName;
      if (unmeasured) continue;
      const dir = allDirs[pkgName];
      const eps = discoverEntryPoints(packageMap, pkgName, root);
      if (buildFailures[key]) {
        unmeasured = `build failed: ${buildFailures[key].split('\n')[0]}`;
        continue;
      }
      const missing = eps.find((ep) => !existsSync(ep.file));
      if (missing) {
        unmeasured = `built entry not found: ${missing.importTarget} of ${pkgName}`;
        continue;
      }
      const workspaceDirs = {};
      for (const [dep, v] of Object.entries(packageMap.packages[pkgName].dependencies ?? {})) {
        if (v === 'workspace' && allDirs[dep]) workspaceDirs[dep] = allDirs[dep];
      }
      const peerDirs = Object.entries(allDirs).filter(([n]) => n !== pkgName).map(([, d]) => d);
      // One pass per package: per-entry numbers come from adapt.entries; tooling and gaps are package-level.
      const adapt = measureAdaptation(dir, {
        exports: packageMap.packages[pkgName].exports,
        workspaceDirs,
        peerDirs,
        classification: classification.data[pkgName] ?? {},
        typescript,
      });
      packageInfo[framework] = {
        package: pkgName,
        sharedTooling: adapt.sharedTooling,
        classified: adapt.classified,
        unassigned: adapt.unassigned,
        identicalInGraph: adapt.identicalInGraph,
        outside: adapt.outside,
      };
      if (framework === 'angular' && toolchain) linkers[key] = await createLinkerPlugin(dir, confine);
      for (const ep of eps) {
        assertInside(root, ep.file);
        verify?.();
        const link = framework === 'angular';
        const bundle = await measureBundle(ep.file, runs, { toolchain, link, linkerContext: dir, confine });
        const own = adapt.entries[ep.key];
        entryPoints[`${framework}:${ep.key}`] = {
          framework,
          package: pkgName,
          entry: ep.key,
          linked: link,
          bytes: bundle.bytes,
          compressedBytes: bundle.compressedBytes,
          runsBytes: bundle.runsBytes,
          variation: bundle.variation,
          lines: own.lines,
          files: own.files,
          sourceFiles: own.sourceFiles,
          sharedCore: own.sharedCore,
        };
      }
    }
    approaches[key] = unmeasured
      ? { packages, unmeasured, entryPointSet: null }
      : { packages, packageInfo, entryPoints, aggregate: aggregateEntries(Object.values(entryPoints)) };
  }
  return { approaches, linkers };
}

function measuredSets(approaches) {
  const setsOf = (key) => {
    const eps = approaches[key].entryPoints;
    if (!eps) return null;
    return Object.fromEntries(FRAMEWORKS.map((f) => [f, Object.keys(eps).filter((k) => k.startsWith(`${f}:`)).sort()]));
  };
  return { A: setsOf('A'), B: setsOf('B') };
}

/** Assembles the output; `facts` feed officialBlockers. */
function buildResult({ mode, args, rulesSha, sha, rulesFrozen, root, mapFile, declaredSets, collected, toolchain, typescript, classification, facts, extra }) {
  const { approaches, linkers } = collected;
  const sets = measuredSets(approaches);
  const measuredEqual = !sets.A || !sets.B || FRAMEWORKS.every((f) => JSON.stringify(sets.A[f]) === JSON.stringify(sets.B[f]));
  const declaredMatch = [sets.A && 'A', sets.B && 'B'].filter(Boolean).every((k) => FRAMEWORKS.every((f) => JSON.stringify(sets[k][f]) === JSON.stringify(declaredSets[k][f])));
  const linkerVersions = Object.fromEntries(Object.entries(linkers).map(([k, l]) => [k, `${l.version}+babel ${l.babelVersion}`]));
  const blockers = officialBlockers({
    mode,
    runs: args.runs,
    gatePassed: true,
    receiptIsFixed: rulesSha === RULES_SHA,
    setsEqual: declaredSetsEqual(declaredSets) && measuredEqual && declaredMatch,
    anyMeasured: Boolean(sets.A || sets.B),
    toolchainVerified: Boolean(toolchain) && !facts.injected,
    linkerEqual: new Set(Object.values(linkerVersions)).size <= 1,
    ...facts,
  });
  const linkerPaths = Object.values(linkers)[0]?.paths ?? {};
  return {
    schema: 3,
    official: blockers.length === 0,
    officialBlockers: blockers,
    mode,
    note: 'Raw measurement. Scenario results and manual evidence are passed through, not produced here.',
    rulesSha,
    measuredShas: { A: sha, B: sha },
    rulesFrozen,
    provenance: {
      sha,
      snapshot:
        mode === 'official'
          ? 'raw git blobs of the measured SHA (cat-file, neutral git config: no attributes, filters, eol conversion or hooks) written into a new directory under os.tmpdir(), removed after the run; frozen install and spike builds ran there'
          : 'working tree of --repo as it is (dry run); builds are whatever is in dist/',
      treeClean: facts.treeClean,
      packageMapSha256: sha256(mapFile),
      lockfileSha256: existsSync(join(root, 'pnpm-lock.yaml')) ? sha256(join(root, 'pnpm-lock.yaml')) : null,
      installCommand: mode === 'official' ? `corepack ${INSTALL_ARGS.join(' ')}` : null,
      runs: args.runs,
      declaredEntryPointSets: declaredSets,
      entryPointSets: sets,
      classification: { source: classification.source, sha256: classification.sha256, reference: classification.reference },
      ...(extra.artifactHashes ? { artifactHashes: extra.artifactHashes } : {}),
    },
    runs: args.runs,
    date: new Date().toISOString(),
    environment: {
      os: `${platform()} ${release()}`,
      arch: arch(),
      node: process.versions.node,
      sanitizedEnvKeys: mode === 'official' ? Object.keys(process.env).sort() : null,
      envAllowlist: [...ENV_ALLOWLIST],
      nodeEnv: process.env.NODE_ENV ?? null,
      // kinds of isolation, never paths
      isolation:
        mode === 'official'
          ? {
              userConfig:
                'HOME, USERPROFILE, APPDATA, LOCALAPPDATA and XDG_* point at one directory created fresh with a random name under os.tmpdir() and asserted empty (only the npm config files and COREPACK_HOME created with it) before anything ran',
              npmConfigFiles: 'NPM_CONFIG_USERCONFIG and NPM_CONFIG_GLOBALCONFIG are the two empty files created in that directory (asserted)',
              corepackHome: 'fresh empty directory inside the isolated HOME (asserted empty before use); the package manager is obtained per the packageManager field',
              path: allowlistedPath().map((e) => e.kind),
              processes: 'every child process gets its paths and values as argv elements (no shell)',
              store: extra.prepared?.store ?? null,
              installMs: extra.prepared?.installMs ?? null,
              nodeModulesLinks: extra.prepared?.links ?? null,
              installFlags: INSTALL_ARGS.slice(1),
              packageManager: extra.prepared?.packageManager ?? null,
              pnpmConfig: extra.prepared?.pnpmConfig ?? null,
            }
          : null,
    },
    tools: {
      pins: PINS,
      installed: toolchain ? toolchain.versions : null,
      realPaths: toolchain && mode === 'official' ? { ...toolchain.paths, ...linkerPaths } : null,
      typescript: typescript ? installedVersion('typescript', root) : null,
      lit: toolchain ? installedVersion('lit', root) : null,
      react: toolchain ? installedVersion('react', root) : null,
      angularCore: toolchain ? installedVersion('@angular/core', root) : null,
      angularLinker: { config: LINKER_CONFIG, versions: linkerVersions },
      compressor: 'brotli quality 11 via node:zlib, measured by size-limit with @size-limit/file at the pins',
    },
    bundlingPolicy: bundlingPolicy(),
    approaches,
    ...(extra.scenarios === undefined ? {} : { scenarios: extra.scenarios }),
    ...(extra.manual === undefined ? {} : { manual: extra.manual }),
  };
}

function emit(result, args, io) {
  const text = `${JSON.stringify(result, null, 2)}\n`;
  if (args.out) {
    mkdirSync(dirname(args.out), { recursive: true });
    writeFileSync(args.out, text);
  } else {
    io.stdout(text);
  }
}

const readJsonOpt = (p) => (p ? JSON.parse(readFileSync(p, 'utf8')) : undefined);

/**
 * @param {string[]} argv
 * @param {{stdout: (s: string) => void, stderr: (s: string) => void}} io
 * @param {{measureBundle?: typeof defaultBundle, measureAdaptation?: typeof defaultAdaptation, rulesSha?: string}} [deps]
 *   test seams, honored ONLY with --dry-run (any of them in official mode is refused); they force official:false
 * @returns {Promise<number>} exit code
 */
export async function runMeasurements(argv, io, deps = {}) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    io.stderr(`${e.message}\n`);
    return 2;
  }
  try {
    if (args.dryRun) return await runDry(args, io, deps);
    if (Object.keys(deps).length > 0) throw new Refusal(`refusing: injected hooks (${Object.keys(deps).join(', ')}) are not accepted in official mode`, 2);
    return args.child ? await runOfficialChild(args, io) : runOfficialParent(args, io);
  } catch (e) {
    io.stderr(`${e.message}\n`);
    return e instanceof Refusal ? e.code : 2;
  }
}

/**
 * Parent of the official path: preflight, then the same script as a child with the allowlisted environment
 * (PATH rebuilt from the allowlist) and a fresh isolated user-level configuration. Every path and value goes to the
 * child as one argv element (no shell). Exported for tests only (`seams.receipt`); the CLI and runMeasurements
 * never pass seams.
 * @param {any} args
 * @param {{stdout: Function, stderr: Function}} io
 * @param {{receipt?: string}} [seams]
 */
export function runOfficialParent(args, io, seams = {}) {
  const pre = officialPreflight({ repo: args.repo, sha: args.sha, receipt: seams.receipt ?? RULES_SHA });
  const isolation = createConfigIsolation();
  try {
    const childArgs = ['--official-child', '--repo', args.repo, '--sha', pre.sha];
    for (const [flag, v] of [['--out', args.out], ['--scenarios', args.scenarios], ['--manual', args.manual]]) if (v) childArgs.push(flag, v);
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...childArgs], {
      env: officialEnv(process.env, isolation),
      encoding: 'utf8',
      shell: false,
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (r.error) throw new Refusal(`could not start the official measurement: ${r.error.message}`, 2);
    if (r.stderr) io.stderr(r.stderr);
    if (r.stdout) io.stdout(r.stdout);
    return r.status ?? 2;
  } finally {
    removeSnapshot(isolation.dir);
  }
}

/**
 * The official child: its environment must be the sanitized allowlist, its PATH the allowlisted one and its
 * user-level configuration the FRESH isolated one (checked before anything runs); then the measurement core.
 */
async function runOfficialChild(args, io) {
  if (!envIsSanitized(process.env)) {
    throw new Refusal(`refusing: the environment is not the sanitized allowlist with NODE_ENV=production (unexpected: ${unexpectedEnvKeys(process.env).join(', ') || 'none'})`, 2);
  }
  if (!pathIsAllowlisted(process.env)) throw new Refusal('refusing: PATH is not the allowlisted one (node directory, OS system directories, system git)', 2);
  const problem = isolationProblem(process.env, { fresh: true });
  if (problem) throw new Refusal(`refusing: user-level configuration is not isolated: ${problem}`, 2);
  return officialChildCore(args, io);
}

/** Default implementations of the official core; the effective ones are compared with these by identity. */
export const CORE_DEFAULTS = Object.freeze({
  receipt: RULES_SHA,
  install: (root) => ({ ...preparePackageManager(root), ...installIsolated(root) }),
  build: (root, names) => ({ A: buildPackages(root, names.A), B: buildPackages(root, names.B) }),
  afterBuild: () => {},
  toolchain: async (root) => {
    const requireRoot = createRequire(join(root, 'package.json'));
    return {
      toolchain: await loadToolchain(root, { confine: root }),
      typescript: requireRoot(assertConfined(root, requireRoot.resolve('typescript'), 'typescript')),
    };
  },
  measureBundle: defaultBundle,
  measureAdaptation: defaultAdaptation,
});

/**
 * The implementations the core will use, resolved ONCE through ordinary property access (so inherited,
 * non-enumerable and getter-provided values count exactly as the core would see them), and whether any of them
 * differs from the default by identity. Computed before any of them runs.
 * @param {any} seams
 */
export function resolveCoreImplementations(seams) {
  const impl = {};
  const replaced = [];
  for (const [name, fallback] of Object.entries(CORE_DEFAULTS)) {
    const given = seams == null ? undefined : seams[name];
    impl[name] = given ?? fallback;
    if (impl[name] !== fallback) replaced.push(name);
  }
  return { impl: Object.freeze(impl), injected: replaced.length > 0, replaced };
}

/** Facts of the child core that feed officialBlockers. */
export function childFacts(resolved, env) {
  return {
    injected: resolved.injected,
    snapshotBound: true,
    envSanitized: envIsSanitized(env) && envIsIsolated(env) && pathIsAllowlisted(env),
    treeClean: true,
  };
}

/**
 * The official measurement itself: ONE code path for the real child. Exported so tests can drive it past the
 * install and build steps; the real child passes no seam. The implementations are resolved first
 * (resolveCoreImplementations); any one that is not the default marks the run injected, so official is false.
 * @param {any} args
 * @param {{stdout: Function, stderr: Function}} io
 * @param {any} [seams] receipt, install, build, afterBuild, toolchain, measureBundle, measureAdaptation
 */
export async function officialChildCore(args, io, seams = {}) {
  const resolved = resolveCoreImplementations(seams);
  const { impl } = resolved;
  const receipt = impl.receipt;
  const pre = officialPreflight({ repo: args.repo, sha: args.sha, receipt });
  let root = null;
  try {
    root = extractSnapshot(args.repo, pre.sha);
    verifySnapshot(root, pre.sha);
    const mapFile = join(root, 'spike', 'package-map.json');
    if (sha256(mapFile) !== pre.mapSha256) throw new Error('the snapshot package map differs from the one read at the measured SHA');
    const packageMap = JSON.parse(readFileSync(mapFile, 'utf8'));
    const namesOf = (implName) => {
      const names = new Set(Object.values(packageMap.implementations[implName]));
      for (const n of [...names]) for (const [dep, v] of Object.entries(packageMap.packages[n].dependencies ?? {})) if (v === 'workspace') names.add(dep);
      return [...names];
    };
    const prepared = impl.install(root) ?? {};
    const names = { A: namesOf(APPROACHES.A), B: namesOf(APPROACHES.B) };
    const buildFailures = impl.build(root, names);
    const pkgDirs = Object.values(packageMap.packages).map((p) => join(root, p.workspace));
    const artifactHashes = recordArtifactHashes(root, pkgDirs);
    const verify = () => verifyArtifactHashes(root, pkgDirs, artifactHashes);
    impl.afterBuild(root);
    verify(); // before anything is measured, and again before every entry and at the end
    const { toolchain, typescript } = await impl.toolchain(root);
    // from git blobs of the measured commit (or of the harness commit), never from files in the snapshot
    const classification = loadClassification(root, { official: true, repo: args.repo, sha: pre.sha });
    const collected = await collect({
      root,
      packageMap,
      runs: OFFICIAL_RUNS,
      measureBundle: impl.measureBundle,
      measureAdaptation: impl.measureAdaptation,
      toolchain,
      typescript,
      classification,
      buildFailures,
      confine: root,
      verify,
    });
    verify();
    const result = buildResult({
      mode: 'official',
      args: { ...args, runs: OFFICIAL_RUNS },
      rulesSha: receipt,
      sha: pre.sha,
      rulesFrozen: pre.rulesFrozen,
      root,
      mapFile,
      declaredSets: pre.declaredSets,
      collected,
      toolchain,
      typescript,
      classification,
      // snapshotBound is a fact of this path: marker verified, map hash equal, artifact hashes recorded and re-verified
      facts: childFacts(resolved, process.env),
      extra: { artifactHashes, prepared, scenarios: readJsonOpt(args.scenarios), manual: readJsonOpt(args.manual) },
    });
    emit(result, args, io);
    return result.official ? 0 : 1;
  } finally {
    if (root) {
      try {
        removeSnapshot(root);
      } catch (e) {
        io.stderr(`could not remove the snapshot: ${e.message}\n`);
      }
    }
  }
}

async function runDry(args, io, deps) {
  const measureBundle = deps.measureBundle ?? defaultBundle;
  const measureAdaptation = deps.measureAdaptation ?? defaultAdaptation;
  const injected = Boolean(deps.measureBundle || deps.measureAdaptation);
  const rulesSha = deps.rulesSha ?? args.rulesSha;
  const repo = args.repo;
  const sha = resolveSha(repo, args.sha ?? 'HEAD');
  const rulesFrozen = {};
  for (const key of ['A', 'B']) {
    const r = checkRulesFrozen(rulesSha, sha, { cwd: repo });
    rulesFrozen[key] = r;
    if (!r.ancestor || !r.sectionUnchanged) {
      throw new Refusal(`refusing to emit numbers for ${key} (${sha}): rules SHA ${rulesSha} not frozen: ancestor: ${r.ancestor}, sectionUnchanged: ${r.sectionUnchanged}`, 1);
    }
  }
  const mapFile = join(repo, 'spike', 'package-map.json');
  if (!existsSync(mapFile)) throw new Error(`the measured tree has no spike/package-map.json (${sha})`);
  const packageMap = JSON.parse(readFileSync(mapFile, 'utf8'));
  const declaredSets = declaredEntrySets(packageMap);
  const toolchain = injected ? undefined : await loadToolchain(repo);
  const typescript = injected ? undefined : createRequire(join(repo, 'package.json'))('typescript');
  const classification = loadClassification(repo, { official: false });
  const collected = await collect({
    root: repo,
    packageMap,
    runs: args.runs,
    measureBundle,
    measureAdaptation,
    toolchain,
    typescript,
    classification,
    buildFailures: { A: null, B: null },
    confine: undefined,
    verify: null,
  });
  const result = buildResult({
    mode: 'dry-run',
    args,
    rulesSha,
    sha,
    rulesFrozen,
    root: repo,
    mapFile,
    declaredSets,
    collected,
    toolchain,
    typescript,
    classification,
    facts: { injected, snapshotBound: false, envSanitized: false, treeClean: !isDirty(repo) },
    extra: { scenarios: readJsonOpt(args.scenarios), manual: readJsonOpt(args.manual) },
  });
  emit(result, args, io);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runMeasurements(process.argv.slice(2), {
    stdout: (s) => process.stdout.write(s),
    stderr: (s) => process.stderr.write(s),
  });
}
