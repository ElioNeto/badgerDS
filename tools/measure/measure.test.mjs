// measureBundle, summarizeRuns and aggregateEntries. Real bundling runs only on a tiny fixture in os.tmpdir().
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aggregateEntries, brotliSize, measureBundle, summarizeRuns } from './measure.mjs';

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

  it('compresses with Brotli quality 11 (the ADR rule), not gzip', async () => {
    const m = await measureBundle(entry, 1, { keepOutput: true });
    expect(m.compressedBytes).toBe(brotliSize(Buffer.from(m.output)));
  }, 60000);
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
