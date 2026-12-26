// checkRulesFrozen em repositorio git temporario e isolado (nao usa o historico real).
import { afterEach, describe, expect, it } from 'vitest';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanEnv, commit, git, makeRepo, removeDir } from '../../scripts/test-helpers.mjs';
import { ADR_PATH, checkRulesFrozen, extractRulesSection } from './check-rules-frozen.mjs';

const adr = (rules, tail = '') =>
  `# ADR 0001\n\n## Versões fixadas\n\nx\n\n## Regras pré-registradas\n\n${rules}\n${tail}`;

const dirs = [];
afterEach(() => {
  while (dirs.length) removeDir(dirs.pop());
});

function repo() {
  const d = makeRepo();
  dirs.push(d);
  return d;
}

const opts = (cwd) => ({ cwd, env: cleanEnv() });

describe('extractRulesSection', () => {
  it('returns the section up to the next level-2 heading', () => {
    const text = adr('N = 5\n\n### Sub\n\ny', '\n## Outra\n\nz\n');
    expect(extractRulesSection(text)).toBe('## Regras pré-registradas\n\nN = 5\n\n### Sub\n\ny\n');
  });

  it('drops only trailing blank lines and keeps trailing spaces of the last content line', () => {
    expect(extractRulesSection(adr('N = 5\n\n\n'))).toBe('## Regras pré-registradas\n\nN = 5\n');
    expect(extractRulesSection(adr('N = 5  \n'))).toBe('## Regras pré-registradas\n\nN = 5  \n');
  });

  it('returns null when the section is absent', () => {
    expect(extractRulesSection('# ADR\n\n## Outra\n')).toBeNull();
  });
});

describe('checkRulesFrozen', () => {
  it('ancestor and unchanged when later commits touch only other sections', () => {
    const d = repo();
    const rules = commit(d, { files: { [ADR_PATH]: adr('N = 5\n') } });
    const head = commit(d, { files: { [ADR_PATH]: adr('N = 5\n', '\n## Resultado\n\nnúmeros\n') } });
    expect(checkRulesFrozen(rules, head, opts(d))).toEqual({ ancestor: true, sectionUnchanged: true });
  });

  it('detects a change in the rules section', () => {
    const d = repo();
    const rules = commit(d, { files: { [ADR_PATH]: adr('N = 5\n') } });
    const head = commit(d, { files: { [ADR_PATH]: adr('N = 7\n') } });
    expect(checkRulesFrozen(rules, head, opts(d))).toEqual({ ancestor: true, sectionUnchanged: false });
  });

  it('detects a head that does not descend from the rules commit', () => {
    const d = repo();
    const base = commit(d, { files: { 'a.txt': 'a\n' } });
    git(d, ['checkout', '-q', '-b', 'side', base]);
    // mensagens distintas: com o mesmo conteudo, pai e segundo, os dois commits teriam o mesmo SHA
    const side = commit(d, { files: { [ADR_PATH]: adr('N = 5\n') }, message: 'side' });
    git(d, ['checkout', '-q', 'main']);
    const rules = commit(d, { files: { [ADR_PATH]: adr('N = 5\n') }, message: 'rules' });
    expect(rules).not.toBe(side);
    expect(checkRulesFrozen(rules, side, opts(d))).toEqual({ ancestor: false, sectionUnchanged: true });
  });

  it('treats a removed section or file as changed', () => {
    const d = repo();
    const rules = commit(d, { files: { [ADR_PATH]: adr('N = 5\n') } });
    const head = commit(d, { files: { [ADR_PATH]: '# ADR 0001\n' } });
    expect(checkRulesFrozen(rules, head, opts(d)).sectionUnchanged).toBe(false);
    git(d, ['rm', '-q', ADR_PATH]);
    git(d, ['commit', '-q', '--no-verify', '-m', 'rm']);
    const gone = git(d, ['rev-parse', 'HEAD']).trim();
    expect(checkRulesFrozen(rules, gone, opts(d)).sectionUnchanged).toBe(false);
  });

  it('detects a whitespace change on the last content line of the section', () => {
    const d = repo();
    const rules = commit(d, { files: { [ADR_PATH]: adr('N = 5\n') }, message: 'rules' });
    const head = commit(d, { files: { [ADR_PATH]: adr('N = 5 \n') }, message: 'ws' });
    expect(checkRulesFrozen(rules, head, opts(d)).sectionUnchanged).toBe(false);
  });

  it('throws a clear Error when git cannot start (invalid cwd)', () => {
    const missing = join(tmpdir(), 'badgerds-missing-dir-for-test');
    /** @type {any} */
    let err;
    try {
      checkRulesFrozen('HEAD', 'HEAD', { cwd: missing, env: cleanEnv() });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(TypeError);
    expect(String(err.message)).toMatch(/could not run git/);
  });

  it('throws on an unknown revision', () => {
    const d = repo();
    const rules = commit(d, { files: { [ADR_PATH]: adr('N = 5\n') } });
    expect(() => checkRulesFrozen(rules, 'f'.repeat(40), opts(d))).toThrow(/merge-base/);
  });
});
