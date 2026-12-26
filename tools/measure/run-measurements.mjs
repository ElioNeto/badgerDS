// Measurement runner for the A-versus-B decision (ADR-0001, "Medicao"). Writes JSON (stdout or --out).
//
//   node tools/measure/run-measurements.mjs [--out docs/adr/0001-measurements.json] [--runs 5]
//        [--scenarios s.json] [--manual m.json] [--repo <checkout>] [--rules-sha <sha>] [--allow-dirty]
//
// Build the spike packages first (corepack pnpm run typecheck builds all five): the measured entry is the
// built dist/ module a consumer imports. Entry points come from spike/package-map.json exports, per
// approach (A, B) and framework (react, angular); entry key = "<framework>:<exports key>".
// The run REFUSES to emit numbers (exit 1, nothing on stdout or in --out) when checkRulesFrozen reports
// ancestor false or sectionUnchanged false for any measured SHA (one SHA per approach build).
// Scenario results and the WebView2 smoke are not produced here; --scenarios and --manual are passed through
// (see to-decide-input.mjs for the file shapes).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { arch, platform, release } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkRulesFrozen } from './check-rules-frozen.mjs';
import { discoverEntryPoints } from './entry-points.mjs';
import { aggregateEntries, measureAdaptation as defaultAdaptation, measureBundle as defaultBundle } from './measure.mjs';

/** SHA of the pre-registration commit: the author's receipt. */
export const RULES_SHA = '2070b81d1c59cac63b2628d9678a1f98ab06f082';
export const DEFAULT_RUNS = 5;
const here = dirname(fileURLToPath(import.meta.url));
const defaultRepo = resolve(here, '..', '..');
const FRAMEWORKS = ['react', 'angular'];
const APPROACHES = /** @type {const} */ ({ A: 'a-lit', B: 'b' });

function parseArgs(argv) {
  const args = { repo: defaultRepo, rulesSha: RULES_SHA, runs: DEFAULT_RUNS, allowDirty: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '--out') args.out = next();
    else if (a === '--runs') args.runs = Number(next());
    else if (a === '--scenarios') args.scenarios = next();
    else if (a === '--manual') args.manual = next();
    else if (a === '--repo') args.repo = resolve(next());
    else if (a === '--rules-sha') args.rulesSha = next();
    else if (a === '--measured-sha') args.measuredSha = next();
    else if (a === '--package-map') args.packageMap = resolve(next());
    else if (a === '--allow-dirty') args.allowDirty = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  if (!Number.isInteger(args.runs) || args.runs < 1) throw new Error('--runs must be a positive integer');
  return args;
}

