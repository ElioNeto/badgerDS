// measureBundle, summarizeRuns and aggregateEntries. Real bundling runs only on a tiny fixture in os.tmpdir().
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aggregateEntries, listFiles, measureBundle, summarizeRuns } from './measure.mjs';
import { loadToolchain, PINS } from './toolchain.mjs';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

let fixture;
let entry;

beforeAll(() => {
  fixture = mkdtempSync(join(tmpdir(), 'badgerds-measure-test-'));
  mkdirSync(join(fixture, 'node_modules', 'tinydep'), { recursive: true });
  writeFileSync(
    join(fixture, 'node_modules', 'tinydep', 'package.json'),
    '{"name":"tinydep","version":"1.0.0","type":"module","exports":"./index.js"}\n',
  );
  writeFileSync(
    join(fixture, 'node_modules', 'tinydep', 'index.js'),
    'export const tiny = (n) => Array.from({ length: n }, (_, i) => i * 31 + 7).join("-");\n',
  );
  writeFileSync(
    join(fixture, 'util.js'),
    'export function greet(name) { return "hello " + name + " from the fixture, a long enough string to compress"; }\n',
  );
  writeFileSync(
    join(fixture, 'entry.js'),
    [
      'import { greet } from "./util.js";',
      'import { tiny } from "tinydep";',
      'import { useState } from "react";',
      'export const run = () => [greet("a"), tiny(40), useState];',
      '',
    ].join('\n'),
  );
  entry = join(fixture, 'entry.js');
});

afterAll(() => {
  rmSync(fixture, { recursive: true, force: true });
});

