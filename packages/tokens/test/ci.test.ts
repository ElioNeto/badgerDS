// The cross-runner digest job must fail when the matrix is incomplete, not be skipped.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ci = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8').replace(/\r\n/g, '\n');
const start = ci.indexOf('\n  tokens-compare:\n');
const compare = ci.slice(start, ci.indexOf('\n  gitleaks:\n'));
const matrix = ci.slice(ci.indexOf('\n  tokens:\n'), start);

describe('tokens CI jobs', () => {
  it('the matrix builds on ubuntu-24.04 and windows-2025 and uploads one manifest per runner', () => {
    expect(matrix).toMatch(/os: \[ubuntu-24\.04, windows-2025\]/);
    expect(matrix).toContain('fail-fast: false');
    expect(matrix).toMatch(/upload-artifact@[0-9a-f]{40}/);
    expect(matrix).toContain('if-no-files-found: error');
  });

  it('the compare job runs even when a matrix leg failed (always), instead of being skipped by needs', () => {
    expect(start).toBeGreaterThan(0);
    expect(compare).toMatch(/needs: tokens\n/);
    expect(compare).toMatch(/if: \$\{\{ always\(\) \}\}/);
  });

  it('the compare job fails explicitly when the matrix did not succeed, when an artifact is missing and when the manifests differ', () => {
    expect(compare).toContain('TOKENS_RESULT: ${{ needs.tokens.result }}');
    expect(compare).toMatch(/if \[ "\$TOKENS_RESULT" != "success" \]/);
    expect(compare).toContain('test -s "$linux"');
    expect(compare).toContain('test -s "$windows"');
    expect(compare).toMatch(/if \[ "\$linux_digest" != "\$windows_digest" \]/);
    // the result check comes before the artifact steps, so a partial matrix fails with its own message
    expect(compare.indexOf('TOKENS_RESULT')).toBeLessThan(compare.indexOf('download-artifact'));
  });

  it('stays read-only: pinned actions, contents: read at the top, no secrets, no id-token', () => {
    expect(ci).toMatch(/^permissions:\n {2}contents: read$/m);
    for (const use of [...(matrix + compare).matchAll(/uses: (\S+)/g)].map((m) => m[1]!)) expect(use, use).toMatch(/@[0-9a-f]{40}$/);
    expect(matrix + compare).not.toMatch(/secrets\.|id-token|npm publish/);
  });
});
