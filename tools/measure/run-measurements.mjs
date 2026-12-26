// Measurement runner for the A-versus-B decision (ADR-0001, "Medicao"). Writes JSON (stdout or --out).
//
// OFFICIAL (the only mode whose numbers may feed decide):
//   node tools/measure/run-measurements.mjs --repo <git checkout> --sha <sha> [--out docs/adr/0001-measurements.json]
//        [--scenarios s.json] [--manual m.json]
//   A clean snapshot of EXACTLY <sha> is written to a temp directory under os.tmpdir(), the frozen install and
//   the spike builds run there, everything is measured there (package map, sources, lockfile, builds, toolchain),
//   and the directory is removed. A pre-existing dist/ is never read. N is the ADR value (5) and cannot change.
// DRY RUN (never feeds decide; output marked official:false):
//   node tools/measure/run-measurements.mjs --dry-run [--repo <checkout>] [--runs n] [--rules-sha <sha>] ...
//   Measures the checkout as it is (build the spikes first: corepack pnpm run typecheck).
//
// The gate runs FIRST: checkRulesFrozen(receipt, sha) for A and for B; ancestor or sectionUnchanged false
// refuses (exit 1, nothing on stdout, no --out). Entry points come from the package map of the measured tree:
// entry key = "<framework>:<exports key>". Scenario results and the WebView2 smoke are not produced here;
// --scenarios and --manual are passed through (see to-decide-input.mjs). `official` is true only when every
// blocker is absent; the converter to decide's input refuses anything else.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { arch, platform, release } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkRulesFrozen } from './check-rules-frozen.mjs';
import { discoverEntryPoints } from './entry-points.mjs';
import { aggregateEntries, bundlingPolicy, measureAdaptation as defaultAdaptation, measureBundle as defaultBundle } from './measure.mjs';
import { assertInside, buildPackages, extractSnapshot, installSnapshot, INSTALL_ARGS, isDirty, removeSnapshot, resolveSha, verifySnapshot } from './snapshot.mjs';
import { createLinkerPlugin, installedVersion, LINKER_CONFIG, loadToolchain, PINS } from './toolchain.mjs';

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
 *   setsEqual: boolean, anyMeasured: boolean, toolchainVerified: boolean, linkerEqual: boolean}} f
 * @returns {string[]} blockers (empty = official)
 */
export function officialBlockers(f) {
  const b = [];
  if (f.mode !== 'official') b.push('dry run: the checkout was measured as it is, not a clean snapshot of the measured SHA');
  if (f.runs !== OFFICIAL_RUNS) b.push(`N is ${f.runs}, the ADR value is ${OFFICIAL_RUNS}`);
  if (f.injected) b.push('measurers were injected (not the pinned toolchain)');
  if (!f.gatePassed) b.push('rules gate did not pass');
  if (!f.snapshotBound) b.push('build and sources are not bound to a clean snapshot of the measured SHA');
  if (!f.receiptIsFixed) b.push(`rules SHA is not the author's receipt ${RULES_SHA}`);
  if (!f.setsEqual) b.push('entry-point sets of A and B differ for some framework');
  if (!f.anyMeasured) b.push('no variant was measured');
  if (!f.toolchainVerified) b.push('toolchain versions were not verified against the ADR pins');
  if (!f.linkerEqual) b.push('A and B Angular entries did not go through the same linker version');
  return b;
}

function parseArgs(argv) {
  const args = { repo: defaultRepo, repoGiven: false, rulesSha: RULES_SHA, rulesShaGiven: false, runs: OFFICIAL_RUNS, runsGiven: false, dryRun: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '--out') args.out = next();
    else if (a === '--runs') ((args.runs = Number(next())), (args.runsGiven = true));
    else if (a === '--scenarios') args.scenarios = next();
    else if (a === '--manual') args.manual = next();
    else if (a === '--repo') ((args.repo = resolve(next())), (args.repoGiven = true));
    else if (a === '--sha') args.sha = next();
    else if (a === '--rules-sha') ((args.rulesSha = next()), (args.rulesShaGiven = true));
    else if (a === '--dry-run') args.dryRun = true;
    else if (a === '--package-map') throw new Error('--package-map is not accepted: the package map always comes from the measured tree');
    else throw new Error(`unknown argument: ${a}`);
  }
  if (!Number.isInteger(args.runs) || args.runs < 1) throw new Error('--runs must be a positive integer');
  if (!args.dryRun) {
    if (!args.sha) throw new Error('official mode needs --sha <commit> (or pass --dry-run)');
    if (!args.repoGiven) throw new Error('official mode needs --repo <git checkout> (or pass --dry-run)');
    if (args.runs !== OFFICIAL_RUNS) throw new Error(`official mode uses N = ${OFFICIAL_RUNS} (the ADR value); --runs is only for --dry-run`);
    if (args.rulesShaGiven && args.rulesSha !== RULES_SHA) throw new Error('official mode verifies the fixed receipt; --rules-sha is only for --dry-run');
  }
  return args;
}

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