describe('measureBundle (real bundle of a fixture)', () => {
  it('returns identical bytes across runs on a fixed fixture', async () => {
    const m = await measureBundle(entry, 3);
    expect(m.runsBytes).toHaveLength(3);
    expect(new Set(m.runsBytes).size).toBe(1);
    expect(m.variation).toBe(0);
    expect(m.compressedBytes).toBe(m.runsBytes[0]);
    expect(m.bytes).toBeGreaterThan(m.compressedBytes);
  }, 60000);

  it('bundles third-party dependencies and keeps framework peers external', async () => {
    const m = await measureBundle(entry, 1, { keepOutput: true });
    expect(m.output).toContain('hello');
    expect(m.output).toContain('31'); // tinydep inlined
    expect(m.output).toMatch(/from\s*["']react["']/); // react left as an import
  }, 60000);

  it('matches the pinned size-limit + @size-limit/file called independently on the emitted bytes', async () => {
    const m = await measureBundle(entry, 1, { keepOutput: true });
    const file = join(fixture, 'emitted.js');
    writeFileSync(file, m.output);
    const tc = await loadToolchain(repoRoot);
    const [{ size }] = await tc.sizeLimit([tc.filePlugin], [file]);
    expect(m.compressedBytes).toBe(size);
    // and with a literal Brotli quality 11 call (gzip would be larger or different)
    expect(size).toBe(brotliCompressSync(Buffer.from(m.output), { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length);
  }, 60000);

  it('links Angular partial declarations when asked, and the weight differs from the unlinked one', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'badgerds-linker-test-'));
    try {
      writeFileSync(
        join(dir, 'svc.js'),
        [
          "import * as i0 from '@angular/core';",
          'export class Svc {}',
          "Svc.ɵfac = i0.ɵɵngDeclareFactory({ minVersion: '12.0.0', version: '22.3.4', ngImport: i0, type: Svc, deps: [], target: i0.ɵɵFactoryTarget.Injectable });",
          "Svc.ɵprov = i0.ɵɵngDeclareInjectable({ minVersion: '12.0.0', version: '22.3.4', ngImport: i0, type: Svc, providedIn: 'root' });",
          '',
        ].join('\n'),
      );
      const linkerContext = join(repoRoot, 'spike', 'b-angular');
      const plain = await measureBundle(join(dir, 'svc.js'), 1, { keepOutput: true });
      const linked = await measureBundle(join(dir, 'svc.js'), 1, { keepOutput: true, link: true, linkerContext });
      expect(plain.output).toContain('ngDeclare');
      expect(linked.output).not.toContain('ngDeclare');
      expect(linked.output).toMatch(/from\s*["']@angular\/core["']/); // peers stay external
      expect(linked.compressedBytes).not.toBe(plain.compressedBytes);
      // A and B Angular entries go through the same function and options: same input, same bytes
      const again = await measureBundle(join(dir, 'svc.js'), 1, { link: true, linkerContext: join(repoRoot, 'spike', 'a-lit-angular') });
      expect(again.compressedBytes).toBe(linked.compressedBytes);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120000);

  it('is not changed by an ambient NODE_ENV: development builds of a dependency are never selected', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'badgerds-nodeenv-test-'));
    const previous = process.env.NODE_ENV;
    try {
      const dep = join(dir, 'node_modules', 'condpkg');
      mkdirSync(dep, { recursive: true });
      writeFileSync(
        join(dep, 'package.json'),
        JSON.stringify({ name: 'condpkg', version: '1.0.0', type: 'module', exports: { development: './dev.js', default: './prod.js' } }),
      );
      writeFileSync(join(dep, 'dev.js'), `export const mode = "development"; ${'/* dev only */ '.repeat(40)}\n`);
      writeFileSync(join(dep, 'prod.js'), 'export const mode = "production";\n');
      writeFileSync(join(dir, 'entry.js'), 'import { mode } from "condpkg";\nexport const m = mode;\n');
      delete process.env.NODE_ENV;
      const unset = await measureBundle(join(dir, 'entry.js'), 1, { keepOutput: true });
      process.env.NODE_ENV = 'development';
      const dev = await measureBundle(join(dir, 'entry.js'), 1, { keepOutput: true });
      expect(process.env.NODE_ENV).toBe('development'); // restored after the build
      expect(unset.output).toContain('production');
      expect(dev.output).toBe(unset.output);
      expect(dev.compressedBytes).toBe(unset.compressedBytes);
    } finally {
      if (previous === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previous;
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60000);

  it('requires linkerContext when link is requested', async () => {
    await expect(measureBundle(entry, 1, { link: true })).rejects.toThrow(/linkerContext/);
  });
});

describe('toolchain and artifacts', () => {
  it('fails when a pinned package is absent or its version differs from the ADR pin', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'badgerds-tc-test-'));
    try {
      await expect(loadToolchain(dir)).rejects.toThrow(/not installed|size-limit|vite/);
      for (const [name] of Object.entries(PINS)) {
        const p = join(dir, 'node_modules', ...name.split('/'));
        mkdirSync(p, { recursive: true });
        writeFileSync(join(p, 'package.json'), JSON.stringify({ name, version: '0.0.1', main: 'index.js' }));
        writeFileSync(join(p, 'index.js'), '');
      }
      await expect(loadToolchain(dir)).rejects.toThrow(/ADR pins/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enumerates artifacts in subdirectories too', () => {
    const dir = mkdtempSync(join(tmpdir(), 'badgerds-list-test-'));
    try {
      mkdirSync(join(dir, 'a', 'b'), { recursive: true });
      writeFileSync(join(dir, 'x.js'), '1');
      writeFileSync(join(dir, 'a', 'y.js'), '2');
      writeFileSync(join(dir, 'a', 'b', 'z.css'), '3');
      expect(listFiles(dir).map((f) => f.slice(dir.length + 1).split(sep).join('/'))).toEqual(['a/b/z.css', 'a/y.js', 'x.js']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('summarizeRuns', () => {
  it('variation is zero for identical runs', () => {
    expect(summarizeRuns([100, 100, 100, 100, 100])).toEqual({ median: 100, variation: 0 });
  });

  it('variation is (max - min) / median and positive for differing runs', () => {
    expect(summarizeRuns([90, 100, 110, 100, 95])).toEqual({ median: 100, variation: 0.2 });
  });

  it('the weight is the median, not the mean or the minimum', () => {
    expect(summarizeRuns([1, 2, 3, 4, 1000]).median).toBe(3);
  });
});

describe('measureBundle with injected builds', () => {
  it('uses the median as compressedBytes and returns the raw per-run array', async () => {
    const seq = [120, 100, 110];
    let i = 0;
    const build = async () => ({ bytes: 1000, compressedBytes: seq[i++] });
    const m = await measureBundle('unused.js', 3, { build });
    expect(m.runsBytes).toEqual([120, 100, 110]);
    expect(m.compressedBytes).toBe(110);
    expect(m.variation).toBeCloseTo(20 / 110, 12);
  });

  it('rejects runs that are not a positive integer', async () => {
    await expect(measureBundle('x.js', 0, { build: async () => ({ bytes: 1, compressedBytes: 1 }) })).rejects.toThrow(/runs/);
  });
});

describe('aggregateEntries', () => {
  const e = (compressedBytes, variation, lines, files) => ({ compressedBytes, variation, lines, files });
  it('variation is aggregated by the maximum across entry points', () => {
    const agg = aggregateEntries([e(100, 0.01, 1, 1), e(200, 0.05, 2, 1), e(50, 0.02, 3, 2)]);
    expect(agg.variation).toBe(0.05);
  });

  it('weight is the sum of the medians and lines and files are summed per entry point', () => {
    const agg = aggregateEntries([e(100, 0, 10, 1), e(200, 0, 20, 2)]);
    expect(agg).toEqual({ weight: 300, variation: 0, lines: 30, files: 3 });
  });
});