function git(repo, gitArgs) {
  const r = spawnSync('git', gitArgs, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  if (r.error || r.status !== 0) throw new Error(`git ${gitArgs.join(' ')} failed: ${r.error?.message ?? r.stderr.trim()}`);
  return r.stdout.trim();
}

function versionOf(name, from) {
  try {
    return JSON.parse(readFileSync(join(from, 'node_modules', name, 'package.json'), 'utf8')).version;
  } catch {
    return null;
  }
}

function toolVersions(repo) {
  const own = createRequire(import.meta.url);
  let vite = null;
  try {
    vite = own('vite/package.json').version;
  } catch {
    // vite resolved only for bundling; its absence fails there with a clear error
  }
  return {
    vite,
    sizeLimit: versionOf('size-limit', repo),
    sizeLimitFile: versionOf('@size-limit/file', repo),
    typescript: versionOf('typescript', repo),
    lit: versionOf('lit', repo),
    react: versionOf('react', repo),
    angularCore: versionOf('@angular/core', repo),
    ngPackagr: versionOf('ng-packagr', join(repo, 'spike', 'b-angular')),
    compressor: 'brotli quality 11 via node:zlib (the call of @size-limit/file 14.3.0; the ADR rule, not gzip)',
    bundler: 'vite library mode, es, minify esbuild, target es2022; framework peers external',
  };
}

/**
 * @param {string[]} argv
 * @param {{stdout: (s: string) => void, stderr: (s: string) => void}} io
 * @param {{measureBundle?: typeof defaultBundle, measureAdaptation?: typeof defaultAdaptation}} [deps]
 * @returns {Promise<number>} exit code
 */
export async function runMeasurements(argv, io, deps = {}) {
  const measureBundle = deps.measureBundle ?? defaultBundle;
  const measureAdaptation = deps.measureAdaptation ?? defaultAdaptation;
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    io.stderr(`${e.message}\n`);
    return 2;
  }
  try {
    const repo = args.repo;
    const packageMap = JSON.parse(readFileSync(args.packageMap ?? join(repo, 'spike', 'package-map.json'), 'utf8'));
    const head = git(repo, ['rev-parse', args.measuredSha ?? 'HEAD']);
    const dirty = git(repo, ['status', '--porcelain', '--', 'spike', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'package.json']) !== '';
    if (dirty && !args.allowDirty) {
      io.stderr('refusing to measure: the working tree differs from the measured SHA (spike, lockfile or package.json); commit or pass --allow-dirty for a dry run\n');
      return 1;
    }

    // Gate first: nothing is measured, and nothing is printed, unless the rules are frozen for EVERY measured SHA.
    const measuredShas = { A: head, B: head };
    const rulesFrozen = {};
    for (const key of Object.keys(measuredShas)) {
      const r = checkRulesFrozen(args.rulesSha, measuredShas[key], { cwd: repo });
      rulesFrozen[key] = r;
      if (!r.ancestor || !r.sectionUnchanged) {
        io.stderr(
          `refusing to emit numbers for ${key} (${measuredShas[key]}): rules SHA ${args.rulesSha} not frozen: ` +
            `ancestor: ${r.ancestor}, sectionUnchanged: ${r.sectionUnchanged}\n`,
        );
        return 1;
      }
    }

    const readJson = (p) => (p ? JSON.parse(readFileSync(p, 'utf8')) : undefined);
    const scenarios = readJson(args.scenarios);
    const manual = readJson(args.manual);

    const allDirs = Object.fromEntries(Object.entries(packageMap.packages).map(([n, p]) => [n, join(repo, p.workspace)]));
    const approaches = {};
    for (const [key, impl] of Object.entries(APPROACHES)) {
      const entryPoints = {};
      const packages = {};
      const packageInfo = {};
      for (const framework of FRAMEWORKS) {
        const pkgName = packageMap.implementations[impl][framework];
        packages[framework] = pkgName;
        const dir = allDirs[pkgName];
        const workspaceDirs = {};
        for (const [dep, v] of Object.entries(packageMap.packages[pkgName].dependencies ?? {})) {
          if (v === 'workspace' && allDirs[dep]) workspaceDirs[dep] = allDirs[dep];
        }
        const peerDirs = Object.entries(allDirs).filter(([n]) => n !== pkgName).map(([, d]) => d);
        // One pass per package: per-entry numbers come from adapt.entries, tooling and gaps are package-level.
        const adapt = measureAdaptation(dir, { exports: packageMap.packages[pkgName].exports, workspaceDirs, peerDirs });
        packageInfo[framework] = {
          package: pkgName,
          sharedTooling: adapt.sharedTooling,
          unassigned: adapt.unassigned,
          identicalInGraph: adapt.identicalInGraph,
          outside: adapt.outside,
        };
        for (const ep of discoverEntryPoints(packageMap, pkgName, repo)) {
          if (!deps.measureBundle && !existsSync(ep.file)) {
            throw new Error(`built entry not found: ${ep.file} (build ${pkgName} first)`);
          }
          const bundle = await measureBundle(ep.file, args.runs);
          const own = adapt.entries[ep.key];
          entryPoints[`${framework}:${ep.key}`] = {
            framework,
            package: pkgName,
            entry: ep.key,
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
      approaches[key] = { packages, packageInfo, entryPoints, aggregate: aggregateEntries(Object.values(entryPoints)) };
    }

    const result = {
      schema: 1,
      note: 'Raw measurement. Scenario results and manual evidence are passed through, not produced here.',
      rulesSha: args.rulesSha,
      measuredShas,
      rulesFrozen,
      dirty,
      runs: args.runs,
      date: new Date().toISOString(),
      environment: { os: `${platform()} ${release()}`, arch: arch(), node: process.versions.node },
      tools: toolVersions(repo),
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
    return 0;
  } catch (e) {
    io.stderr(`${e.message}\n`);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runMeasurements(process.argv.slice(2), {
    stdout: (s) => process.stdout.write(s),
    stderr: (s) => process.stderr.write(s),
  });
}
