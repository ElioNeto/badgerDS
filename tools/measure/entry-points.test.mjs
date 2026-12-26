import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { discoverEntryPoints } from './entry-points.mjs';

const map = {
  packages: {
    'pkg-a': {
      workspace: 'spike/pkg-a',
      exports: {
        '.': { types: './dist/index.d.ts', import: './dist/index.js' },
        './input': { types: './dist/input/index.d.ts', import: './dist/input/index.js' },
      },
    },
  },
};

describe('discoverEntryPoints', () => {
  it('discovers entry points from the package map exports', () => {
    const eps = discoverEntryPoints(map, 'pkg-a', '/repo');
    expect(eps.map((e) => e.key)).toEqual(['.', './input']);
    expect(eps[1].file).toBe(join('/repo', 'spike/pkg-a', 'dist/input/index.js'));
    expect(eps[1].importTarget).toBe('./dist/input/index.js');
  });

  it('throws for an unknown package and for an export without an import target', () => {
    expect(() => discoverEntryPoints(map, 'nope', '/repo')).toThrow(/nope/);
    const bad = { packages: { p: { workspace: 'w', exports: { '.': { types: './a.d.ts' } } } } };
    expect(() => discoverEntryPoints(bad, 'p', '/repo')).toThrow(/import/);
  });
});
