import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { countLines, isExcluded, measureAdaptation } from './adaptation.mjs';

const roots = [];
afterEach(() => {
  while (roots.length) rmSync(roots.pop(), { recursive: true, force: true });
});

function tree(files) {
  const root = mkdtempSync(join(tmpdir(), 'badgerds-adapt-test-'));
  roots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(root, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  return root;
}

const pkgJson = (extra = {}) =>
  JSON.stringify({
    name: 'fw',
    exports: { '.': { import: './dist/index.js' }, './input': { import: './dist/input/index.js' } },
    ...extra,
  });

describe('countLines / isExcluded', () => {
  it('counts only non-blank lines (comments count)', () => {
    expect(countLines('a\n\n  \n// c\nb\n')).toBe(3);
  });

  it('excludes tests, generated files, build output and lockfiles', () => {
    const excluded = [
      'test/a.ts',
      'src/a.test.ts',
      'src/a.spec.tsx',
      'x/forms.browser.ts',
      'src/a.generated.ts',
      'dist/a.js',
      'node_modules/x/a.js',
      'src/a.d.ts',
      'pnpm-lock.yaml',
      'package-lock.json',
      'src/__tests__/a.ts',
    ];
    for (const p of excluded) expect(isExcluded(p), p).toBe(true);
    for (const p of ['src/a.ts', 'src/internal.ts', 'src/styles.ts', 'input/index.ts']) expect(isExcluded(p), p).toBe(false);
  });
});

describe('measureAdaptation', () => {
  const base = {
    'package.json': pkgJson(),
    'src/index.ts': "import './input/index.js';\nexport const a = 1;\n\n",
    'src/input/index.ts': "import { help } from '../internal.js';\nexport const b = help;\n",
    'src/internal.ts': 'export const help = 1;\n// two\n',
  };

  it('assigns files through the import graph from each entry point of the package exports', () => {
    const root = tree(base);
    const input = measureAdaptation(root, { entry: './input' });
    expect(input.sourceFiles).toEqual(['src/input/index.ts', 'src/internal.ts']);
    expect(input).toMatchObject({ lines: 4, files: 2 });
    const all = measureAdaptation(root);
    // per-entry sum: '.' reaches index + input + internal (3 files, 6 lines), './input' 2 files, 4 lines
    expect(all).toMatchObject({ lines: 10, files: 5 });
    expect(Object.keys(all.entries)).toEqual(['.', './input']);
  });

  it('ignores tests, generated files, build output and the lockfile even when imported', () => {
    const root = tree({
      ...base,
      'src/input/index.ts': "import '../x.generated.js';\nimport '../../dist/out.js';\nexport const b = 1;\n",
      'src/x.generated.ts': 'export const g = 1;\n',
      'dist/out.js': 'export const o = 1;\n',
      'src/input/index.test.ts': 'test\n',
      'test/a.test.ts': 'test\n',
      'pnpm-lock.yaml': 'lock\n',
    });
    const r = measureAdaptation(root, { entry: './input' });
    expect(r.sourceFiles).toEqual(['src/input/index.ts']);
    expect(r.lines).toBe(3);
  });

  it('ignores files outside the package (shared contract files)', () => {
    const root = tree({
      'pkg/package.json': pkgJson(),
      'pkg/src/index.ts': 'export {};\n',
      'pkg/src/input/index.ts': "import '../../../contract/scenarios.js';\nexport const b = 1;\n",
      'contract/scenarios.ts': 'x\ny\n',
    });
    const r = measureAdaptation(join(root, 'pkg'), { entry: './input' });
    expect(r.sourceFiles).toEqual(['src/input/index.ts']);
    expect(r.outside).toEqual(['../contract/scenarios.ts']);
  });

  it('reports the shared core separately and excludes it from the numbers', () => {
    const root = tree({
      'fw/package.json': pkgJson({ dependencies: { core: 'workspace:*' } }),
      'fw/src/index.ts': 'export {};\n',
      'fw/src/input/index.ts': "import 'core/input';\nimport type { X } from 'core/input';\nexport const w = 1;\n",
      'core/package.json': JSON.stringify({ name: 'core', exports: { './input': { import: './dist/input/index.js' } } }),
      'core/src/input/index.ts': "import { s } from '../shared.js';\nexport const i = s;\nexport type X = 1;\n",
      'core/src/shared.ts': 'export const s = 1;\nexport const t = 2;\n',
    });
    const r = measureAdaptation(join(root, 'fw'), { entry: './input', workspaceDirs: { core: join(root, 'core') } });
    expect(r).toMatchObject({ lines: 3, files: 1 });
    expect(r.sourceFiles).toEqual(['src/input/index.ts']);
    expect(r.sharedCore).toEqual({ lines: 5, files: 2, paths: ['src/input/index.ts', 'src/shared.ts'] });
  });

  it('follows secondary entry points imported by package name inside the same package', () => {
    const root = tree({
      'package.json': pkgJson(),
      'src/index.ts': "import { x } from 'fw/input';\nexport { x };\n",
      'input/index.ts': 'export const x = 1;\n',
    });
    // entry './input' resolves to input/index.ts (package root) and '.' to src/index.ts
    const r = measureAdaptation(root, { entry: '.' });
    expect(r.sourceFiles).toEqual(['input/index.ts', 'src/index.ts']);
  });

  it('reports explicitly classified byte-identical tooling copies as sharedTooling, excluded; a copy without classification fails', () => {
    const align = 'import fs from "node:fs";\nfs.x();\n';
    const root = tree({
      'one/package.json': pkgJson({ exports: { '.': { import: './dist/index.js' } } }),
      'one/src/index.ts': 'export {};\n',
      'one/align.mjs': align,
      'one/other.mjs': 'only here\n',
      'two/package.json': pkgJson(),
      'two/align.mjs': align,
    });
    const opts = { peerDirs: [join(root, 'two')] };
    // an identical copy with no owner and no classification fails too: no automatic exemption
    expect(() => measureAdaptation(join(root, 'one'), opts)).toThrow(/without an owner.*align\.mjs/);
    const classification = {
      'other.mjs': { class: 'ignored', reason: 'local helper script, not shipped' },
      'align.mjs': { class: 'sharedTooling', reason: 'copy of the build script of the sibling package' },
    };
    const r = measureAdaptation(join(root, 'one'), { ...opts, classification });
    expect(r.sharedTooling).toEqual({ lines: 2, files: 1, paths: ['align.mjs'] });
    expect(r.classified).toEqual(['other.mjs']);
    expect(r.unassigned).toEqual([]);
    expect(r).toMatchObject({ lines: 1, files: 1 });
    // sharedTooling must really be an identical copy
    const lie = { ...classification, 'other.mjs': { class: 'sharedTooling', reason: 'claimed' } };
    expect(() => measureAdaptation(join(root, 'one'), { ...opts, classification: lie })).toThrow(/no byte-identical copy/);
  });

  it('walks generated barrels, also under generated/, to follow re-exports without counting them', () => {
    const root = tree({
      ...base,
      'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@lib/*': ['src/lib/*'] }, moduleResolution: 'bundler', module: 'esnext' } }),
      'src/input/index.ts': "import { v } from '@lib/value';\nexport * from '../generated/barrel.js';\nexport const b = v;\n",
      'src/lib/value.ts': 'export const v = 1;\n',
      'src/generated/barrel.ts': "export * from '../lib/value.js';\nexport * from '../real.js';\n",
      'src/real.ts': 'export const r = 1;\n',
    });
    const r = measureAdaptation(root, { entry: './input' });
    expect(r.sourceFiles).toEqual(['src/input/index.ts', 'src/lib/value.ts', 'src/real.ts']);
    expect(r.files).toBe(3);
  });

  it('rejects a classification without a valid class and reason', () => {
    const root = tree({ 'package.json': pkgJson({ exports: { '.': { import: './dist/index.js' } } }), 'src/index.ts': 'export {};\n', 'x.mjs': 'x\n' });
    expect(() => measureAdaptation(root, { classification: { 'x.mjs': { class: 'ignored' } } })).toThrow(/reason/);
    expect(() => measureAdaptation(root, { classification: { 'x.mjs': { class: 'whatever', reason: 'r' } } })).toThrow(/class/);
  });

  it('fails on an unresolved local import instead of dropping it', () => {
    const root = tree({ ...base, 'src/input/index.ts': "import './missing.js';\nexport const b = 1;\n" });
    expect(() => measureAdaptation(root, { entry: './input' })).toThrow(/unresolved local import.*missing/);
  });

  it('fails on a bare import that is not a declared dependency, builtin or alias', () => {
    const root = tree({ ...base, 'src/input/index.ts': "import 'mystery-pkg';\nexport const b = 1;\n" });
    expect(() => measureAdaptation(root, { entry: './input' })).toThrow(/mystery-pkg/);
  });

  it('resolves tsconfig paths aliases (TypeScript module resolution) and counts the target as source', () => {
    const root = tree({
      ...base,
      'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@lib/*': ['src/lib/*'] }, moduleResolution: 'bundler', module: 'esnext' } }),
      'src/input/index.ts': "import { v } from '@lib/value';\nexport const b = v;\n",
      'src/lib/value.ts': 'export const v = 1;\n',
    });
    const r = measureAdaptation(root, { entry: './input' });
    expect(r.sourceFiles).toEqual(['src/input/index.ts', 'src/lib/value.ts']);
  });

  it('follows re-exports through a generated intermediary without counting it', () => {
    const root = tree({
      ...base,
      'src/input/index.ts': "export * from '../barrel.generated.js';\n",
      'src/barrel.generated.ts': "export * from './real.js';\n",
      'src/real.ts': 'export const r = 1;\n',
    });
    const r = measureAdaptation(root, { entry: './input' });
    expect(r.sourceFiles).toEqual(['src/input/index.ts', 'src/real.ts']);
  });

  it('counts a shared helper file as source (not tooling) when it is in the graph', () => {
    const root = tree({
      'one/package.json': pkgJson(),
      'one/src/index.ts': "import './internal.js';\n",
      'one/src/internal.ts': 'export const h = 1;\n',
      'two/package.json': pkgJson(),
      'two/src/internal.ts': 'export const h = 1;\n',
    });
    const r = measureAdaptation(join(root, 'one'), { entry: '.', peerDirs: [join(root, 'two')] });
    expect(r.sourceFiles).toContain('src/internal.ts');
    expect(r.sharedTooling.files).toBe(0);
    expect(r.identicalInGraph).toEqual(['src/internal.ts']);
  });

  it('fails clearly when an entry point cannot be mapped to a source file', () => {
    const root = tree({ 'package.json': pkgJson() });
    expect(() => measureAdaptation(root, { entry: './input' })).toThrow(/input/);
  });
});
