// Auxiliares de teste: repositorios git temporarios e isolados (os.tmpdir).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const AUTHOR = '18756830+ElioNeto@users.noreply.github.com';
export const WEB_FLOW = 'noreply@github.com';
export const RELEASE = '41898282+github-actions[bot]@users.noreply.github.com';
export const OTHER = 'x@example.com';

export const policy = {
  author: AUTHOR,
  committerAllowed: [AUTHOR, WEB_FLOW],
  releaseIdentity: {
    name: 'github-actions[bot]',
    email: RELEASE,
    pathsAllowed: ['package.json', 'packages/*/package.json', 'CHANGELOG.md', 'packages/*/CHANGELOG.md'],
  },
};

export const cleanEnv = () => {
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (k.startsWith('GIT_')) delete env[k];
  }
  env.GIT_CONFIG_GLOBAL = process.platform === 'win32' ? 'NUL' : '/dev/null';
  env.GIT_CONFIG_SYSTEM = process.platform === 'win32' ? 'NUL' : '/dev/null';
  delete env.TERMS_FILE;
  // GitHub Actions (and most CIs) export CI=true; install-hooks.mjs then skips the install on purpose.
  // The tests must see the same behavior on a developer machine and on a runner.
  delete env.CI;
  delete env.GITHUB_ACTIONS;
  return env;
};

export function git(cwd, args, extraEnv = {}) {
  return execFileSync('git', args, {
    cwd,
    env: { ...cleanEnv(), ...extraEnv },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

export function makeRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'badgerds-test-'));
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'core.autocrlf', 'false']);
  git(dir, ['config', 'user.name', 'Test']);
  git(dir, ['config', 'user.email', AUTHOR]);
  return dir;
}

export function removeDir(dir) {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
}

/**
 * Cria um commit com autor/committer informados; files: { caminho: conteudo }.
 * @param {string} dir
 * @param {{author?: string, committer?: string, files?: Record<string, string>, message?: string, hooks?: boolean}} [o]
 */
export function commit(
  dir,
  { author = AUTHOR, committer = AUTHOR, files = { 'a.txt': 'x\n' }, message = 'c', hooks = false } = {},
) {
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
  git(dir, ['add', '-A']);
  const args = ['commit', '-q', '-m', message];
  if (!hooks) args.push('--no-verify');
  git(dir, args, {
    GIT_AUTHOR_NAME: 'T',
    GIT_AUTHOR_EMAIL: author,
    GIT_COMMITTER_NAME: 'T',
    GIT_COMMITTER_EMAIL: committer,
  });
  return git(dir, ['rev-parse', 'HEAD']).trim();
}
