import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { checkChangesets, parseChangeset } from './check-changesets.mjs';

/** @type {string[]} */
const dirs = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const TOKENS = '@scope/tokens';
const options = { versioned: TOKENS };
const config = { access: 'restricted', baseBranch: 'main', ignore: ['spike-a', 'spike-b'] };
const valid = '---\n"@scope/tokens": minor\n---\n\nInitial package.\n';
const workspaceYaml = 'packages:\n  - "packages/*"\n  - "spike/a"\n  - \'spike/b\'\n';

/** Can this platform create links here? Only the creation step is skipped on failure, and it says so loudly. @param {'file' | 'junction'} type */
const canCreate = (type) => {
  const probe = mkdtempSync(join(tmpdir(), 'check-changesets-probe-'));
  try {
    writeFileSync(join(probe, 'target'), 'x');
    mkdirSync(join(probe, 'targetdir'));
    if (type === 'file') symlinkSync(join(probe, 'target'), join(probe, 'link'), 'file');
    else symlinkSync(join(probe, 'targetdir'), join(probe, 'link'), 'junction');
    return true;
  } catch (error) {
    console.warn(`SKIPPING the ${type} link tests: this platform cannot create them here (${/** @type {NodeJS.ErrnoException} */ (error).code})`);
    return false;
  } finally {
    rmSync(probe, { recursive: true, force: true });
  }
};
const canLink = canCreate('file');
const canJunction = canCreate('junction');

/** A temporary workspace: packages/tokens (@scope/tokens), spike/a (spike-a), spike/b (spike-b).
 * @param {{ changesets?: Record<string, string>; configText?: string | null; withDir?: boolean; yaml?: string }} [fixture]
 *   changesets: file name to content (may be empty); configText null: no config.json; withDir false: no .changeset directory
 * @returns {string} the root of the workspace
 */
function workspace({ changesets = { '0001-tokens.md': valid }, configText = JSON.stringify(config), withDir = true, yaml = workspaceYaml } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'check-changesets-'));
  dirs.push(root);
  writeFileSync(join(root, 'pnpm-workspace.yaml'), yaml);
  for (const [dir, name] of [['packages/tokens', TOKENS], ['spike/a', 'spike-a'], ['spike/b', 'spike-b']]) {
    mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, dir, 'package.json'), JSON.stringify({ name }));
  }
  if (withDir) {
    mkdirSync(join(root, '.changeset'));
    if (configText !== null) writeFileSync(join(root, '.changeset', 'config.json'), configText);
    for (const [name, text] of Object.entries(changesets)) writeFileSync(join(root, '.changeset', name), text);
  }
  return root;
}

/** @param {string} root */
const check = (root) => checkChangesets(root, options);
/** @param {string} text */
const one = (text) => check(workspace({ changesets: { 'a.md': text } }));

