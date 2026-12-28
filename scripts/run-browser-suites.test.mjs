import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REQUIRED, checkSuites } from './run-browser-suites.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));

describe('browser suites gate', () => {
  it('registers the required suites and each has a test:browser script', () => {
    expect(REQUIRED.map((s) => s.name).sort()).toEqual(['@teamcode/badgerds-angular', '@teamcode/badgerds-contract', '@teamcode/badgerds-react', 'spike-a-lit-angular', 'spike-b-angular', 'spike-b-react']);
    expect(checkSuites(repo)).toEqual([]);
  });

  it('fails when a package is missing, renamed or has no test:browser script', () => {
    const root = mkdtempSync(join(tmpdir(), 'bds-suites-'));
    try {
      const write = (dir, pkg) => {
        mkdirSync(join(root, dir), { recursive: true });
        writeFileSync(join(root, dir, 'package.json'), JSON.stringify(pkg));
      };
      write('spike/a-lit-angular', { name: 'spike-a-lit-angular', scripts: { 'test:browser': 'x' } });
      write('spike/b-react', { name: 'renamed', scripts: { 'test:browser': 'x' } });
      write('spike/b-angular', { name: 'spike-b-angular', scripts: {} });
      const found = checkSuites(root).join('\n');
      expect(found).toMatch(/spike\/b-react: package is named renamed/);
      expect(found).toMatch(/spike\/b-angular: no test:browser script/);
      rmSync(join(root, 'spike/a-lit-angular'), { recursive: true });
      expect(checkSuites(root).join('\n')).toMatch(/spike\/a-lit-angular: package.json missing/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
