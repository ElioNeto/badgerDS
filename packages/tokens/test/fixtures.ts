import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** The real token sources of the package. */
export const realSrcDir = join(here, '..', 'src', 'tokens');

export type Layer = 'primitive' | 'semantic' | 'component';
export type Doc = Record<string, unknown>;

const dirs: string[] = [];

/** A fresh temporary directory, removed by `cleanup()`. */
export function tempDir(prefix = 'tokens-test-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

export function cleanup(): void {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export const readReal = (layer: Layer): Doc => JSON.parse(readFileSync(join(realSrcDir, `${layer}.json`), 'utf8')) as Doc;

/**
 * A copy of the real token sources in a temporary directory, with the given layers replaced by
 * other documents (objects are written as JSON, strings are written as they are) and extra files added.
 */
export function fixtureSrc(replace: Partial<Record<Layer, Doc | string>> = {}, extra: Record<string, Doc | string> = {}): string {
  const dir = join(tempDir(), 'tokens');
  mkdirSync(dir, { recursive: true });
  cpSync(realSrcDir, dir, { recursive: true });
  for (const [name, content] of [...Object.entries(replace), ...Object.entries(extra)]) {
    const file = name.endsWith('.json') ? name : `${name}.json`;
    writeFileSync(join(dir, file), typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
  }
  return dir;
}
