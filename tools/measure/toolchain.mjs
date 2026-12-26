// Toolchain loading. Every tool is resolved from the tree that is being measured (the clean snapshot of the
// measured SHA in official mode), never from a global location, and its installed version must equal the ADR pin
// ("Versoes fixadas"): a missing or different package fails the run. With `confine` (the snapshot root) the REAL
// path of every resolved tool must lie inside that snapshot's own node_modules (the frozen install).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

/** ADR-0001 "Versoes fixadas": size-limit and @size-limit/file 14.3.0 (meter), vite 7.3.8 (bundler). */
export const PINS = Object.freeze({ 'size-limit': '14.3.0', '@size-limit/file': '14.3.0', vite: '7.3.8' });

/** Linker configuration, the one Angular's build applies to partial-compiled libraries (same for A and B). */
export const LINKER_CONFIG = Object.freeze({ linkerJitMode: false, sourceMapping: false, unknownDeclarationVersionHandling: 'error' });

const norm = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);

/** Real path of `file`, which must lie under <confine>/node_modules; throws otherwise. */
export function assertConfined(confine, file, what = file) {
  const real = realpathSync(file);
  const base = join(realpathSync(confine), 'node_modules') + sep;
  if (!norm(real).startsWith(norm(base))) throw new Error(`${what} resolves to a path outside the snapshot's installed packages (${real})`);
  return real;
}

