// Toolchain loading. Every tool is resolved from the tree that is being measured (the clean snapshot of the
// measured SHA in official mode), never from a global location, and its installed version must equal the ADR pin
// ("Versoes fixadas"): a missing or different package fails the run.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** ADR-0001 "Versoes fixadas": size-limit and @size-limit/file 14.3.0 (meter), vite 7.3.8 (bundler). */
export const PINS = Object.freeze({ 'size-limit': '14.3.0', '@size-limit/file': '14.3.0', vite: '7.3.8' });

/** Linker configuration, the one Angular's build applies to partial-compiled libraries (same for A and B). */
export const LINKER_CONFIG = Object.freeze({ linkerJitMode: false, sourceMapping: false, unknownDeclarationVersionHandling: 'error' });

function packageJsonOf(name, contextDir) {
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
  return { file, json: JSON.parse(readFileSync(file, 'utf8')) };
}

/** Imports the ESM entry of a package as resolved from contextDir. */
export async function importFrom(contextDir, name, subpath = '.') {
  const { file, json } = packageJsonOf(name, contextDir);
  const target = json.exports?.[subpath];
  let rel = typeof target === 'string' ? target : (target?.import ?? target?.default ?? target?.node);
  if (typeof rel === 'object') rel = rel.default ?? rel.import;
  if (typeof rel !== 'string') {
    if (subpath !== '.') throw new Error(`cannot resolve ${name}/${subpath} from ${contextDir}`);
    rel = json.module ?? json.main ?? 'index.js';
  }
  return import(pathToFileURL(join(dirname(file), rel)).href);
}

/** Installed version of a package as seen from contextDir; throws when absent. */
export function installedVersion(name, contextDir) {
  try {
    return packageJsonOf(name, contextDir).json.version;
  } catch {
    throw new Error(`required package ${name} is not installed in ${contextDir}`);
  }
}

/**
 * @param {string} contextDir directory whose node_modules provide the tools
 * @returns {Promise<{vite: any, sizeLimit: Function, filePlugin: any, versions: Record<string, string>}>}
 */
export async function loadToolchain(contextDir) {
  const versions = {};
  for (const [name, pin] of Object.entries(PINS)) {
    const v = installedVersion(name, contextDir);
    if (v !== pin) throw new Error(`${name} ${v} is installed, but the ADR pins ${pin}`);
    versions[name] = v;
  }
  const vite = await importFrom(contextDir, 'vite');
  const sizeLimit = (await importFrom(contextDir, 'size-limit')).default;
  const filePlugin = (await importFrom(contextDir, '@size-limit/file')).default;
  return { vite, sizeLimit, filePlugin, versions };
}

/**
 * The Angular linker as the consumer's build applies it, as a vite/rollup plugin: every module that carries a
 * partial declaration (`ɵɵngDeclare*`) is linked; the module's export namespace is untouched. @angular/* stays
 * external. The compiler-cli is resolved from linkerContext (an Angular package directory of the snapshot).
 * @param {string} linkerContext
 */
export async function createLinkerPlugin(linkerContext) {
  const compilerCli = await importFrom(linkerContext, '@angular/compiler-cli');
  const linker = await importFrom(linkerContext, '@angular/compiler-cli', './linker/babel');
  const babelContext = dirname(packageJsonOf('@angular/compiler-cli', linkerContext).file);
  const babel = await importFrom(babelContext, '@babel/core');
  const { NodeJSFileSystem, ConsoleLogger, LogLevel } = compilerCli;
  const linkerPlugin = linker.createEs2015LinkerPlugin({
    ...LINKER_CONFIG,
    fileSystem: new NodeJSFileSystem(),
    logger: new ConsoleLogger(LogLevel.warn),
  });
  const transformAsync = babel.transformAsync ?? babel.default.transformAsync;
  return {
    version: installedVersion('@angular/compiler-cli', linkerContext),
    babelVersion: installedVersion('@babel/core', babelContext),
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
