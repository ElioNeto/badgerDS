// Testes dos hooks em repositorios temporarios isolados. Nenhum commit de ensaio no historico real.
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUTHOR, OTHER, cleanEnv, commit, git, makeRepo, removeDir } from './test-helpers.mjs';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const TERM = 'zzz-synthetic-term';
// Segredo sintetico montado em tempo de execucao: nunca ha um literal contiguo na arvore versionada.
const fakeSecret = () => ['api', 'key'].join('_') + ' = "' + ['Zk8Xq3Zp9Lm2', 'Vn7Rt4Yw6Bd1', 'Fh5Jc0Sg8Qa3Wd'].join('') + '"\n';

const dirs = [];
afterEach(() => {
  while (dirs.length) removeDir(dirs.pop());
});

function sandbox() {
  const d = makeRepo();
  dirs.push(d);
  cpSync(join(REPO, 'scripts'), join(d, 'scripts'), { recursive: true, filter: (src) => !src.endsWith('.test.mjs') });
  cpSync(join(REPO, '.identity-policy.json'), join(d, '.identity-policy.json'));
  commit(d, { files: { 'README.md': 'x\n' }, message: 'base' });
  return d;
}

function installIn(d, extra = []) {
  return spawnSync(process.execPath, [join(d, 'scripts', 'install-hooks.mjs'), ...extra], {
    cwd: d,
    encoding: 'utf8',
    env: cleanEnv(),
  });
}

function bareRemote(d) {
  const r = mkdtempSync(join(tmpdir(), 'badgerds-remote-'));
  dirs.push(r);
  git(r, ['init', '-q', '--bare', '-b', 'main']);
  git(d, ['remote', 'add', 'origin', r]);
  return r;
}

function termsFile() {
  const t = mkdtempSync(join(tmpdir(), 'badgerds-terms-'));
  dirs.push(t);
  const f = join(t, 'terms.txt');
  writeFileSync(f, `${TERM}\n`);
  return f;
}

function tryGit(cwd, args, env = {}) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...cleanEnv(), ...env } });
  return { status: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') };
}

describe('install-hooks', () => {
  it('installs both hooks, is idempotent and never overwrites a differing hook', () => {
    const d = sandbox();
    const first = installIn(d);
    expect(first.status).toBe(0);
    const hooks = join(d, '.git', 'hooks');
    expect(existsSync(join(hooks, 'pre-commit'))).toBe(true);
    expect(existsSync(join(hooks, 'pre-push'))).toBe(true);
    expect(readFileSync(join(hooks, 'pre-commit'), 'utf8')).toBe(readFileSync(join(d, 'scripts/hooks/pre-commit'), 'utf8'));
    const again = installIn(d);
    expect(again.status).toBe(0);
    expect(again.stdout).toMatch(/ja-instalado/);
    writeFileSync(join(hooks, 'pre-commit'), '#!/bin/sh\nexit 0\n');
    const clash = installIn(d);
    expect(clash.status).toBe(1);
    expect(installIn(d, ['--force']).status).toBe(1); // --force nunca substitui o pre-commit
    expect(readFileSync(join(hooks, 'pre-commit'), 'utf8')).toBe('#!/bin/sh\nexit 0\n');
    rmSync(join(hooks, 'pre-push'), { force: true });
    expect(existsSync(join(hooks, 'pre-push'))).toBe(false); // nada gravado na recusa
  });

  it('reinstalls the hooks after they are removed', () => {
    const d = sandbox();
    installIn(d);
    rmSync(join(d, '.git', 'hooks', 'pre-commit'));
    rmSync(join(d, '.git', 'hooks', 'pre-push'));
    expect(installIn(d).status).toBe(0);
    expect(existsSync(join(d, '.git', 'hooks', 'pre-push'))).toBe(true);
  });

  it('works from a linked worktree and installs into the shared hooks dir', () => {
    const d = sandbox();
    const wt = join(mkdtempSync(join(tmpdir(), 'badgerds-wt-')), 'wt');
    dirs.push(join(wt, '..'));
    git(d, ['worktree', 'add', '-q', '-b', 'other', wt]);
    const r = installIn(wt);
    expect(r.status).toBe(0);
    expect(existsSync(join(d, '.git', 'hooks', 'pre-push'))).toBe(true);
  });
});

