import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkCommits } from './check-identity.mjs';
import { AUTHOR, OTHER, RELEASE, WEB_FLOW, commit, makeRepo, policy, removeDir } from './test-helpers.mjs';

const repos = [];
const newRepo = () => {
  const d = makeRepo();
  repos.push(d);
  return d;
};
afterEach(() => {
  while (repos.length) removeDir(repos.pop());
});

describe('check-identity', () => {
  it('rejects author that is not the noreply', async () => {
    const d = newRepo();
    const sha = commit(d, { author: OTHER });
    const r = await checkCommits('HEAD', policy, { cwd: d });
    expect(r).toEqual([{ sha, ok: false, reason: 'author' }]);
  });

  it('rejects committer outside allowed list', async () => {
    const d = newRepo();
    const sha = commit(d, { committer: OTHER });
    const r = await checkCommits('HEAD', policy, { cwd: d });
    expect(r).toEqual([{ sha, ok: false, reason: 'committer' }]);
  });

  it('accepts GitHub web-flow committer when author is noreply', async () => {
    const d = newRepo();
    const sha = commit(d, { committer: WEB_FLOW });
    const r = await checkCommits('HEAD', policy, { cwd: d });
    expect(r).toEqual([{ sha, ok: true }]);
  });

  it('accepts release identity only on allowed paths', async () => {
    const d = newRepo();
    commit(d);
    const sha = commit(d, {
      author: AUTHOR,
      committer: RELEASE,
      files: { 'package.json': '{}\n', 'packages/tokens/CHANGELOG.md': '# c\n' },
    });
    const r = await checkCommits('HEAD~1..HEAD', policy, { cwd: d });
    expect(r).toEqual([{ sha, ok: true }]);
  });

  it('rejects release identity touching other paths', async () => {
    const d = newRepo();
    commit(d);
    const sha = commit(d, {
      author: AUTHOR,
      committer: RELEASE,
      files: { 'package.json': '{}\n', 'src/evil.js': 'x\n' },
    });
    const r = await checkCommits('HEAD~1..HEAD', policy, { cwd: d });
    expect(r).toEqual([{ sha, ok: false, reason: 'release-paths' }]);
  });

  it('rejects the release identity as author, even on allowed paths', async () => {
    const d = newRepo();
    commit(d);
    const sha = commit(d, { author: RELEASE, committer: RELEASE, files: { 'package.json': '{}\n' } });
    const r = await checkCommits('HEAD~1..HEAD', policy, { cwd: d });
    expect(r).toEqual([{ sha, ok: false, reason: 'author' }]);
  });

  it('inspects every commit in the range, not only the tip', async () => {
    const d = newRepo();
    commit(d);
    const bad = commit(d, { author: OTHER, files: { 'b.txt': 'b\n' } });
    const tip = commit(d, { files: { 'c.txt': 'c\n' } });
    const r = await checkCommits('HEAD~2..HEAD', policy, { cwd: d });
    expect(r).toHaveLength(2);
    expect(r.find((x) => x.sha === bad)).toEqual({ sha: bad, ok: false, reason: 'author' });
    expect(r.find((x) => x.sha === tip)).toEqual({ sha: tip, ok: true });
  });

  it('output contains no email address', async () => {
    const d = newRepo();
    commit(d, { author: OTHER, committer: OTHER });
    const r = await checkCommits('HEAD', policy, { cwd: d });
    expect(JSON.stringify(r)).not.toMatch(/@/);
    const cli = fileURLToPath(new URL('./check-identity.mjs', import.meta.url));
    const policyPath = fileURLToPath(new URL('../.identity-policy.json', import.meta.url));
    const p = spawnSync(process.execPath, [cli, 'HEAD'], {
      cwd: d,
      encoding: 'utf8',
      env: { ...process.env, IDENTITY_POLICY: policyPath },
    });
    expect(p.status).toBe(1);
    expect(p.stdout + p.stderr).not.toMatch(/@/);
  });
});