describe('check-changesets: changeset files', () => {
  it('accepts a valid changeset and config', () => {
    expect(check(workspace())).toEqual([]);
  });

  it('accepts CRLF line endings', () => {
    expect(check(workspace({ changesets: { '0001-tokens.md': valid.replace(/\n/g, '\r\n') } }))).toEqual([]);
  });

  it('skips README.md and accepts zero changesets', () => {
    expect(check(workspace({ changesets: { '0001-tokens.md': valid, 'README.md': 'no front matter here' } }))).toEqual([]);
    expect(check(workspace({ changesets: {} }))).toEqual([]);
  });

  it('rejects an unknown package, naming the file', () => {
    expect(one('---\n"@scope/nope": minor\n---\n\nx\n')).toEqual(['.changeset/a.md: "@scope/nope" is not a workspace package']);
  });

  it('rejects a package that is in the ignore list', () => {
    expect(one('---\n"spike-a": patch\n---\n\nx\n').join('\n')).toMatch(/\.changeset\/a\.md: "spike-a" is listed in the config "ignore"/);
  });

  it('rejects a bad bump type', () => {
    for (const bump of ['minorr', 'Minor', 'prerelease', '1', '"minor"']) {
      const problems = one(`---\n"@scope/tokens": ${bump}\n---\n\nx\n`);
      expect(problems.join('\n'), bump).toMatch(/^\.changeset\/a\.md: line 2: expected/);
    }
  });

  it('rejects an empty summary', () => {
    expect(one('---\n"@scope/tokens": minor\n---\n\n  \n')).toEqual(['.changeset/a.md: the summary is empty']);
  });

  it('rejects everything outside the line grammar, naming the file and the line', () => {
    const cases = {
      'no front matter': 'no front matter\n',
      'missing closing delimiter, --- inside the body': '---\n"@scope/tokens": minor\n\nsummary\n---\nmore\n',
      'missing closing delimiter': '---\n"@scope/tokens": minor\n',
      'inline closer': '---\n"@scope/tokens": minor\n--- text\nsummary\n',
      'tagged scalar': '---\n"@scope/tokens": !!str minor\n---\n\nx\n',
      'anchor': '---\n"@scope/tokens": &a minor\n---\n\nx\n',
      'alias': '---\n"@scope/tokens": *a\n---\n\nx\n',
      'flow mapping': '---\n{"@scope/tokens": minor}\n---\n\nx\n',
      'comment': '---\n# note\n"@scope/tokens": minor\n---\n\nx\n',
      'trailing space': '---\n"@scope/tokens": minor \n---\n\nx\n',
      'unquoted key': '---\n@scope/tokens: minor\n---\n\nx\n',
      'single quotes': "---\n'@scope/tokens': minor\n---\n\nx\n",
      'two spaces': '---\n"@scope/tokens":  minor\n---\n\nx\n',
      'tab': '---\n"@scope/tokens":\tminor\n---\n\nx\n',
      'duplicate key': '---\n"@scope/tokens": minor\n"@scope/tokens": patch\n---\n\nx\n',
      'multi-document': '---\n"@scope/tokens": minor\n---\n\nx\n---\n"@scope/tokens": patch\n---\n\ny\n',
      'BOM': '﻿---\n"@scope/tokens": minor\n---\n\nx\n',
      'CR only': '---\r"@scope/tokens": minor\r---\rx\r',
      'proto key': '---\n"__proto__": minor\n---\n\nx\n',
      'constructor key': '---\n"constructor": minor\n---\n\nx\n',
      'empty front matter': '---\n---\n\nx\n',
    };
    for (const [label, text] of Object.entries(cases)) {
      const problems = one(text);
      expect(problems.length, label).toBeGreaterThan(0);
      expect(problems.every((p) => p.startsWith('.changeset/a.md: ')), label).toBe(true);
    }
    expect(parseChangeset('---\n"@scope/tokens": minor\n"@scope/tokens": patch\n---\n\nx\n')).toEqual({ error: 'line 3: duplicate package "@scope/tokens"' });
    expect(parseChangeset('---\n"@scope/tokens": minor\n--- text\nx\n')).toMatchObject({ error: expect.stringContaining('line 3:') });
  });
});

describe('check-changesets: config', () => {
  it('rejects a malformed or non-conforming config', () => {
    const texts = [
      '{ not json',
      '[]',
      '{}',
      JSON.stringify({ ...config, access: 'public' }),
      JSON.stringify({ ...config, access: 'private' }),
      JSON.stringify({ ...config, baseBranch: 'develop' }),
      JSON.stringify({ ...config, baseBranch: 3 }),
      JSON.stringify({ ...config, ignore: 'spike-a' }),
      JSON.stringify({ ...config, ignore: ['spike-a'] }),
      JSON.stringify({ ...config, ignore: ['spike-a', 'spike-b', '@scope/tokens'] }),
      JSON.stringify({ ...config, ignore: ['spike-a', 'spike-b', 'nope'] }),
      JSON.stringify({ ...config, ignore: ['spike-a', 'spike-b', 'spike-b'] }),
      JSON.stringify({ ...config, surprise: true }),
    ];
    for (const configText of texts) {
      const problems = check(workspace({ configText }));
      expect(problems.length, configText).toBeGreaterThan(0);
      expect(problems.every((p) => p.startsWith('.changeset/config.json: ')), configText).toBe(true);
    }
  });

  it('a new workspace package fails until it is ignored or versioned on purpose', () => {
    const root = workspace();
    mkdirSync(join(root, 'packages', 'extra'));
    writeFileSync(join(root, 'packages', 'extra', 'package.json'), JSON.stringify({ name: 'extra' }));
    expect(check(root)).toEqual(['.changeset/config.json: "ignore" must list the workspace package "extra"']);
  });

  it('rejects a missing config file and a missing .changeset directory', () => {
    expect(check(workspace({ configText: null }))).toEqual(['.changeset/config.json: missing']);
    expect(check(workspace({ withDir: false }))).toEqual(['.changeset: directory missing']);
  });
});

describe('check-changesets: workspace patterns', () => {
  it('fails closed on a pattern it does not support', () => {
    for (const pattern of ['!spike/a', 'spike/**', 'spike/*/x', 'spike/{a,b}', '../x', '/abs', 'spike/a?']) {
      const problems = check(workspace({ yaml: `packages:\n  - "packages/*"\n  - "${pattern}"\n` }));
      expect(problems, pattern).toEqual([`pnpm-workspace.yaml: unsupported workspace pattern ${pattern}`]);
    }
  });

  it('fails on a list item it cannot read and on a missing list', () => {
    expect(check(workspace({ yaml: 'packages:\n  - { a: b }\n' }))[0]).toMatch(/^pnpm-workspace\.yaml:2: unsupported workspace entry/);
    expect(check(workspace({ yaml: 'other: 1\n' }))).toEqual(['pnpm-workspace.yaml: no "packages:" list']);
  });
});