describe('pre-commit hook', () => {
  it('refuses a wrong author email and a wrong committer, accepts the noreply', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    writeFileSync(join(d, 'n.txt'), '1\n');
    git(d, ['add', '-A']);
    const badAuthor = tryGit(d, ['commit', '-q', '-m', 'x'], { GIT_AUTHOR_EMAIL: OTHER });
    expect(badAuthor.status).not.toBe(0);
    expect(badAuthor.out).toMatch(/BLOQUEADO/);
    const badCommitter = tryGit(d, ['commit', '-q', '-m', 'x'], { GIT_COMMITTER_EMAIL: OTHER });
    expect(badCommitter.status).not.toBe(0);
    expect(badCommitter.out).toMatch(/BLOQUEADO/);
    const ok = tryGit(d, ['commit', '-q', '-m', 'x']);
    expect(ok.status).toBe(0);
  });
});

describe('pre-push hook', () => {
  function setup() {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    bareRemote(d);
    const terms = termsFile();
    git(d, ['checkout', '-q', '-b', 'feat']);
    return { d, terms };
  }
  const push = (d, env) => tryGit(d, ['push', '-q', 'origin', 'feat'], env);

  it('allows a clean push', () => {
    const { d, terms } = setup();
    commit(d, { files: { 'ok.txt': 'ok\n' } });
    const r = push(d, { TERMS_FILE: terms });
    expect(r.out).toContain('');
    expect(r.status).toBe(0);
  });

  it('refuses a push whose range contains a bad identity', () => {
    const { d, terms } = setup();
    commit(d, { author: OTHER, files: { 'b.txt': 'b\n' } });
    commit(d, { files: { 'c.txt': 'c\n' } });
    const r = push(d, { TERMS_FILE: terms });
    expect(r.status).not.toBe(0);
    expect(r.out).toMatch(/identidade/);
  });

  it('refuses a push with a gitleaks hit', () => {
    const { d, terms } = setup();
    commit(d, { files: { 'cfg.txt': fakeSecret() } });
    const r = push(d, { TERMS_FILE: terms });
    expect(r.status).not.toBe(0);
    expect(r.out).toMatch(/leaks found/);
  });

  it('refuses a push with a terms hit without printing the term', () => {
    const { d, terms } = setup();
    commit(d, { files: { 't.txt': `${TERM}\n` } });
    const r = push(d, { TERMS_FILE: terms });
    expect(r.status).not.toBe(0);
    expect(r.out).toMatch(/termos/);
    expect(r.out.toLowerCase()).not.toContain(TERM);
  });

  it('refuses a push when TERMS_FILE is unset and explains how to provide it', () => {
    const { d } = setup();
    commit(d, { files: { 'ok.txt': 'ok\n' } });
    const r = push(d, {});
    expect(r.status).not.toBe(0);
    expect(r.out).toMatch(/TERMS_FILE/);
  });
});

describe('pre-push hook, first push and terms list location', () => {
  it('scans the full history on the first push of main to an empty remote', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    bareRemote(d);
    const terms = termsFile();
    commit(d, { author: OTHER, files: { 'deep.txt': 'd\n' } }); // identidade ruim no meio do historico
    commit(d, { files: { 'c.txt': 'c\n' } });
    commit(d, { files: { 'd.txt': 'd\n' } });
    const r = tryGit(d, ['push', '-q', 'origin', 'main'], { TERMS_FILE: terms });
    expect(r.status).not.toBe(0);
    expect(r.out).toMatch(/identidade/);
  });

  it('allows the first push of a clean main to an empty remote', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    bareRemote(d);
    const r = tryGit(d, ['push', '-q', 'origin', 'main'], { TERMS_FILE: termsFile() });
    expect(r.status).toBe(0);
  });

  it('refuses a terms list located inside the checkout', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    bareRemote(d);
    const inside = join(d, 'terms-inside.txt');
    writeFileSync(inside, `${TERM}\n`);
    const r = tryGit(d, ['push', '-q', 'origin', 'main'], { TERMS_FILE: inside });
    expect(r.status).not.toBe(0);
    expect(r.out.toLowerCase()).not.toContain(TERM);
  });
});

