import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./check-licenses.mjs', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 120000 });

describe('check-licenses --dir', () => {
  it('rejects --dir without a value', () => {
    const r = run('--dir');
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('--dir requires an existing directory');
  });

  it('rejects --dir followed by another option', () => {
    expect(run('--dir', '--other').status).not.toBe(0);
  });

  it('rejects a nonexistent directory', () => {
    const r = run('--dir', join(tmpdir(), 'badgerds-no-such-dir-xyz'));
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain('--dir requires an existing directory');
  });

  it('audits the selected directory, not the root (a directory without a lockfile fails)', () => {
    const d = mkdtempSync(join(tmpdir(), 'badgerds-lic-'));
    try {
      writeFileSync(join(d, 'package.json'), JSON.stringify({ name: 'empty', version: '0.0.0', private: true }));
      const r = run('--dir', d);
      expect(r.status).not.toBe(0);
      expect(r.stderr).toContain('ERR_PNPM_LICENSES_NO_LOCKFILE');
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  });

  it('passes for an isolated project with a lockfile and no dependencies', () => {
    const d = mkdtempSync(join(tmpdir(), 'badgerds-lic-'));
    try {
      writeFileSync(join(d, 'package.json'), JSON.stringify({ name: 'empty', version: '0.0.0', private: true }));
      writeFileSync(join(d, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n\nimporters:\n\n  .: {}\n");
      const r = run('--dir', d);
      expect(r.status).toBe(0);
      expect(r.stdout).toContain('todas dentro da allowlist');
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
  });
});