function packageJsonOf(name, contextDir, confine) {
  const req = createRequire(join(contextDir, 'package.json'));
  let file;
  try {
    file = req.resolve(`${name}/package.json`);
  } catch {
    // packages without a ./package.json export: walk up from the entry
    const entry = req.resolve(name);
    let d = dirname(entry);
    while (d !== dirname(d) && !(existsSync(join(d, 'package.json')) && JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')).name === name)) d = dirname(d);
    file = join(d, 'package.json');
  }
  if (confine) file = assertConfined(confine, file, name);
  return { file, json: JSON.parse(readFileSync(file, 'utf8')) };
}

/** Imports the ESM entry of a package as resolved from contextDir (confined to the snapshot when asked). */
export async function importFrom(contextDir, name, subpath = '.', confine) {
  const { file, json } = packageJsonOf(name, contextDir, confine);
  const target = json.exports?.[subpath];
  let rel = typeof target === 'string' ? target : (target?.import ?? target?.default ?? target?.node);
  if (typeof rel === 'object') rel = rel.default ?? rel.import;
  if (typeof rel !== 'string') {
    if (subpath !== '.') throw new Error(`cannot resolve ${name}/${subpath} from ${contextDir}`);
    rel = json.module ?? json.main ?? 'index.js';
  }
  let entry = join(dirname(file), rel);
  if (confine) entry = assertConfined(confine, entry, `${name}/${subpath}`);
  return import(pathToFileURL(entry).href);
}

/** Installed version of a package as seen from contextDir; throws when absent. */
export function installedVersion(name, contextDir, confine) {
  try {
    return packageJsonOf(name, contextDir, confine).json.version;
  } catch (e) {
    if (confine && /outside the snapshot/.test(e.message)) throw e;
    throw new Error(`required package ${name} is not installed in ${contextDir}`);
  }
}

/** Real path of an installed package's package.json, relative to the confine root (for the output metadata). */
export function toolPath(name, contextDir, confine) {
  const { file } = packageJsonOf(name, contextDir, confine);
  return relative(realpathSync(confine ?? contextDir), file).split(sep).join('/');
}

/**
 * The esbuild vite will load (module) and the executable that module will run (the platform binary package),
 * both resolved from vite's location inside the measured snapshot: the REAL path of each must be inside the
 * snapshot's node_modules, and the executable must report the module's version.
 * @param {string} viteDir directory of the vite package of the snapshot
 * @param {string} confine snapshot root
 * @param {{checkVersion?: boolean, binaryRel?: string}} [options] binaryRel: executable location inside the platform package (test seam)
 * @returns {{module: string, executable: string, version: string}} real paths relative to the snapshot, and the version
 */
export function validateEsbuild(viteDir, confine, { checkVersion = true, binaryRel } = {}) {
  const { file: pkgFile, json } = packageJsonOf('esbuild', viteDir, confine);
  const esbuildDir = dirname(pkgFile);
  const main = assertConfined(confine, join(esbuildDir, json.main ?? 'lib/main.js'), 'esbuild module');
  const platformPkg = `@esbuild/${process.platform}-${process.arch}`;
  const { file: platFile } = packageJsonOf(platformPkg, esbuildDir, confine);
  const exe = assertConfined(confine, join(dirname(platFile), binaryRel ?? (process.platform === 'win32' ? 'esbuild.exe' : join('bin', 'esbuild'))), 'esbuild executable');
  if (checkVersion) {
    const reported = execFileSync(exe, ['--version'], { encoding: 'utf8', env: {} }).trim();
    if (reported !== json.version) throw new Error(`the esbuild executable reports ${reported}, the module is ${json.version}`);
  }
  const rel = (p) => relative(realpathSync(confine), p).split(sep).join('/');
  return { module: rel(main), executable: rel(exe), version: json.version };
}

/**
 * @param {string} contextDir directory whose node_modules provide the tools
 * @param {{confine?: string}} [options] confine: the snapshot root; every tool must resolve inside its node_modules
 * @returns {Promise<{vite: any, sizeLimit: Function, filePlugin: any, versions: Record<string, string>, paths: Record<string, string>}>}
 */
export async function loadToolchain(contextDir, { confine } = {}) {
  const versions = {};
  for (const [name, pin] of Object.entries(PINS)) {
    const v = installedVersion(name, contextDir, confine);
    if (v !== pin) throw new Error(`${name} ${v} is installed, but the ADR pins ${pin}`);
    versions[name] = v;
  }
  const vite = await importFrom(contextDir, 'vite', '.', confine);
  const sizeLimit = (await importFrom(contextDir, 'size-limit', '.', confine)).default;
  const filePlugin = (await importFrom(contextDir, '@size-limit/file', '.', confine)).default;
  const paths = {};
  for (const name of Object.keys(PINS)) paths[name] = confine ? toolPath(name, contextDir, confine) : name;
  if (confine) {
    // the bundler's own dependencies as vite resolves them: esbuild and its platform binary package
    const viteDir = dirname(packageJsonOf('vite', contextDir, confine).file);
    const esbuild = validateEsbuild(viteDir, confine);
    paths['esbuild (module)'] = esbuild.module;
    paths['esbuild (executable)'] = esbuild.executable;
    versions.esbuild = esbuild.version;
    paths.rollup = toolPath('rollup', viteDir, confine);
  }
  return { vite, sizeLimit, filePlugin, versions, paths };
}

/**
 * The Angular linker as the consumer's build applies it, as a vite/rollup plugin: every module that carries a
 * partial declaration (`ɵɵngDeclare*`) is linked; the module's export namespace is untouched. @angular/* stays
 * external. The compiler-cli is resolved from linkerContext (an Angular package directory of the snapshot).
 * @param {string} linkerContext
 * @param {string} [confine] snapshot root
 */
export async function createLinkerPlugin(linkerContext, confine) {
  const compilerCli = await importFrom(linkerContext, '@angular/compiler-cli', '.', confine);
  const linker = await importFrom(linkerContext, '@angular/compiler-cli', './linker/babel', confine);
  const babelContext = dirname(packageJsonOf('@angular/compiler-cli', linkerContext, confine).file);
  const babel = await importFrom(babelContext, '@babel/core', '.', confine);
  const { NodeJSFileSystem, ConsoleLogger, LogLevel } = compilerCli;
  const linkerPlugin = linker.createEs2015LinkerPlugin({
    ...LINKER_CONFIG,
    fileSystem: new NodeJSFileSystem(),
    logger: new ConsoleLogger(LogLevel.warn),
  });
  const transformAsync = babel.transformAsync ?? babel.default.transformAsync;
  return {
    version: installedVersion('@angular/compiler-cli', linkerContext, confine),
    babelVersion: installedVersion('@babel/core', babelContext, confine),
    paths: confine
      ? { '@angular/compiler-cli': toolPath('@angular/compiler-cli', linkerContext, confine), '@babel/core': toolPath('@babel/core', babelContext, confine) }
      : {},
    plugin: {
      name: 'badgerds-angular-linker',
      enforce: 'pre',
      async transform(code, id) {
        if (!code.includes('ɵɵngDeclare')) return null;
        const filename = id.split('?')[0];
        const out = await transformAsync(code, {
          filename,
          configFile: false,
          babelrc: false,
          compact: false,
          sourceMaps: false,
          sourceType: 'module',
          plugins: [linkerPlugin],
        });
        return { code: out.code, map: null };
      },
    },
  };
}
