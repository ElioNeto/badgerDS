// The cross-runner digest job must fail when the matrix is incomplete or the manifests differ. These tests
// extract the real bash of the compare job from the workflow (parsed with the repository's yaml dependency)
// and run it against fixtures, checking the REAL exit codes. If bash is not available the tests fail: a
// missing shell must never turn them into a silent pass.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, tempDir } from './fixtures';

afterAll(cleanup);

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
type Step = { name?: string; uses?: string; run?: string; env?: Record<string, string>; with?: Record<string, unknown> };
type Job = { needs?: string; if?: string; steps: Step[]; strategy?: { matrix: { os: string[] }; 'fail-fast': boolean }; permissions?: unknown };
const workflow = parse(readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8')) as { permissions: Record<string, string>; jobs: Record<string, Job> };
const compare = workflow.jobs['tokens-compare']!;
const matrix = workflow.jobs.tokens!;

/**
 * A working bash, discovered without any fixed path and without `which` or `where`: BASH_EXE, then every
 * directory of PATH (enumerated here). A candidate must answer `--version` and run a script that reads a file
 * from its working directory and has sha256sum, cut and diff. Throws (the tests fail) when none works: there
 * is no silent skip.
 */
function findBash(): string {
  const probeDir = tempDir('bash-probe-');
  writeFileSync(join(probeDir, 'probe.txt'), 'ok\n');
  const exts = process.platform === 'win32' ? ['bash.exe', 'bash'] : ['bash'];
  const fromPath = (process.env.PATH ?? process.env.Path ?? '').split(delimiter).filter((dir) => dir !== '').flatMap((dir) => exts.map((name) => join(dir, name)));
  const candidates = [process.env.BASH_EXE, ...fromPath].filter((candidate): candidate is string => Boolean(candidate) && existsSync(candidate as string));
  for (const candidate of candidates) {
    const version = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    if (version.status !== 0 || !/bash/i.test(version.stdout)) continue;
    const probe = spawnSync(candidate, ['-c', 'cat probe.txt && command -v sha256sum cut diff >/dev/null'], { cwd: probeDir, encoding: 'utf8' });
    if (probe.status === 0 && probe.stdout.startsWith('ok')) return candidate;
  }
  throw new Error('no working bash found (BASH_EXE, then every directory of PATH) with sha256sum, cut and diff: it is required to test the CI compare script');
}
const bash = findBash();

const scriptOf = (name: string): string => {
  const step = compare.steps.find((candidate) => candidate.name?.startsWith(name));
  if (!step?.run) throw new Error(`step "${name}" with a run script not found in tokens-compare`);
  return step.run;
};
const requireSuccess = scriptOf('Require every matrix leg');
const compareScript = scriptOf('Compare the dist digest');

/** The job runs its steps in order and stops at the first failure: exit code of the job. */
function runJob(result: string, manifests: Record<string, string | null>): { status: number; output: string } {
  const dir = tempDir('ci-compare-');
  // Each artifact is downloaded by exact name into its own directory (see the job): mirror that layout.
  const dirs: Record<string, string> = { 'tokens-manifest-ubuntu-24.04.txt': 'ubuntu-24.04', 'tokens-manifest-windows-2025.txt': 'windows-2025' };
  for (const sub of Object.values(dirs)) mkdirSync(join(dir, 'manifests', sub), { recursive: true });
  for (const [name, content] of Object.entries(manifests)) if (content !== null) writeFileSync(join(dir, 'manifests', dirs[name]!, name), content);
  const env = { ...process.env, TOKENS_RESULT: result };
  const first = spawnSync(bash, ['-c', requireSuccess], { cwd: dir, env, encoding: 'utf8' });
  if (first.status !== 0) return { status: first.status ?? -1, output: first.stdout + first.stderr };
  const second = spawnSync(bash, ['-c', compareScript], { cwd: dir, env, encoding: 'utf8' });
  return { status: second.status ?? -1, output: second.stdout + second.stderr };
}

const files = (linux: string | null, windows: string | null) => ({ 'tokens-manifest-ubuntu-24.04.txt': linux, 'tokens-manifest-windows-2025.txt': windows });
/** A manifest in the real format: the four sorted output lines "<sha256>  <name>" and the "digest  <sha256>" line. */
const hex = (c: string) => c.repeat(64);
const manifestOf = (last: string) =>
  `${hex('a')}  a11y.css\n${hex('b')}  tokens.css\n${hex('c')}  tokens.d.ts\n${hex(last)}  tokens.json\ndigest  ${hex('e')}\n`;
const manifest = manifestOf('d');

describe('tokens CI jobs: real exit codes of the compare job', () => {
  it('equal manifests and a successful matrix exit 0', () => {
    const run = runJob('success', files(manifest, manifest));
    expect(run.status, run.output).toBe(0);
  });

  it.each(['failure', 'cancelled', 'skipped', ''])('a matrix result of "%s" exits 1 even with equal manifests (one runner only)', (result) => {
    const run = runJob(result, files(manifest, manifest));
    expect(run.status, run.output).toBe(1);
  });

  it('a missing artifact exits 1 (each runner)', () => {
    expect(runJob('success', files(manifest, null)).status).toBe(1);
    expect(runJob('success', files(null, manifest)).status).toBe(1);
    expect(runJob('success', files(null, null)).status).toBe(1);
  });

  it('an empty manifest exits 1', () => {
    expect(runJob('success', files(manifest, '')).status).toBe(1);
  });

  it('differing manifests exit 1 and show the difference', () => {
    const run = runJob('success', files(manifest, manifestOf('f')));
    expect(run.status, run.output).toBe(1);
    expect(run.output).toContain('FAIL: dist differs between runners');
    expect(run.output).toContain(hex('f'));
  });

  it('a manifest outside the expected format exits 1 even when both runners agree', () => {
    const bad = [
      'aaa  tokens.css\nbbb  tokens.d.ts\nccc  tokens.json\n', // the old three-line shape: too few lines, no digest
      manifest.replace('a11y.css', 'other.css'), // a name outside the output set
      manifest.replace(/digest {2}[0-9a-f]{64}\n$/, 'digest  xyz\n'), // malformed digest line
      manifest.replace(hex('b'), 'b'.repeat(63)), // a short hash
      `${manifest}${hex('a')}  extra.css\n`, // a sixth line
    ];
    for (const text of bad) {
      const run = runJob('success', files(text, text));
      expect(run.status, run.output).toBe(1);
      expect(run.output).toContain('FAIL:');
    }
  });

  it('a one-byte difference (CRLF versus LF) exits 1', () => {
    expect(runJob('success', files(manifest, manifest.replace(/\n/g, '\r\n'))).status).toBe(1);
  });
});

describe('tokens CI jobs: structure', () => {
  it('the matrix builds on ubuntu-24.04 and windows-2025 without fail-fast and uploads a manifest per runner', () => {
    expect(matrix.strategy?.matrix.os).toEqual(['ubuntu-24.04', 'windows-2025']);
    expect(matrix.strategy?.['fail-fast']).toBe(false);
    const upload = matrix.steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'));
    expect(upload?.with?.['if-no-files-found']).toBe('error');
  });

  it('the compare job needs the matrix, runs always, and checks the matrix result before downloading', () => {
    expect(compare.needs).toBe('tokens');
    expect(compare.if).toBe('${{ always() }}');
    const checks = compare.steps.find((step) => step.name?.startsWith('Require every matrix leg'));
    expect(checks?.env?.TOKENS_RESULT).toBe('${{ needs.tokens.result }}');
    const names = compare.steps.map((step) => step.name ?? step.uses ?? '');
    expect(names.findIndex((n) => n.startsWith('Require every matrix leg'))).toBeLessThan(names.findIndex((n) => n.startsWith('actions/download-artifact@')));
  });

  it('stays read-only: every action pinned by SHA, contents: read, no secrets, no id-token', () => {
    expect(workflow.permissions).toEqual({ contents: 'read' });
    for (const step of [...matrix.steps, ...compare.steps]) if (step.uses) expect(step.uses, step.uses).toMatch(/@[0-9a-f]{40}$/);
    const text = JSON.stringify([matrix, compare]);
    expect(text).not.toMatch(/secrets\.|id-token|npm publish/);
  });
});