describe('check-changesets: symlinks', () => {
  /** @param {string} target @param {string} path @param {'file' | 'junction'} type */
  const link = (target, path, type) => symlinkSync(target, path, type);

  it.skipIf(!canLink)('rejects a symlinked changeset file, config and manifest', () => {
    const root = workspace({ changesets: {} });
    writeFileSync(join(root, 'real.md'), valid);
    link(join(root, 'real.md'), join(root, '.changeset', 'a.md'), 'file');
    expect(check(root)).toEqual(['.changeset/a.md: is a symbolic link or junction, which is not accepted']);

    const root2 = workspace({ configText: null });
    writeFileSync(join(root2, 'real.json'), JSON.stringify(config));
    link(join(root2, 'real.json'), join(root2, '.changeset', 'config.json'), 'file');
    expect(check(root2)).toEqual(['.changeset/config.json: is a symbolic link or junction, which is not accepted']);

    const root3 = workspace();
    rmSync(join(root3, 'spike', 'a', 'package.json'));
    writeFileSync(join(root3, 'real-package.json'), JSON.stringify({ name: 'spike-a' }));
    link(join(root3, 'real-package.json'), join(root3, 'spike', 'a', 'package.json'), 'file');
    expect(check(root3)).toEqual(['spike/a/package.json: is a symbolic link or junction, which is not accepted']);
  });

  it.skipIf(!canJunction)('rejects a symlinked .changeset directory and a symlinked member directory', () => {
    const root = workspace({ withDir: false });
    mkdirSync(join(root, 'elsewhere'));
    link(join(root, 'elsewhere'), join(root, '.changeset'), 'junction');
    expect(check(root)).toEqual(['.changeset: is a symbolic link or junction, which is not accepted']);

    const root2 = workspace();
    rmSync(join(root2, 'spike', 'b'), { recursive: true });
    mkdirSync(join(root2, 'elsewhere'));
    writeFileSync(join(root2, 'elsewhere', 'package.json'), JSON.stringify({ name: 'spike-b' }));
    link(join(root2, 'elsewhere'), join(root2, 'spike', 'b'), 'junction');
    expect(check(root2)).toEqual(['spike/b: is a symbolic link or junction, which is not accepted']);
  });

  it.skipIf(!canLink)('turns a dangling symlink into a diagnostic, not an exception', () => {
    const root = workspace({ changesets: {} });
    link(join(root, 'does-not-exist'), join(root, '.changeset', 'a.md'), 'file');
    expect(check(root)).toEqual(['.changeset/a.md: is a symbolic link or junction, which is not accepted']);
  });
});

describe('check-changesets: command line', () => {
  it('prints "changesets: <message>" and exits 1 on a bad workspace, and exits 0 on a good one', () => {
    const script = join(dirname(fileURLToPath(import.meta.url)), 'check-changesets.mjs');
    const bad = spawnSync(process.execPath, [script, workspace({ yaml: 'other: 1\n' })], { encoding: 'utf8' });
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain('changesets: pnpm-workspace.yaml: no "packages:" list');
    const missing = spawnSync(process.execPath, [script, join(tmpdir(), 'check-changesets-does-not-exist')], { encoding: 'utf8' });
    expect(missing.status).toBe(1);
    expect(missing.stderr).toMatch(/^changesets: /);
  });
});

describe('check-changesets: the real repository', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');

  it('passes', () => {
    expect(checkChangesets(root)).toEqual([]);
  });

  // F1 gate: the initial tokens changeset must exist and name the tokens package with minor. Remove or update
  // these tests when the release phase consumes the changeset (the generic check accepts zero changesets).
  /** @param {string} dir @param {string} name @returns {[string, string][]} */
  const gate = (dir, name) => {
    const parsed = parseChangeset(readFileSync(join(dir, '.changeset', '0001-tokens.md'), 'utf8'));
    if ('error' in parsed) throw new Error(parsed.error);
    expect([...parsed.entries]).toEqual([[name, 'minor']]);
    return [...parsed.entries];
  };

  it('F1 gate: .changeset/0001-tokens.md names @teamcode/badgerds-tokens with minor', () => {
    expect(gate(root, '@teamcode/badgerds-tokens')).toHaveLength(1);
  });

  it('F1 gate: a workspace where the initial tokens changeset was deleted fails the gate', () => {
    expect(() => gate(workspace({ changesets: {} }), TOKENS)).toThrow(/ENOENT/);
    expect(() => gate(workspace({ changesets: { '0001-tokens.md': valid.replace('minor', 'patch') } }), TOKENS)).toThrow();
  });
});
