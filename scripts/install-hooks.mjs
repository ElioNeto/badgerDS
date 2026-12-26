// Instala pre-commit e pre-push versionados no diretorio de hooks compartilhado
// (git rev-parse --git-common-dir)/hooks. Idempotente; funciona em worktree vinculado.
//
// Execucao automatica (o `prepare` do package.json, sem opcoes) so instala o que FALTA:
// - pre-commit diferente do versionado: sempre para e avisa (nunca substitui).
// - pre-push ausente: instala. pre-push gerenciado (marcador) e diferente: NAO substitui e avisa que
//   ha atualizacao; um hook alheio nao e sobrescrito.
// - copia confiavel do gitleaks (badgerds-gitleaks/: gitleaks.toml, .gitleaksignore, POLICY.sha256):
//   instalada so se ausente por inteiro; existente e diferente fica como esta (avisa que ha atualizacao).
// Assim um checkout avaliado adulterado nao muda, numa reinstalacao comum, nem a politica, nem o
// manifesto em que o pre-push confia, nem a comparacao feita pelo pre-push.
//
// --refresh-policy: acao explicita do mantenedor, revisada contra o commit. Substitui o pre-push
// gerenciado e a copia confiavel pela versao do checkout e imprime o sha256 de cada arquivo.
// --force: alem disso, permite substituir um pre-push alheio (sem marcador).
//
// Antes de instalar a politica (bootstrap ou refresh), confere que os arquivos do checkout batem com
// scripts/gitleaks/POLICY.sha256; divergencia recusa a instalacao.
// Sem Git no ambiente (ou fora de um checkout) e o unico caso ignorado em silencio;
// erro de copia ou de permissao sai com codigo diferente de zero.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOOKS = ['pre-commit', 'pre-push'];
const MARKER = 'badgerds-managed-hook';
// Copia confiavel da configuracao do gitleaks, instalada ao lado dos hooks (fora de qualquer checkout).
const GITLEAKS_DIR = 'badgerds-gitleaks';
const POLICY_FILES = ['gitleaks.toml', '.gitleaksignore'];
const MANIFEST = 'POLICY.sha256';
const INSTALLED = [...POLICY_FILES, MANIFEST];
const REFRESH_HINT = 'revise a mudanca no commit e rode: node scripts/install-hooks.mjs --refresh-policy';