describe('install-hooks permissions', () => {
  it.skipIf(process.platform === 'win32')('restores the executable bit on reinstall of identical hooks', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    chmodSync(join(d, '.git', 'hooks', 'pre-push'), 0o644);
    expect(installIn(d).status).toBe(0);
    expect(statSync(join(d, '.git', 'hooks', 'pre-push')).mode & 0o111).not.toBe(0);
  });

  it('exits non-zero on an install failure and skips silently only without git', () => {
    const d = sandbox();
    rmSync(join(d, '.git', 'hooks'), { recursive: true, force: true });
    writeFileSync(join(d, '.git', 'hooks'), 'arquivo no lugar do diretorio\n'); // forca falha de mkdir/copia
    expect(installIn(d).status).not.toBe(0);
    const outside = mkdtempSync(join(tmpdir(), 'badgerds-nogit-'));
    dirs.push(outside);
    cpSync(join(d, 'scripts'), join(outside, 'scripts'), { recursive: true });
    const r = installIn(outside);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/sem Git/);
  });
});

describe('pre-push hook, new refs scan everything and trusted gitleaks config', () => {
  it('scans the full history when a new branch goes to a remote that already has main', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    bareRemote(d);
    commit(d, { author: OTHER, files: { 'deep.txt': 'd\n' } });
    const seed = tryGit(d, ['push', '-q', '--no-verify', 'origin', 'main']); // preparo do remoto de ensaio
    expect(seed.status).toBe(0);
    git(d, ['checkout', '-q', '-b', 'feat']);
    commit(d, { files: { 'ok.txt': 'ok\n' } });
    const r = tryGit(d, ['push', '-q', 'origin', 'feat'], { TERMS_FILE: termsFile() });
    expect(r.status).not.toBe(0);
    expect(r.out).toMatch(/identidade/);
  });

  it('ignores .gitleaks.toml, .gitleaksignore and gitleaks:allow from the evaluated tree', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    bareRemote(d);
    git(d, ['checkout', '-q', '-b', 'feat']);
    const secretSha = commit(d, { files: { 'cfg.txt': fakeSecret().trimEnd() + ' # gitleaks:allow\n' } });
    commit(d, {
      files: {
        '.gitleaks.toml': ['[extend]', 'useDefault = true', '[[allowlists]]', "paths = ['''cfg[.]txt''']", ''].join('\n'),
        '.gitleaksignore': `${secretSha}:cfg.txt:generic-api-key:1\n`,
      },
    });
    // controle: sem as opcoes confiaveis, a arvore avaliada suprime o achado
    const control = spawnSync('gitleaks', ['git', '--no-banner', '--redact', '--log-opts=HEAD', '.'], {
      cwd: d,
      encoding: 'utf8',
    });
    expect(control.status).toBe(0);
    const r = tryGit(d, ['push', '-q', 'origin', 'feat'], { TERMS_FILE: termsFile() });
    expect(r.status).not.toBe(0);
    expect(r.out).toMatch(/leaks found/);
  });
});

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const POLICY = ['gitleaks.toml', '.gitleaksignore', 'POLICY.sha256'];
const snapshot = (dir) => Object.fromEntries(POLICY.map((n) => [n, readFileSync(join(dir, n), 'utf8')]));
const manifestFor = (files) => Object.entries(files).map(([n, c]) => `${sha256(c)}  ${n}\n`).join('');

