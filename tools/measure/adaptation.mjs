// Adaptation cost (ADR-0001, "Medicao"): non-blank lines and files of the framework-specific SOURCE files
// assigned to an entry point, without tests, generated files, build output or lockfiles.
//
// How a source file is assigned to an entry point
//   1. The entry point is a key of the package's `exports` (package-map). Its built target
//      ("./dist/input/index.js") is mapped back to source by dropping "./dist/" and trying, in order,
//      "src/<rest>" and "<rest>" with the extensions .ts .tsx .mts .js .mjs (React packages keep source in
//      src/; the Angular packages keep secondary entry points at the package root and the root entry in src/).
//   2. The import graph from that file is walked. Relative imports are resolved with the usual TypeScript
//      rules (a ".js" specifier may be a .ts/.tsx file; a directory means its index). Type-only imports are
//      followed too: they are source the author has to write. templateUrl/styleUrl(s) files are followed.
//   3. A bare import of this package's own name (e.g. "spike-b-angular/dialog") enters the sibling entry point
//      through the same mapping; with that, the root entry of a package includes its siblings' files, as the
//      bundle of the root entry includes their code.
//   4. A bare import of a workspace dependency (e.g. the approach-A core "spike-a-lit/input", given by
//      `workspaceDirs`) leads to files of the SHARED CORE: walked, counted in `sharedCore` for transparency,
//      NOT in lines/files. Any other bare import is third-party or a framework peer: not source.
//   5. Files that pass the exclusion filter below are the only ones counted. Files resolved outside the package
//      directory (for instance the shared scenario contract) are listed in `outside` and never counted.
//   6. A file used by several entry points counts once per entry point (the ADR sums per entry point), and once
//      per package in the single-entry result.
// Tooling and gaps: a source file of the package that no entry point reaches (a build script such as
// align-exports.mjs) needs an explicit classification (class and reason) in the classification file, otherwise the
// run FAILS: there is no automatic exemption, not even for a byte-identical copy. A file classified
// `sharedTooling` must really have a byte-identical copy in another package (`peerDirs`); it is reported
// separately and excluded (controller's ruling). A byte-identical copy that IS in an entry graph stays source and
// is listed in `identicalInGraph` for transparency.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const CODE_EXT = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'];
const RESOLVE_EXT = ['.ts', '.tsx', '.mts', '.js', '.mjs'];
const EXCLUDED_DIRS = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'test', 'tests', '__tests__', '__mocks__', 'generated', '.turbo', '.angular']);
const CLASSES = new Set(['sharedTooling', 'ignored', 'test', 'generated']);
const LOCKFILES = new Set(['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'bun.lockb', 'npm-shrinkwrap.json']);

const posix = (p) => p.split(sep).join('/');

/** Non-blank lines (comments count). */
export function countLines(text) {
  return text.split('\n').filter((l) => l.trim() !== '').length;
}

/**
 * @param {string} rel path relative to the package directory
 * @returns {boolean} true for tests, generated files, build output and lockfiles
 */
export function isExcluded(rel) {
  const parts = posix(rel).split('/');
  const base = parts[parts.length - 1];
  if (parts.slice(0, -1).some((d) => EXCLUDED_DIRS.has(d))) return true;
  if (LOCKFILES.has(base)) return true;
  if (/\.(test|spec|browser|stories)\.[^.]+$/.test(base)) return true;
  if (/\.generated\./.test(base) || /\.d\.[cm]?ts$/.test(base) || /\.tsbuildinfo$/.test(base)) return true;
  return false;
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const isFile = (p) => existsSync(p) && statSync(p).isFile();

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** Module specifiers imported by a source text (static, re-export, side-effect, dynamic, Angular url fields). */
function specifiersOf(text, file) {
  const src = stripComments(text);
  const found = new Set();
  const stat = /(?:^|[;\s}])(?:import|export)\s+(?:type\s+)?(?:[^'"`;]*?\sfrom\s*)?(['"])([^'"\n]+)\1/g;
  const dyn = /\bimport\s*\(\s*(['"])([^'"\n]+)\1\s*\)/g;
  for (const re of [stat, dyn]) for (const m of src.matchAll(re)) found.add(m[2]);
  if (/\.(ts|mts)$/.test(file)) {
    for (const m of src.matchAll(/\b(?:templateUrl|styleUrls?)\s*:\s*(\[[^\]]*\]|['"][^'"]+['"])/g)) {
      for (const s of m[1].matchAll(/['"]([^'"]+)['"]/g)) found.add(s[1].startsWith('.') ? s[1] : `./${s[1]}`);
    }
  }
  return [...found];
}

const nodeRequire = createRequire(import.meta.url);

/** Compiler options of the package (tsconfig.build.json or tsconfig.json: paths, baseUrl, resolution mode). */
function compilerOptionsOf(ts, root) {
  const defaults = { moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 };
  for (const name of ['tsconfig.build.json', 'tsconfig.json']) {
    const file = join(root, name);
    if (!isFile(file)) continue;
    const read = ts.readConfigFile(file, ts.sys.readFile);
    if (read.error) throw new Error(`cannot read ${file}: ${ts.flattenDiagnosticMessageText(read.error.messageText, '\n')}`);
    const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root, undefined, file);
    return { ...defaults, ...parsed.options };
  }
  return defaults;
}

/**
 * TypeScript-compatible resolution of a specifier (relative, paths/baseUrl alias, ".js" -> ".ts", index files).
 * @returns {{file: string | null, external: boolean}} file null = not resolved
 */
function resolveWithTs(ts, options, fromFile, spec) {
  const r = ts.resolveModuleName(spec, fromFile, { ...options, allowJs: true }, ts.sys);
  const m = r.resolvedModule;
  if (!m) return { file: null, external: false };
  return { file: resolve(m.resolvedFileName), external: !!m.isExternalLibraryImport };
}

function resolveAsset(fromFile, spec) {
  const base = resolve(dirname(fromFile), spec);
  return isFile(base) && ['.css', '.html', '.scss'].some((e) => base.endsWith(e)) ? base : null;
}

/** Source file of an exports key: "./dist/input/index.js" -> src/input/index.* or input/index.*. */
function entrySource(pkgRoot, exportsMap, key) {
  const target = exportsMap?.[key]?.import ?? exportsMap?.[key];
  if (typeof target !== 'string') throw new Error(`entry point ${key} has no import target in ${pkgRoot}`);
  const rest = target.replace(/^\.\//, '').replace(/^dist\//, '').replace(/\.(m?js|cjs)$/, '');
  for (const root of ['src', '']) {
    for (const e of RESOLVE_EXT) {
      const c = join(pkgRoot, root, rest + e);
      if (isFile(c)) return c;
    }
  }
  throw new Error(`cannot map entry point ${key} (${target}) to a source file under ${pkgRoot}`);
}

/** "@scope/name/sub" -> {name: "@scope/name", sub: "./sub"}; "name" -> {name, sub: "."} */
function splitBare(spec) {
  const parts = spec.split('/');
  const n = spec.startsWith('@') ? 2 : 1;
  const name = parts.slice(0, n).join('/');
  const rest = parts.slice(n).join('/');
  return { name, sub: rest ? `./${rest}` : '.' };
}

function codeFilesOf(root) {
  const out = [];
  const walk = (dir) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, d.name);
      const rel = posix(relative(root, abs));
      if (d.isDirectory()) {
        if (!EXCLUDED_DIRS.has(d.name)) walk(abs);
      } else if (CODE_EXT.some((e) => d.name.endsWith(e)) && !isExcluded(rel)) out.push(abs);
    }
  };
  walk(root);
  return out;
}

const sha = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const linesOf = (file) => countLines(readFileSync(file, 'utf8'));

/**
 * @param {string} dir package directory (the framework-specific package)
 * @param {{entry?: string, exports?: Record<string, any>, workspaceDirs?: Record<string, string>, peerDirs?: string[]}} [options]
 *   entry: one exports key; absent = every entry point of the package, summed (ADR: sum per entry point).
 *   workspaceDirs: workspace dependency name -> directory (the shared core of approach A).
 *   peerDirs: other packages' directories, to detect byte-identical shared tooling.
 *   classification: {"<path relative to dir>": {class: sharedTooling|ignored|test|generated, reason}} for source files no entry
 *   point reaches; any other unowned source file FAILS the run (all-entries mode). Unresolved local imports fail too.
 */
export function measureAdaptation(dir, options = {}) {
  const root = resolve(dir);
  const manifest = readJson(join(root, 'package.json'));
  const exportsMap = options.exports ?? manifest.exports ?? {};
  const workspaceDirs = options.workspaceDirs ?? {};
  const keys = options.entry === undefined ? Object.keys(exportsMap) : [options.entry];
  if (options.entry !== undefined && !(options.entry in exportsMap)) throw new Error(`entry point ${options.entry} is not in the exports of ${root}`);

  const outside = new Set();
  const coreRootOf = (file) => Object.values(workspaceDirs).map((d) => resolve(d)).find((d) => file === d || file.startsWith(d + sep));

  const ts = options.typescript ?? nodeRequire('typescript');
  /** @type {Map<string, {opts: any, declared: Set<string>}>} */
  const pkgInfo = new Map();
  const infoOf = (pkgRoot) => {
    if (!pkgInfo.has(pkgRoot)) {
      const m = readJson(join(pkgRoot, 'package.json'));
      const declared = new Set(
        ['dependencies', 'peerDependencies', 'devDependencies', 'optionalDependencies'].flatMap((k) => Object.keys(m[k] ?? {})),
      );
      pkgInfo.set(pkgRoot, { opts: compilerOptionsOf(ts, pkgRoot), declared });
    }
    return pkgInfo.get(pkgRoot);
  };

  /** @returns {{own: Set<string>, core: Set<string>}} absolute paths */
  function graph(key) {
    const own = new Set();
    const core = new Set();
    const seen = new Set();
    const stack = [{ file: entrySource(root, exportsMap, key), pkgRoot: root, name: manifest.name, exportsMap, isCore: false }];
    while (stack.length) {
      const { file, pkgRoot, name, exportsMap: ex, isCore } = stack.pop();
      if (seen.has(file)) continue;
      seen.add(file);
      const rel = posix(relative(pkgRoot, file));
      // Generated intermediaries (re-export barrels: *.generated.* files and anything under generated/) are walked
      // through to follow their re-exports, but never counted.
      const generated = /\.generated\./.test(rel) || rel.split('/').slice(0, -1).includes('generated');
      if (isExcluded(rel) && !generated) continue;
      if (!generated) (isCore ? core : own).add(file);
      if (!CODE_EXT.some((e) => file.endsWith(e))) continue;
      const info = infoOf(pkgRoot);
      const push = (target) => stack.push({ file: target, pkgRoot, name, exportsMap: ex, isCore });
      for (const spec of specifiersOf(readFileSync(file, 'utf8'), file)) {
        const where = `${posix(relative(pkgRoot, file))} (${spec})`;
        const { name: dep, sub } = splitBare(spec);
        // own sibling entry point by package name, then workspace dependency (the shared core)
        if (!spec.startsWith('.') && dep === name && sub in ex) {
          push(entrySource(pkgRoot, ex, sub));
          continue;
        }
        if (!spec.startsWith('.') && workspaceDirs[dep]) {
          const depRoot = resolve(workspaceDirs[dep]);
          const depExports = readJson(join(depRoot, 'package.json')).exports ?? {};
          if (!(sub in depExports)) throw new Error(`unresolved import ${where}: ${dep} has no export ${sub}`);
          stack.push({ file: entrySource(depRoot, depExports, sub), pkgRoot: depRoot, name: dep, exportsMap: depExports, isCore: true });
          continue;
        }
        if (spec.startsWith('.')) {
          const asset = resolveAsset(file, spec);
          const r = asset ? { file: asset, external: false } : resolveWithTs(ts, info.opts, file, spec);
          if (!r.file) throw new Error(`unresolved local import in ${where}`);
          if (r.file !== pkgRoot && !r.file.startsWith(pkgRoot + sep)) {
            outside.add(posix(relative(root, r.file)));
            continue;
          }
          push(r.file);
          continue;
        }
        // other bare specifiers: tsconfig alias (paths/baseUrl) into this package, node builtin, or a declared dependency
        const r = resolveWithTs(ts, info.opts, file, spec);
        if (r.file && !r.external && (r.file === pkgRoot || r.file.startsWith(pkgRoot + sep))) {
          push(r.file);
          continue;
        }
        if (spec.startsWith('node:') || info.declared.has(dep) || info.declared.has(`@types/${dep.replace('@', '').replace('/', '__')}`)) continue;
        if (r.file && r.external) continue;
        throw new Error(`unresolved bare import in ${where}: not a declared dependency, builtin or tsconfig alias`);
      }
    }
    return { own, core };
  }

  const sum = (files) => ({ lines: files.reduce((n, f) => n + linesOf(f), 0), files: files.length });
  const relOwn = (files) => [...files].map((f) => posix(relative(root, f))).sort();
  /** @type {Record<string, any>} */
  const entries = {};
  const inGraph = new Set();
  let lines = 0;
  let files = 0;
  let sharedCoreLines = 0;
  let sharedCoreFiles = 0;
  const sourceUnion = new Set();
  const corePaths = new Set();
  for (const key of keys) {
    const g = graph(key);
    const own = sum([...g.own]);
    const core = sum([...g.core]);
    entries[key] = {
      ...own,
      sourceFiles: relOwn(g.own),
      sharedCore: { ...core, paths: [...g.core].map((f) => posix(relative(coreRootOf(f) ?? root, f))).sort() },
    };
    lines += own.lines;
    files += own.files;
    sharedCoreLines += core.lines;
    sharedCoreFiles += core.files;
    g.own.forEach((f) => (inGraph.add(f), sourceUnion.add(f)));
    g.core.forEach((f) => (corePaths.add(posix(relative(coreRootOf(f) ?? root, f)))));
  }

  // Tooling and gaps, computed over the package directory as a whole.
  const peerHashes = new Set();
  for (const p of options.peerDirs ?? []) for (const f of codeFilesOf(resolve(p))) peerHashes.add(sha(f));
  const tooling = [];
  const unassigned = [];
  const ignored = [];
  const classification = options.classification ?? {};
  for (const f of codeFilesOf(root)) {
    if (inGraph.has(f)) continue;
    const c = classification[posix(relative(root, f))];
    if (c) {
      if (!CLASSES.has(c.class) || typeof c.reason !== 'string' || c.reason.trim() === '') {
        throw new Error(`classification of ${posix(relative(root, f))} needs a class (${[...CLASSES].join(', ')}) and a reason`);
      }
      if (c.class === 'sharedTooling') {
        // a byte-identical copy without an owner is tooling only when explicitly classified AND the copy exists
        if (!peerHashes.has(sha(f))) throw new Error(`${posix(relative(root, f))} is classified sharedTooling but no byte-identical copy exists in another package`);
        tooling.push(f);
      } else ignored.push(f);
    } else unassigned.push(f);
  }
  // Every framework-specific-looking source file needs an owner. Only checkable when all entry points were walked.
  if (options.entry === undefined && unassigned.length > 0) {
    throw new Error(
      `source files without an owner in ${root}: ${relOwn(unassigned).join(', ')}; ` +
        'assign them to an entry point or classify them (class and reason) in the classification file',
    );
  }
  const identicalInGraph = [...inGraph].filter((f) => peerHashes.has(sha(f)));

  const single = keys.length === 1;
  const result = {
    // single entry: the entry's own numbers; all entries: sum per entry point (a shared file counts per entry)
    lines: single ? entries[keys[0]].lines : lines,
    files: single ? entries[keys[0]].files : files,
    sourceFiles: single ? entries[keys[0]].sourceFiles : relOwn(sourceUnion),
    sharedCore: single
      ? entries[keys[0]].sharedCore
      : { lines: sharedCoreLines, files: sharedCoreFiles, paths: [...corePaths].sort() },
    sharedTooling: { ...sum(tooling), paths: relOwn(tooling) },
    unassigned: relOwn(unassigned),
    classified: relOwn(ignored),
    identicalInGraph: relOwn(identicalInGraph),
    outside: [...outside].sort(),
    entries,
  };
  return result;
}
