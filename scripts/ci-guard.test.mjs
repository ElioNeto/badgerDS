// Verifica o ramo "falha fechada" do ci.yml: base confiavel sem o guard => o passo falha com mensagem explicita.
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { removeDir } from './test-helpers.mjs';

const yml = readFileSync(fileURLToPath(new URL('../.github/workflows/ci.yml', import.meta.url)), 'utf8').split('\n');

// Extrai o corpo `run: |` de todos os passos com o nome dado.
function runBlocks(name) {
  const blocks = [];
  yml.forEach((line, i) => {
    if (!line.includes(`- name: ${name}`)) return;
    const start = yml.findIndex((l, j) => j > i && l.trim() === 'run: |');
    const indent = (yml[start + 1].match(/^ */) ?? [''])[0].length;
    const body = [];
    for (let j = start + 1; j < yml.length && (yml[j].trim() === '' || yml[j].startsWith(' '.repeat(indent))); j += 1) {
      body.push(yml[j].slice(indent));
    }
    blocks.push(body.join('\n'));
  });
  return blocks;
}

const dirs = [];
afterEach(() => {
  while (dirs.length) removeDir(dirs.pop());
});

const GUARD_FILES = ['.nvmrc', '.identity-policy.json', 'scripts/check-identity.mjs', 'scripts/gitleaks/gitleaks.toml', 'scripts/gitleaks/.gitleaksignore'];

function runGuard(block, files) {
  const d = mkdtempSync(join(tmpdir(), 'badgerds-guard-'));
  dirs.push(d);
  mkdirSync(join(d, 'trusted'));
  for (const f of files) {
    mkdirSync(dirname(join(d, 'trusted', f)), { recursive: true });
    writeFileSync(join(d, 'trusted', f), 'x\n');
  }
  return spawnSync('bash', ['-c', block], { cwd: d, encoding: 'utf8' });
}

describe('ci.yml trusted-guard step', () => {
  const blocks = runBlocks('Require trusted guard (fail closed)');

  it('exists in both the identity and gitleaks jobs', () => {
    expect(blocks).toHaveLength(2);
  });

  it('fails closed with an explicit message when the trusted base has no guard', () => {
    for (const b of blocks) {
      const r = runGuard(b, []);
      expect(r.status).not.toBe(0);
      expect(r.stdout).toMatch(/trusted base has no guard .*; bootstrap required/);
    }
  });

  it('fails when only part of the guard exists, and passes when it is complete', () => {
    for (const b of blocks) {
      expect(runGuard(b, GUARD_FILES.slice(0, 3)).status).not.toBe(0);
      expect(runGuard(b, GUARD_FILES).status).toBe(0);
    }
  });
});

describe('ci.yml independent-base step', () => {
  const blocks = runBlocks('Require independent trusted base (fail closed)');
  const zeros = '0'.repeat(40);
  const run = (block, env) => {
    const d = mkdtempSync(join(tmpdir(), 'badgerds-base-'));
    dirs.push(d);
    return spawnSync('bash', ['-c', block], { cwd: d, encoding: 'utf8', env: { ...process.env, ...env } });
  };

  it('exists in both the identity and gitleaks jobs', () => {
    expect(blocks).toHaveLength(2);
  });

  it('fails closed on the push that creates main (before zeroed) and points to the ADR', () => {
    for (const b of blocks) {
      for (const before of [zeros, '']) {
        const r = run(b, { EVENT: 'push', PUSH_BEFORE: before });
        expect(r.status).not.toBe(0);
        expect(r.stdout).toMatch(/no independent trusted base/);
        expect(r.stdout).toMatch(/Bootstrap das guardas de CI/);
      }
    }
  });

  it('passes when there is an independent base', () => {
    for (const b of blocks) {
      expect(run(b, { EVENT: 'push', PUSH_BEFORE: 'a'.repeat(40) }).status).toBe(0);
      expect(run(b, { EVENT: 'pull_request', PUSH_BEFORE: '' }).status).toBe(0);
    }
  });
});