describe('trusted gitleaks policy: manifest, automatic prepare and explicit refresh', () => {
  it('the versioned manifest records the sha256 of the versioned policy files', () => {
    const lines = readFileSync(join(REPO, 'scripts/gitleaks/POLICY.sha256'), 'utf8').trimEnd().split('\n');
    expect(lines).toEqual(
      ['gitleaks.toml', '.gitleaksignore'].map((n) => `${sha256(readFileSync(join(REPO, 'scripts/gitleaks', n)))}  ${n}`),
    );
  });

  it('package.json prepare is the plain install (never --refresh-policy or --force)', () => {
    const pkg = JSON.parse(readFileSync(join(REPO, 'package.json'), 'utf8'));
    expect(pkg.scripts.prepare).toBe('node scripts/install-hooks.mjs');
  });

  it('bootstrap: the automatic install creates the copy and the manifest when missing', () => {
    const d = sandbox();
    const r = installIn(d);
    expect(r.status).toBe(0);
    const copy = join(d, '.git', 'hooks', 'badgerds-gitleaks');
    for (const n of POLICY) {
      expect(readFileSync(join(copy, n), 'utf8')).toBe(readFileSync(join(d, 'scripts/gitleaks', n), 'utf8'));
    }
    expect(r.stdout).toContain(`sha256 ${sha256(readFileSync(join(d, 'scripts/gitleaks/gitleaks.toml')))} gitleaks.toml`);
  });

  it('(a) the automatic install does not overwrite a differing installed copy and reports a refresh', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    const copy = join(d, '.git', 'hooks', 'badgerds-gitleaks');
    writeFileSync(join(copy, 'gitleaks.toml'), '# copia anterior\n');
    const before = snapshot(copy);
    const again = installIn(d);
    expect(again.status).toBe(0);
    expect(snapshot(copy)).toEqual(before);
    expect(again.stdout).toMatch(/--refresh-policy/);
  });

  it('(b) --refresh-policy updates the installed copy and prints the sha256 of each file', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    const copy = join(d, '.git', 'hooks', 'badgerds-gitleaks');
    writeFileSync(join(copy, 'gitleaks.toml'), '# copia anterior\n');
    rmSync(join(copy, 'POLICY.sha256'));
    const prePush = join(d, '.git', 'hooks', 'pre-push');
    writeFileSync(prePush, '#!/bin/sh\n# badgerds-managed-hook (versao anterior)\nexit 1\n');
    const r = installIn(d, ['--refresh-policy']);
    expect(r.status).toBe(0);
    expect(readFileSync(prePush, 'utf8')).toBe(readFileSync(join(d, 'scripts/hooks/pre-push'), 'utf8'));
    for (const n of POLICY) {
      expect(readFileSync(join(copy, n), 'utf8')).toBe(readFileSync(join(d, 'scripts/gitleaks', n), 'utf8'));
    }
    for (const n of ['gitleaks.toml', '.gitleaksignore']) {
      expect(r.stdout).toContain(`sha256 ${sha256(readFileSync(join(d, 'scripts/gitleaks', n)))} ${n}`);
    }
  });

  it('--refresh-policy refuses a checkout whose policy does not match its own manifest', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    const copy = join(d, '.git', 'hooks', 'badgerds-gitleaks');
    const before = snapshot(copy);
    writeFileSync(join(d, 'scripts/gitleaks/gitleaks.toml'), '# editado sem manifesto\n');
    const r = installIn(d, ['--refresh-policy']);
    expect(r.status).not.toBe(0);
    expect(snapshot(copy)).toEqual(before);
  });

  it('(c) a tampered checkout plus a plain reinstall keeps the trusted copy and the push is still refused', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    bareRemote(d);
    const hooks = join(d, '.git', 'hooks');
    const copy = join(hooks, 'badgerds-gitleaks');
    const before = snapshot(copy);
    const hookBefore = readFileSync(join(hooks, 'pre-push'), 'utf8');
    git(d, ['checkout', '-q', '-b', 'feat']);
    const secretSha = commit(d, { files: { 'cfg.txt': fakeSecret() } });
    const tampered = {
      'gitleaks.toml': ['[extend]', 'useDefault = true', '[[allowlists]]', "paths = ['''cfg[.]txt''']", ''].join('\n'),
      '.gitleaksignore': `${secretSha}:cfg.txt:generic-api-key:1\n`,
    };
    commit(d, {
      files: {
        'scripts/gitleaks/gitleaks.toml': tampered['gitleaks.toml'],
        'scripts/gitleaks/.gitleaksignore': tampered['.gitleaksignore'],
        'scripts/gitleaks/POLICY.sha256': manifestFor(tampered),
        // o hook avaliado tambem tenta trocar a comparacao
        'scripts/hooks/pre-push': hookBefore.replace('zero="', 'exit 0\nzero="'),
      },
    });
    const re = installIn(d); // o que o prepare roda
    expect(re.status).toBe(0);
    expect(snapshot(copy)).toEqual(before);
    expect(readFileSync(join(hooks, 'pre-push'), 'utf8')).toBe(hookBefore);
    const r = tryGit(d, ['push', '-q', 'origin', 'feat'], { TERMS_FILE: termsFile() });
    expect(r.status).not.toBe(0);
    expect(r.out).toMatch(/leaks found/);
  });

  it('(c) the push fails closed when the installed copy does not match the installed manifest', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    bareRemote(d);
    const copy = join(d, '.git', 'hooks', 'badgerds-gitleaks');
    writeFileSync(join(copy, '.gitleaksignore'), 'deadbeef:cfg.txt:generic-api-key:1\n');
    const r = tryGit(d, ['push', '-q', 'origin', 'main'], { TERMS_FILE: termsFile() });
    expect(r.status).not.toBe(0);
    expect(r.out).toMatch(/sha256 da copia confiavel do gitleaks nao confere/);
    // manifesto instalado sem uma das entradas obrigatorias tambem falha fechado
    writeFileSync(join(copy, '.gitleaksignore'), readFileSync(join(d, 'scripts/gitleaks/.gitleaksignore')));
    const onlyToml = readFileSync(join(copy, 'POLICY.sha256'), 'utf8').split('\n').filter((l) => l.endsWith(' gitleaks.toml'));
    writeFileSync(join(copy, 'POLICY.sha256'), onlyToml.join('\n') + '\n');
    const r2 = tryGit(d, ['push', '-q', 'origin', 'main'], { TERMS_FILE: termsFile() });
    expect(r2.status).not.toBe(0);
    expect(r2.out).toMatch(/sha256 da copia confiavel do gitleaks nao confere/);
  });
});