function loadClassification() {
  const file = join(here, 'adaptation-classification.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
}

/**
 * @param {string[]} argv
 * @param {{stdout: (s: string) => void, stderr: (s: string) => void}} io
 * @param {{measureBundle?: typeof defaultBundle, measureAdaptation?: typeof defaultAdaptation, prepareSnapshot?: Function,
 *   rulesSha?: string}} [deps] test seams; any injected measurer makes the run non-official
 * @returns {Promise<number>} exit code
 */
export async function runMeasurements(argv, io, deps = {}) {
  const injected = Boolean(deps.measureBundle || deps.measureAdaptation);
  const measureBundle = deps.measureBundle ?? defaultBundle;
  const measureAdaptation = deps.measureAdaptation ?? defaultAdaptation;
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    io.stderr(`${e.message}\n`);
    return 2;
  }
  const mode = args.dryRun ? 'dry-run' : 'official';
  const rulesSha = deps.rulesSha ?? args.rulesSha;
  let snapshotDir = null;
  try {
    const repo = args.repo;
    const sha = resolveSha(repo, args.sha ?? 'HEAD');

    // Gate first: nothing is built, measured or printed unless the rules are frozen for EVERY measured SHA.
    const measuredShas = { A: sha, B: sha };
    const rulesFrozen = {};
    for (const key of Object.keys(measuredShas)) {
      const r = checkRulesFrozen(rulesSha, measuredShas[key], { cwd: repo });
      rulesFrozen[key] = r;
      if (!r.ancestor || !r.sectionUnchanged) {
        io.stderr(
          `refusing to emit numbers for ${key} (${measuredShas[key]}): rules SHA ${rulesSha} not frozen: ` +
            `ancestor: ${r.ancestor}, sectionUnchanged: ${r.sectionUnchanged}\n`,
        );
        return 1;
      }
    }

    const dirty = mode === 'dry-run' ? isDirty(repo) : false;
    let root = repo;
    /** @type {Record<string, string | null>} build failure per approach (official mode) */
    let buildFailures = { A: null, B: null };
    if (mode === 'official') {
      snapshotDir = await (deps.prepareSnapshot ?? defaultPrepare)(repo, sha);
      root = snapshotDir.root ?? snapshotDir;
      buildFailures = snapshotDir.buildFailures ?? buildFailures;
      verifySnapshot(root, sha);
    }

    const mapFile = join(root, 'spike', 'package-map.json');
    if (!existsSync(mapFile)) throw new Error(`the measured tree has no spike/package-map.json (${sha})`);
    const packageMap = JSON.parse(readFileSync(mapFile, 'utf8'));
    const readJson = (p) => (p ? JSON.parse(readFileSync(p, 'utf8')) : undefined);
    const scenarios = readJson(args.scenarios);
    const manual = readJson(args.manual);
    const classification = loadClassification();

    const toolchain = injected ? undefined : await loadToolchain(root);
    const typescript = injected ? undefined : createRequire(join(root, 'package.json'))('typescript');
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
        const missing = injected ? undefined : eps.find((ep) => !existsSync(ep.file));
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
          classification: classification[pkgName] ?? {},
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
        if (framework === 'angular' && !injected) linkers[key] = await createLinkerPlugin(dir);
        for (const ep of eps) {
          assertInside(root, ep.file);
          const link = framework === 'angular';
          const bundle = await measureBundle(ep.file, args.runs, { toolchain, link, linkerContext: dir });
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

    const setsOf = (key) => {
      const eps = approaches[key].entryPoints;
      if (!eps) return null;
      return Object.fromEntries(FRAMEWORKS.map((f) => [f, Object.keys(eps).filter((k) => k.startsWith(`${f}:`)).sort()]));
    };
    const sets = { A: setsOf('A'), B: setsOf('B') };
    const setsEqual = !sets.A || !sets.B || FRAMEWORKS.every((f) => JSON.stringify(sets.A[f]) === JSON.stringify(sets.B[f]));
    const linkerVersions = Object.fromEntries(Object.entries(linkers).map(([k, l]) => [k, `${l.version}+babel ${l.babelVersion}`]));
    const linkerEqual = new Set(Object.values(linkerVersions)).size <= 1;
    const blockers = officialBlockers({
      mode,
      runs: args.runs,
      injected,
      gatePassed: true,
      snapshotBound: mode === 'official',
      receiptIsFixed: rulesSha === RULES_SHA,
      setsEqual,
      anyMeasured: Boolean(sets.A || sets.B),
      toolchainVerified: !injected && Boolean(toolchain),
      linkerEqual,
    });

    const result = {
      schema: 2,
      official: blockers.length === 0,
      officialBlockers: blockers,
      mode,
      note: 'Raw measurement. Scenario results and manual evidence are passed through, not produced here.',
      rulesSha,
      measuredShas,
      rulesFrozen,
      provenance: {
        sha,
        snapshot:
          mode === 'official'
            ? 'git checkout-index of the measured SHA into a new directory under os.tmpdir(), removed after the run; frozen install and spike builds ran there'
            : 'working tree of --repo as it is (dry run); builds are whatever is in dist/',
        treeClean: mode === 'official' ? true : !dirty,
        packageMapSha256: sha256(mapFile),
        lockfileSha256: existsSync(join(root, 'pnpm-lock.yaml')) ? sha256(join(root, 'pnpm-lock.yaml')) : null,
        installCommand: mode === 'official' ? `corepack ${INSTALL_ARGS.join(' ')}` : null,
        runs: args.runs,
        entryPointSets: sets,
      },
      runs: args.runs,
      date: new Date().toISOString(),
      environment: { os: `${platform()} ${release()}`, arch: arch(), node: process.versions.node },
      tools: {
        pins: PINS,
        installed: injected ? null : toolchain.versions,
        typescript: injected ? null : installedVersion('typescript', root),
        lit: injected ? null : installedVersion('lit', root),
        react: injected ? null : installedVersion('react', root),
        angularCore: injected ? null : installedVersion('@angular/core', root),
        angularLinker: { config: LINKER_CONFIG, versions: linkerVersions },
        compressor: 'brotli quality 11 via node:zlib, measured by size-limit with @size-limit/file at the pins',
      },
      bundlingPolicy: bundlingPolicy(),
      approaches,
      ...(scenarios === undefined ? {} : { scenarios }),
      ...(manual === undefined ? {} : { manual }),
    };
    const text = `${JSON.stringify(result, null, 2)}\n`;
    if (args.out) {
      mkdirSync(dirname(resolve(args.out)), { recursive: true });
      writeFileSync(resolve(args.out), text);
    } else {
      io.stdout(text);
    }
    return mode === 'official' && !result.official ? 1 : 0;
  } catch (e) {
    io.stderr(`${e.message}\n`);
    return 2;
  } finally {
    if (snapshotDir) {
      try {
        removeSnapshot(snapshotDir.root ?? snapshotDir);
      } catch (e) {
        io.stderr(`could not remove the snapshot: ${e.message}\n`);
      }
    }
  }
}

/** Default official preparation: snapshot of the SHA, frozen install, builds per approach. */
async function defaultPrepare(repo, sha) {
  const dir = extractSnapshot(repo, sha);
  try {
    const map = JSON.parse(readFileSync(join(dir, 'spike', 'package-map.json'), 'utf8'));
    const namesOf = (impl) => {
      const names = new Set(Object.values(map.implementations[impl]));
      for (const n of [...names]) {
        for (const [dep, v] of Object.entries(map.packages[n].dependencies ?? {})) if (v === 'workspace') names.add(dep);
      }
      return [...names];
    };
    installSnapshot(dir);
    const buildFailures = {
      A: buildPackages(dir, namesOf(APPROACHES.A)),
      B: buildPackages(dir, namesOf(APPROACHES.B)),
    };
    return { root: dir, buildFailures };
  } catch (e) {
    removeSnapshot(dir);
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runMeasurements(process.argv.slice(2), {
    stdout: (s) => process.stdout.write(s),
    stderr: (s) => process.stderr.write(s),
  });
}
