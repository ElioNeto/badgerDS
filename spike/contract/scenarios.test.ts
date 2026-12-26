import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { classifyFailure } from './classify';
import { createFakeHost } from './fake-host';
import { createBrokenTouchedHost } from './broken/broken-touched';
import { ScenarioAssertionError, modes, scenarioIds, scenarios } from './scenarios';
import { findOtherFramework } from '../consumers/node-modules-check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const spikeDir = join(here, '..');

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
    const reset = scenarios.find((s) => s.id === 'reset' && s.mode === 'react-controlled');
    expect(reset).toBeDefined();
    const error = await reset!.run(createBrokenTouchedHost()).then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ScenarioAssertionError);
    expect((error as Error).message).toBe('touched not cleared');
    // the control breaks only reset: every other scenario still passes on it
    for (const s of scenarios.filter((x) => x.id !== 'reset')) {
      await s.run(createBrokenTouchedHost());
    }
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
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
    // the committed templates themselves never declare the other framework
    const read = (fw: string) => JSON.parse(readFileSync(join(spikeDir, 'consumers', fw, 'package.json'), 'utf8'));
    const deps = (pkg: any) => Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies });
    expect(deps(read('react')).filter((d) => d.startsWith('@angular/'))).toEqual([]);
    expect(deps(read('angular')).filter((d) => d === 'react' || d === 'react-dom' || d.startsWith('@types/react'))).toEqual([]);
  });
});

describe('package-map.json', () => {
  const map = JSON.parse(readFileSync(join(spikeDir, 'package-map.json'), 'utf8'));

  it('lists the spike packages with the manifest fields per package', () => {
    expect(Object.keys(map.packages).sort()).toEqual(
      ['spike-a-lit', 'spike-a-lit-angular', 'spike-a-lit-react', 'spike-b-angular', 'spike-b-react'].sort(),
    );
    for (const [name, entry] of Object.entries<any>(map.packages)) {
      expect(typeof entry.workspace, name).toBe('string');
      expect(entry.workspace.startsWith('/') || /^[A-Za-z]:/.test(entry.workspace), name).toBe(false);
      for (const field of ['exports', 'types', 'dependencies', 'peerDependencies']) {
        expect(entry, `${name}.${field}`).toHaveProperty(field);
        expect(typeof entry[field], `${name}.${field}`).toBe('object');
      }
    }
  });

  it('maps each implementation and framework to an existing package, with peers declared per package', () => {
    for (const impl of Object.values<any>(map.implementations)) {
      for (const fw of ['react', 'angular']) {
        expect(map.packages[impl[fw]], impl[fw]).toBeDefined();
      }
    }
    for (const entry of Object.values<any>(map.packages)) {
      for (const dep of Object.keys(entry.dependencies)) {
        if (dep.startsWith('spike-')) expect(map.packages[dep], dep).toBeDefined();
      }
    }
    expect(existsSync(join(spikeDir, 'consumers', 'run.mjs'))).toBe(true);
  });
});