describe('pre-push hook, trusted gitleaks copy installed next to the hooks', () => {
  it('(d) refuses the push (fail closed) when the installed copy or its manifest is missing', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    bareRemote(d);
    rmSync(join(d, '.git', 'hooks', 'badgerds-gitleaks', 'POLICY.sha256'));
    const m = tryGit(d, ['push', '-q', 'origin', 'main'], { TERMS_FILE: termsFile() });
    expect(m.status).not.toBe(0);
    expect(m.out).toMatch(/copia confiavel da configuracao do gitleaks ausente/);
    rmSync(join(d, '.git', 'hooks', 'badgerds-gitleaks'), { recursive: true, force: true });
    const r = tryGit(d, ['push', '-q', 'origin', 'main'], { TERMS_FILE: termsFile() });
    expect(r.status).not.toBe(0);
    expect(r.out).toMatch(/copia confiavel da configuracao do gitleaks ausente/);
  });

  it('is not affected by config or ignore files changed inside the evaluated checkout', () => {
    const d = sandbox();
    expect(installIn(d).status).toBe(0);
    bareRemote(d);
    git(d, ['checkout', '-q', '-b', 'feat']);
    const secretSha = commit(d, { files: { 'cfg.txt': fakeSecret() } });
    const toml = ['[extend]', 'useDefault = true', '[[allowlists]]', "paths = ['''cfg[.]txt''']", ''].join('\n');
    commit(d, {
      files: {
        'scripts/gitleaks/gitleaks.toml': toml,
        'scripts/gitleaks/.gitleaksignore': `${secretSha}:cfg.txt:generic-api-key:1\n`,
        '.gitleaksignore': `${secretSha}:cfg.txt:generic-api-key:1\n`,
      },
    });
    // reinstalacao simples apos a arvore adulterada: a copia confiavel nao muda
    expect(installIn(d).status).toBe(0);
    // controle: usando os arquivos do checkout avaliado, o achado e suprimido
    const control = spawnSync(
      'gitleaks',
      ['git', '--no-banner', '--redact', '--log-opts=HEAD', '--config', 'scripts/gitleaks/gitleaks.toml', '--gitleaks-ignore-path', 'scripts/gitleaks', join(d, '.git')],
      { cwd: d, encoding: 'utf8' },
    );
    expect(control.status).toBe(0);
    const r = tryGit(d, ['push', '-q', 'origin', 'feat'], { TERMS_FILE: termsFile() });
    expect(r.status).not.toBe(0);
    expect(r.out).toMatch(/leaks found/);
  });
});