export class NoGitError extends Error {}
export class HookConflictError extends Error {}
export class PolicyError extends Error {}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function findCommonDir(root) {
  try {
    const out = execFileSync('git', ['rev-parse', '--git-common-dir'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    return resolve(root, out);
  } catch (e) {
    const stderr = String(e && e.stderr ? e.stderr : '');
    if ((e && e.code === 'ENOENT') || /not a git repository/i.test(stderr)) throw new NoGitError();
    throw e;
  }
}

/**
 * Le um manifesto no formato "<sha256>  <arquivo>" e exige exatamente uma entrada para cada
 * arquivo de politica, sem entradas extras.
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function parseManifest(text) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const line of text.split('\n')) {
    if (line === '') continue;
    const m = /^([0-9a-f]{64}) {2}(\S+)$/.exec(line);
    if (!m || !POLICY_FILES.includes(m[2]) || m[2] in out) throw new PolicyError(`${MANIFEST} invalido`);
    out[m[2]] = m[1];
  }
  for (const name of POLICY_FILES) if (!(name in out)) throw new PolicyError(`${MANIFEST} sem entrada para ${name}`);
  return out;
}

/** Confere os arquivos de politica de um diretorio contra o manifesto do mesmo diretorio. */
function verifyPolicyDir(dir) {
  const expected = parseManifest(readFileSync(join(dir, MANIFEST), 'utf8'));
  /** @type {Record<string, string>} */
  const actual = {};
  for (const name of POLICY_FILES) {
    actual[name] = sha256(readFileSync(join(dir, name)));
    if (actual[name] !== expected[name]) {
      throw new PolicyError(`${name} nao confere com ${MANIFEST} no checkout; nada foi instalado`);
    }
  }
  return actual;
}

export function installHooks({ force = false, refreshPolicy = false } = {}) {
  const here = dirname(fileURLToPath(import.meta.url));
  const dest = join(findCommonDir(resolve(here, '..')), 'hooks');
  mkdirSync(dest, { recursive: true });

  // 1a passada: confere tudo antes de gravar qualquer arquivo
  for (const name of HOOKS) {
    const src = readFileSync(join(here, 'hooks', name));
    const target = join(dest, name);
    if (!existsSync(target)) continue;
    const current = readFileSync(target);
    if (current.equals(src)) continue;
    if (name === 'pre-commit') {
      throw new HookConflictError('o pre-commit existente difere do versionado; nada foi alterado (revise-o manualmente)');
    }
    if (!force && !current.toString('utf8').includes(MARKER)) {
      throw new HookConflictError(`o hook ${name} existente nao e gerenciado por este repositorio; nada foi alterado`);
    }
  }
  const gsrc = join(here, 'gitleaks');
  const gdest = join(dest, GITLEAKS_DIR);
  const present = INSTALLED.filter((n) => existsSync(join(gdest, n)));
  const installPolicy = refreshPolicy || present.length === 0;
  /** @type {Record<string, string>} */
  let hashes = {};
  if (installPolicy) hashes = verifyPolicyDir(gsrc);

  /** @type {Record<string, string>} */
  const status = {};
  for (const name of HOOKS) {
    const srcPath = join(here, 'hooks', name);
    const target = join(dest, name);
    const exists = existsSync(target);
    const same = exists && readFileSync(target).equals(readFileSync(srcPath));
    if (exists && !same && !refreshPolicy) {
      // pre-push gerenciado e diferente: a execucao automatica nao troca a guarda instalada
      status[name] = `difere do versionado; mantido (${REFRESH_HINT})`;
      continue;
    }
    if (!same) copyFileSync(srcPath, target);
    chmodSync(target, 0o755); // garante o bit executavel tambem na reinstalacao
    status[name] = same ? 'ja-instalado' : 'instalado';
  }

  if (installPolicy) {
    mkdirSync(gdest, { recursive: true });
    // manifesto por ultimo: uma copia interrompida no meio nao confere e o pre-push falha fechado
    for (const name of INSTALLED) {
      const target = join(gdest, name);
      copyFileSync(join(gsrc, name), target);
      chmodSync(target, 0o644);
    }
    status[GITLEAKS_DIR] = refreshPolicy ? 'atualizado (--refresh-policy)' : 'instalado (copia ausente)';
  } else {
    const same =
      present.length === INSTALLED.length &&
      INSTALLED.every((n) => readFileSync(join(gdest, n)).equals(readFileSync(join(gsrc, n))));
    if (same) {
      for (const name of INSTALLED) chmodSync(join(gdest, name), 0o644);
      status[GITLEAKS_DIR] = 'ja-instalado';
    } else {
      const what = present.length === INSTALLED.length ? 'difere do checkout' : 'incompleta';
      status[GITLEAKS_DIR] = `copia confiavel ${what}; mantida (${REFRESH_HINT})`;
    }
  }
  return { dir: dest, status, hashes };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.env.CI) {
    console.log('install-hooks: ambiente de CI, nada a instalar');
    process.exit(0);
  }
  try {
    const { status, hashes } = installHooks({
      force: process.argv.includes('--force'),
      refreshPolicy: process.argv.includes('--refresh-policy'),
    });
    for (const [name, s] of Object.entries(status)) console.log(`install-hooks: ${name} ${s}`);
    for (const [name, h] of Object.entries(hashes)) console.log(`install-hooks: sha256 ${h} ${name}`);
  } catch (e) {
    if (e instanceof NoGitError) {
      console.log('install-hooks: sem Git ou fora de um checkout git; nada a instalar');
      process.exit(0);
    }
    const known = e instanceof HookConflictError || e instanceof PolicyError;
    console.error(`install-hooks: ${known ? e.message : `falha na instalacao (${e && e.code ? e.code : 'erro'})`}`);
    process.exit(1);
  }
}
