import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { checkChangesets } from './check-changesets.mjs';

/** @type {string[]} */
const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const config = { access: 'restricted', baseBranch: 'main', ignore: ['spike-a'] };
const valid = '---\n"@scope/tokens": minor\n---\n\nInitial package.\n';

/** A temporary workspace: packages/tokens (@scope/tokens) and spike/a (spike-a). */
function workspace({ changesets = { '0001-tokens.md': valid }, configText = JSON.stringify(config), withDir = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'check-changesets-'));
  dirs.push(root);
  writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - "packages/*"\n  - "spike/a"\n');
  mkdirSync(join(root, 'packages', 'tokens'), { recursive: true });
  writeFileSync(join(root, 'packages', 'tokens', 'package.json'), '{"name":"@scope/tokens"}');
  mkdirSync(join(root, 'spike', 'a'), { recursive: true });
  writeFileSync(join(root, 'spike', 'a', 'package.json'), '{"name":"spike-a"}');
  if (withDir) {
    mkdirSync(join(root, '.changeset'));
    if (configText !== null) writeFileSync(join(root, '.changeset', 'config.json'), configText);
    for (const [name, text] of Object.entries(changesets)) writeFileSync(join(root, '.changeset', name), text);
  }
  return root;
}

describe('check-changesets', () => {
  it('accepts a valid changeset and config', () => {
    expect(checkChangesets(workspace())).toEqual([]);
  });

  it('accepts CRLF line endings', () => {
    expect(checkChangesets(workspace({ changesets: { '0001-tokens.md': valid.replace(/\n/g, '\r\n') } }))).toEqual([]);
  });

  it('skips README.md', () => {
    expect(checkChangesets(workspace({ changesets: { '0001-tokens.md': valid, 'README.md': 'no front matter here' } }))).toEqual([]);
  });

  it('rejects an unknown package, naming the file', () => {
    const problems = checkChangesets(workspace({ changesets: { 'a.md': '---\n"@scope/nope": minor\n---\n\nx\n' } }));
    expect(problems).toEqual(['.changeset/a.md: "@scope/nope" is not a workspace package']);
  });

  it('rejects a package that is in the ignore list', () => {
    const problems = checkChangesets(workspace({ changesets: { 'a.md': '---\n"spike-a": patch\n---\n\nx\n' } }));
    expect(problems.join('\n')).toMatch(/\.changeset\/a\.md: "spike-a" is in the config "ignore" list/);
  });

  it('rejects a bad bump type', () => {
    for (const bump of ['minorr', 'Minor', 'prerelease', '1']) {
      const problems = checkChangesets(workspace({ changesets: { 'a.md': `---\n"@scope/tokens": ${bump}\n---\n\nx\n` } }));
      expect(problems.join('\n'), bump).toMatch(/\.changeset\/a\.md: the bump of "@scope\/tokens" must be exactly major, minor or patch/);
    }
  });

  it('rejects an empty summary', () => {
    const problems = checkChangesets(workspace({ changesets: { 'a.md': '---\n"@scope/tokens": minor\n---\n\n  \n' } }));
    expect(problems).toEqual(['.changeset/a.md: the summary is empty']);
  });

  it('rejects malformed front matter', () => {
    const texts = [
      'no front matter\n',
      '---\n"@scope/tokens": minor\n\nnever closed\n',
      '---\n[: bad\n---\n\nx\n',
      '---\n- a\n---\n\nx\n',
      '---\n---\n\nx\n',
      '---\n"@scope/tokens": minor\n"@scope/tokens": patch\n---\n\nx\n',
    ];
    for (const text of texts) {
      const problems = checkChangesets(workspace({ changesets: { 'a.md': text } }));
      expect(problems.length, JSON.stringify(text)).toBeGreaterThan(0);
      expect(problems.every((p) => p.startsWith('.changeset/a.md: ')), JSON.stringify(text)).toBe(true);
    }
  });

  it('rejects a malformed config', () => {
    const texts = [
      '{ not json',
      '[]',
      '{}',
      JSON.stringify({ ...config, access: 'private' }),
      JSON.stringify({ ...config, baseBranch: 3 }),
      JSON.stringify({ ...config, ignore: 'spike-a' }),
      JSON.stringify({ ...config, ignore: ['nope'] }),
    ];
    for (const configText of texts) {
      const problems = checkChangesets(workspace({ configText }));
      expect(problems.length, configText).toBeGreaterThan(0);
      expect(problems.every((p) => p.startsWith('.changeset/config.json: ')), configText).toBe(true);
    }
  });

  it('rejects a missing config file', () => {
    expect(checkChangesets(workspace({ configText: null }))).toEqual(['.changeset/config.json: missing']);
  });

  it('rejects a missing .changeset directory', () => {
    expect(checkChangesets(workspace({ withDir: false }))).toEqual(['.changeset: directory missing']);
  });

  it('accepts the real repository', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    expect(checkChangesets(root)).toEqual([]);
  });
});
