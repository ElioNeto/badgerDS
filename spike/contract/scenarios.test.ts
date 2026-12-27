import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { classifyFailure } from './classify.mjs';
import { createFakeHost } from './fake-host';
import { createBrokenDialogHost } from './broken/broken-dialog';
import { createBrokenTooltipHost } from './broken/broken-tooltip';
import { createBrokenTouchedHost } from './broken/broken-touched';
import { ScenarioAssertionError, modes, scenarioIds, scenarios, type Host } from './scenarios';
import { findOtherFramework } from '../consumers/node-modules-check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const spikeDir = join(here, '..');

async function failureOf(id: string, host: Host): Promise<unknown> {
  const s = scenarios.find((x) => x.id === id && x.mode === 'react-controlled')!;
  return s.run(host).then(
    () => null,
    (e: unknown) => e,
  );
}

describe('scenario contract', () => {
  it('exports exactly the nine scenario ids across the four modes', () => {
    expect([...scenarioIds]).toEqual([
      'value',
      'validation',
      'submit',
      'reset',
      'disabled',
      'touched',
      'dialog-focus',
      'dialog-return-focus',
      'tooltip-keyboard',
    ]);
    expect([...modes]).toEqual(['react-controlled', 'react-uncontrolled', 'angular-reactive', 'angular-template']);
    expect(scenarios).toHaveLength(36);
    for (const mode of modes) {
      expect(scenarios.filter((s) => s.mode === mode).map((s) => s.id)).toEqual([...scenarioIds]);
    }
  });

  it('all scenarios pass against the reference in-memory host', async () => {
    for (const s of scenarios) {
      await s.run(createFakeHost());
    }
  });

  it('reset fails with message "touched not cleared" for the broken-touched control', async () => {
    const error = await failureOf('reset', createBrokenTouchedHost());
    expect(error).toBeInstanceOf(ScenarioAssertionError);
    expect((error as Error).message).toBe('touched not cleared');
    // the control breaks only reset: every other scenario still passes on it
    for (const s of scenarios.filter((x) => x.id !== 'reset')) {
      await s.run(createBrokenTouchedHost());
    }
  });

  it('broken-dialog control fails dialog-focus and dialog-return-focus with specific messages', async () => {
    const focus = await failureOf('dialog-focus', createBrokenDialogHost());
    expect(focus).toBeInstanceOf(ScenarioAssertionError);
    expect((focus as Error).message).toBe('focus did not move into the dialog');
    const back = await failureOf('dialog-return-focus', createBrokenDialogHost());
    expect(back).toBeInstanceOf(ScenarioAssertionError);
    expect((back as Error).message).toBe('focus not inside the dialog before Esc');
  });

  it('broken-tooltip control fails tooltip-keyboard because the tooltip stays visible after Esc', async () => {
    const error = await failureOf('tooltip-keyboard', createBrokenTooltipHost());
    expect(error).toBeInstanceOf(ScenarioAssertionError);
    expect((error as Error).message).toBe('tooltip still visible after Esc');
    // the control breaks only the tooltip
    for (const s of scenarios.filter((x) => x.id !== 'tooltip-keyboard')) await s.run(createBrokenTooltipHost());
  });

  it('a missing import fails with an error distinct from an assertion failure', async () => {
    const missing = await import(/* @vite-ignore */ './does-not-exist-implementation').then(
      () => null,
      (e: unknown) => e,
    );
    expect(missing).not.toBeNull();
    expect(classifyFailure(missing)).toBe('missing-import');
    expect(classifyFailure(new ScenarioAssertionError('touched not cleared'))).toBe('assertion');
    expect(classifyFailure(new Error('boom'))).toBe('other');
    // runner output samples (tsc, vite, ng build, node)
    expect(classifyFailure("src/impl.ts(1,15): error TS2307: Cannot find module 'spike-a-lit-react'")).toBe('missing-import');
    expect(classifyFailure('Failed to resolve import "spike-b-react" from "src/impl.ts"')).toBe('missing-import');
    expect(classifyFailure('X [ERROR] Could not resolve "spike-b-angular"')).toBe('missing-import');
    expect(classifyFailure('Error [ERR_MODULE_NOT_FOUND]: Cannot find package')).toBe('missing-import');
    expect(classifyFailure('AssertionError: touched not cleared')).toBe('assertion');
  });

  // The runner applies the same function to the REAL installed tree of each consumer (spike/consumers/run.mjs,
  // after the final install), including node_modules/.pnpm; here it is proven on fixture trees.
  it("each consumer's node_modules does not contain the other framework", () => {
    const base = mkdtempSync(join(tmpdir(), 'badgerds-nm-test-'));
    try {
      const reactNm = join(base, 'react', 'node_modules');
      mkdirSync(join(reactNm, 'react'), { recursive: true });
      mkdirSync(join(reactNm, '@scope', 'pkg'), { recursive: true });
      expect(findOtherFramework(reactNm, 'react')).toEqual([]);
      mkdirSync(join(reactNm, '@angular', 'core'), { recursive: true });
      expect(findOtherFramework(reactNm, 'react')).toEqual(['@angular/core']);

      const ngNm = join(base, 'angular', 'node_modules');
      mkdirSync(join(ngNm, '@angular', 'core'), { recursive: true });
      expect(findOtherFramework(ngNm, 'angular')).toEqual([]);
      mkdirSync(join(ngNm, 'react-dom'), { recursive: true });
      expect(findOtherFramework(ngNm, 'angular')).toEqual(['react-dom']);

      // cross-framework package present ONLY in the pnpm virtual store
      const ngStore = join(base, 'angular-store', 'node_modules');
      mkdirSync(join(ngStore, '.pnpm', 'react@19.3.1', 'node_modules', 'react'), { recursive: true });
      mkdirSync(join(ngStore, '.pnpm', '@types+react@19.3.4', 'node_modules', '@types', 'react'), { recursive: true });
      mkdirSync(join(ngStore, '.pnpm', '@angular+core@22.3.4_rxjs@7.8.2', 'node_modules', '@angular', 'core'), { recursive: true });
      expect(findOtherFramework(ngStore, 'angular')).toEqual(['@types/react', 'react']);
      const reactStore = join(base, 'react-store', 'node_modules');
      mkdirSync(join(reactStore, '.pnpm', '@angular+forms@22.3.4_@angular+core@22.3.4', 'node_modules'), { recursive: true });
      mkdirSync(join(reactStore, '.pnpm', 'react@19.3.1', 'node_modules', 'react'), { recursive: true });
      expect(findOtherFramework(reactStore, 'react')).toEqual(['@angular/forms']);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
    // the committed templates themselves never declare the other framework
    const read = (fw: string) => JSON.parse(readFileSync(join(spikeDir, 'consumers', fw, 'package.json'), 'utf8'));
    const deps = (pkg: any) => Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies });
    expect(deps(read('react')).filter((d) => d.startsWith('@angular/'))).toEqual([]);
    expect(deps(read('angular')).filter((d) => d === 'react' || d === 'react-dom' || d.startsWith('@types/react'))).toEqual([]);
    // ... nor does their versioned lockfile
    const lock = (fw: string) => readFileSync(join(spikeDir, 'consumers', fw, 'pnpm-lock.yaml'), 'utf8');
    expect(lock('react')).not.toMatch(/@angular\//);
    expect(lock('angular')).not.toMatch(/^\s+'?(react|react-dom|@types\/react)@/m);
  });
});

describe('package-map.json', () => {
  const map = JSON.parse(readFileSync(join(spikeDir, 'package-map.json'), 'utf8'));
  const pkgs = map.packages as Record<string, any>;
  const text = (name: string) => JSON.stringify(pkgs[name]);

  it('lists the five spike packages with relative workspaces and the manifest fields', () => {
    expect(Object.keys(pkgs).sort()).toEqual(
      ['spike-a-lit', 'spike-a-lit-angular', 'spike-a-lit-react', 'spike-b-angular', 'spike-b-react'].sort(),
    );
    for (const [name, entry] of Object.entries(pkgs)) {
      expect(entry.workspace.startsWith('/') || /^[A-Za-z]:/.test(entry.workspace), name).toBe(false);
      for (const field of ['exports', 'types', 'dependencies', 'peerDependencies']) {
        expect(typeof entry[field], `${name}.${field}`).toBe('object');
      }
    }
  });

  it('every package exposes the same four subpaths, each with types and an ESM file, and a matching types map', () => {
    for (const [name, entry] of Object.entries(pkgs)) {
      expect(Object.keys(entry.exports), name).toEqual(['.', './input', './dialog', './tooltip']);
      expect(Object.keys(entry.types), name).toEqual(Object.keys(entry.exports));
      for (const [sub, conds] of Object.entries<any>(entry.exports)) {
        expect(conds.types, `${name} ${sub}`).toMatch(/^\.\/dist\/.*\.d\.ts$/);
        expect(conds.import, `${name} ${sub}`).toMatch(/^\.\/dist\/.*\.js$/);
        expect(entry.types[sub], `${name} ${sub}`).toBe(conds.types);
      }
    }
  });

  it('declares peers per package as caret ranges of the versions pinned in the ADR, and nothing from the other framework', () => {
    const adr = readFileSync(join(spikeDir, '..', 'docs', 'adr', '0001-delivery-architecture.md'), 'utf8');
    expect(adr).toContain('React / React DOM | 19.3.1');
    expect(adr).toContain('Angular (`@angular/core`) | 22.3.4');
    expect(adr).toContain('caret');
    const react = { react: '^19.3.1', 'react-dom': '^19.3.1' };
    const angular = { '@angular/core': '^22.3.4', '@angular/common': '^22.3.4', '@angular/forms': '^22.3.4' };
    expect(pkgs['spike-a-lit-react'].peerDependencies).toEqual(react);
    expect(pkgs['spike-b-react'].peerDependencies).toEqual(react);
    expect(pkgs['spike-a-lit-angular'].peerDependencies).toEqual(angular);
    expect(pkgs['spike-b-angular'].peerDependencies).toEqual(angular);
    expect(pkgs['spike-a-lit'].peerDependencies).toEqual({});
    expect(text('spike-b-react')).not.toContain('angular');
    expect(text('spike-a-lit-react')).not.toContain('angular');
    expect(text('spike-b-angular')).not.toMatch(/react/);
    expect(text('spike-a-lit-angular')).not.toMatch(/react/);
  });

  it('puts Lit in the core as a dependency (not a peer) and makes the adapters depend on the core by workspace name', () => {
    expect(pkgs['spike-a-lit'].dependencies).toEqual({ lit: '3.3.3' });
    expect(pkgs['spike-a-lit-react'].dependencies).toEqual({ 'spike-a-lit': 'workspace' });
    expect(pkgs['spike-a-lit-angular'].dependencies).toEqual({ 'spike-a-lit': 'workspace' });
    expect(pkgs['spike-b-react'].dependencies).toEqual({});
    expect(pkgs['spike-b-angular'].dependencies).toEqual({});
  });

  it('maps each implementation and framework to an existing package', () => {
    expect(map.implementations).toEqual({
      'a-lit': { react: 'spike-a-lit-react', angular: 'spike-a-lit-angular' },
      b: { react: 'spike-b-react', angular: 'spike-b-angular' },
    });
    for (const impl of Object.values<any>(map.implementations)) {
      for (const fw of ['react', 'angular']) expect(pkgs[impl[fw]], impl[fw]).toBeDefined();
    }
    expect(existsSync(join(spikeDir, 'consumers', 'run.mjs'))).toBe(true);
  });
});
