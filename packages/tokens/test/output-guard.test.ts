// The output guard (integration review): what the build may publish, and what the digest covers, are exactly the
// names in OUTPUT_FILES. An entry with an output name that is not a regular file is refused BEFORE any write; a
// sidecar that appears while the build runs fails the build; the manifest and digest never walk the directory.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildTokens } from '../scripts/build.mjs';
import { buildTokensForTest } from '../scripts/internal/test-hooks.mjs';
import { distDigest, distManifest } from '../scripts/manifest.mjs';
import { OUTPUT_FILES } from '../scripts/outputs.mjs';
import { cleanup, realSrcDir, tempDir } from './fixtures';

afterAll(cleanup);

const outDir = (): string => join(tempDir('guard-'), 'dist');
const rejection = async (promise: Promise<unknown>): Promise<Error | undefined> => {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  return undefined;
};

describe('preflight: every existing entry with an output name must be absent or a regular file', () => {
  it('a DIRECTORY named like an output is refused before anything is written, deleted or overwritten', async () => {
    const dir = outDir();
    mkdirSync(join(dir, 'tokens.json'), { recursive: true });
    writeFileSync(join(dir, 'tokens.json', 'old.txt'), 'old\n');
    const error = await rejection(buildTokens({ srcDir: realSrcDir, outDir: dir }));
    expect(error?.message).toContain('tokens.json');
    expect(error?.message).toMatch(/not a regular file/);
    // nothing else was written: no partial output, and the old content is intact
    expect(readdirSync(dir)).toEqual(['tokens.json']);
    expect(readFileSync(join(dir, 'tokens.json', 'old.txt'), 'utf8')).toBe('old\n');
  });

  it('a symlink (a junction on Windows) named like an output is refused, even when it points to a file or directory', async () => {
    const dir = outDir();
    const elsewhere = join(tempDir('guard-target-'), process.platform === 'win32' ? 'target' : 'target.css');
    if (process.platform === 'win32') mkdirSync(elsewhere);
    else writeFileSync(elsewhere, 'x\n');
    mkdirSync(dir, { recursive: true });
    try {
      symlinkSync(elsewhere, join(dir, 'a11y.css'), process.platform === 'win32' ? 'junction' : 'file');
    } catch (error) {
      // only the creation step may be skipped, and loudly: the guard itself is covered by the directory test above
      console.warn(`SKIPPED: this platform cannot create the link (${(error as Error).message})`);
      return;
    }
    expect(lstatSync(join(dir, 'a11y.css')).isSymbolicLink()).toBe(true);
    const error = await rejection(buildTokens({ srcDir: realSrcDir, outDir: dir }));
    expect(error?.message).toContain('a11y.css');
    expect(error?.message).toMatch(/symbolic link|junction|not a regular file/);
    expect(readdirSync(dir)).toEqual(['a11y.css']);
  });

  it('a dangling symlink with an output name is refused too (POSIX; the creation step is skipped elsewhere)', async () => {
    const dir = outDir();
    mkdirSync(dir, { recursive: true });
    try {
      symlinkSync(join(dir, 'does-not-exist'), join(dir, 'tokens.css'), 'file');
    } catch (error) {
      console.warn(`SKIPPED: this platform cannot create the link (${(error as Error).message})`);
      return;
    }
    const error = await rejection(buildTokens({ srcDir: realSrcDir, outDir: dir }));
    expect(error?.message).toContain('tokens.css');
    expect(readdirSync(dir)).toEqual(['tokens.css']);
  });

  it('a regular stale file with an output name is still allowed, and is overwritten', async () => {
    const dir = outDir();
    mkdirSync(dir, { recursive: true });
    for (const name of OUTPUT_FILES) writeFileSync(join(dir, name), 'stale\n');
    await buildTokens({ srcDir: realSrcDir, outDir: dir });
    for (const name of OUTPUT_FILES) expect(readFileSync(join(dir, name), 'utf8'), name).not.toBe('stale\n');
    expect(readdirSync(dir).sort()).toEqual([...OUTPUT_FILES].sort());
  });
});

describe('a sidecar that appears while the build runs fails the build (closed), and never enters the digest', () => {
  it('a file created between formatting and the final scan makes the build fail, naming it', async () => {
    const dir = outDir();
    const error = await rejection(
      buildTokensForTest(
        { srcDir: realSrcDir, outDir: dir },
        {
          afterFormat: () => {
            mkdirSync(dir, { recursive: true });
            writeFileSync(join(dir, 'tokens.css.swp'), 'editor sidecar\n');
          },
        },
      ),
    );
    expect(error?.message).toContain('tokens.css.swp');
    expect(error?.message).toMatch(/not build outputs/);
  });

  it('a sidecar placed after a successful build changes neither the manifest nor the digest', async () => {
    const dir = outDir();
    await buildTokens({ srcDir: realSrcDir, outDir: dir });
    const manifest = distManifest(dir);
    const digest = distDigest(dir);
    writeFileSync(join(dir, 'tokens.css.swp'), 'x\n');
    mkdirSync(join(dir, 'nested'));
    writeFileSync(join(dir, 'nested', 'y.txt'), 'y\n');
    expect(distManifest(dir)).toBe(manifest);
    expect(distDigest(dir)).toBe(digest);
    expect(manifest.trimEnd().split('\n').map((line) => line.split('  ')[1])).toEqual([...OUTPUT_FILES].sort());
  });

  it('the manifest fails, naming the file, when an output is missing', async () => {
    const dir = outDir();
    await buildTokens({ srcDir: realSrcDir, outDir: dir });
    const gone = join(dir, 'tokens.json');
    writeFileSync(gone, '{}\n');
    expect(() => distManifest(dir)).not.toThrow();
    const empty = tempDir('guard-empty-');
    expect(() => distManifest(empty)).toThrow(/a11y\.css/);
    expect(existsSync(gone)).toBe(true);
  });
});
