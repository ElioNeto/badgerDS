// Guarda de identidade: valida autor e committer de cada commit de um intervalo,
// sobre os objetos reais do git. Nunca imprime e-mail.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);

async function git(cwd, args) {
  const { stdout } = await run('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 });
  return stdout;
}

// Glob exato por segmento: `*` casa um segmento de caminho, sem barra.
function globToRegExp(glob) {
  const body = glob
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]*');
  return new RegExp(`^${body}$`);
}

const matchesAny = (file, globs) => globs.some((g) => globToRegExp(g).test(file));

/**
 * @param {string} range intervalo do git (`a..b`) ou revisao unica (todo o historico alcancavel)
 * @param {{author: string, committerAllowed: string[], releaseIdentity: {email: string, pathsAllowed: string[]}}} policy
 * @param {{cwd?: string}} [opts]
 * @returns {Promise<{sha: string, ok: boolean, reason?: 'author' | 'committer' | 'release-paths'}[]>}
 */
export async function checkCommits(range, policy, opts = {}) {
  const cwd = opts.cwd ?? process.cwd();
  const out = await git(cwd, ['log', '--format=%H%x09%ae%x09%ce', ...String(range).split(/\s+/).filter(Boolean)]);
  /** @type {{sha: string, ok: boolean, reason?: 'author' | 'committer' | 'release-paths'}[]} */
  const results = [];
  for (const line of out.split('\n')) {
    if (!line) continue;
    const [sha, author, committer] = line.split('\t');
    if (author !== policy.author) {
      // o autor e sempre o noreply: a identidade de release nao e excecao de autor
      results.push({ sha, ok: false, reason: 'author' });
    } else if (policy.committerAllowed.includes(committer)) {
      results.push({ sha, ok: true });
    } else if (committer === policy.releaseIdentity.email) {
      // excecao so de committer, restrita aos caminhos permitidos
      const files = (await git(cwd, ['diff-tree', '--no-commit-id', '--name-only', '-r', '-m', '--root', sha]))
        .split('\n')
        .filter(Boolean);
      const ok = files.every((f) => matchesAny(f, policy.releaseIdentity.pathsAllowed));
      results.push(ok ? { sha, ok: true } : { sha, ok: false, reason: 'release-paths' });
    } else {
      results.push({ sha, ok: false, reason: 'committer' });
    }
  }
  return results;
}

export function loadPolicy(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

async function main() {
  const args = process.argv.slice(2);
  const revs = [];
  let cwd;
  let policyPath =
    process.env.IDENTITY_POLICY ?? fileURLToPath(new URL('../.identity-policy.json', import.meta.url));
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--cwd') cwd = args[++i];
    else if (args[i] === '--policy') policyPath = args[++i];
    else revs.push(args[i]);
  }
  if (!revs.length) {
    console.error('uso: node check-identity.mjs [--cwd dir] [--policy arquivo] <intervalo...>');
    process.exit(2);
  }
  const results = await checkCommits(revs.join(' '), loadPolicy(policyPath), { cwd });
  let bad = 0;
  for (const r of results) {
    if (!r.ok) {
      bad += 1;
      console.log(`REJEITADO ${r.sha} motivo=${r.reason}`);
    }
  }
  console.log(`identidade: ${results.length - bad} ok, ${bad} rejeitado(s)`);
  process.exit(bad ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => {
    console.error(`erro: ${e.code ?? 'falha'}`);
    process.exit(2);
  });
}
