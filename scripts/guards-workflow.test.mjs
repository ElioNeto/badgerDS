// Guarda do .github/workflows/guards.yml (pull_request_target, definicao e scripts da base).
// 1) Estrutura, sobre o workflow lido com o parser real (yaml, estrito): gatilho, permissoes, actions
//    fixadas por SHA, checkout so da base, nada de expressao no shell, nada do PR executado. Cada regra
//    tem um teste negativo que altera o workflow em memoria.
// 2) Execucao: o bash real dos passos e extraido do YAML e roda contra repositorios git temporarios
//    (um "servidor" file:// com main e refs/pull/7/head), com o env: do YAML (workflow, job e passo)
//    e as expressoes avaliadas num contexto fixo de teste (expressao desconhecida falha). O teste pode
//    sobrescrever so os limites MAX_* (valores pequenos). O passo de instalacao do gitleaks baixa da
//    rede e nao roda aqui: o gitleaks do PATH (o mesmo que os testes de hooks exigem) entra no lugar.
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isAlias, parseDocument, visit } from 'yaml';
import { AUTHOR, OTHER, cleanEnv, commit, git, makeRepo, removeDir } from './test-helpers.mjs';

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url));
const real = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'guards.yml'), 'utf8');

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Leitura estrita: chave duplicada, erro, aviso, ancora ou alias falham. */
function load(text) {
  const doc = parseDocument(text, { uniqueKeys: true, merge: false, prettyErrors: true });
  const problems = [...doc.errors, ...doc.warnings].map((e) => e.message);
  if (problems.length) throw new Error(`guards.yml YAML error: ${problems.join('; ')}`);
  visit(doc, {
    Node(_key, node) {
      if (isAlias(node) || ('anchor' in node && node.anchor)) throw new Error('guards.yml: anchor or alias is not supported');
    },
  });
  const wf = doc.toJS({ maxAliasCount: 0 });
  if (!isPlainObject(wf)) throw new Error('guards.yml: the workflow must be a mapping');
  return wf;
}

const JOBS = ['guard-identity', 'guard-gitleaks', 'guard-terms'];
const TYPES = ['opened', 'synchronize', 'reopened', 'ready_for_review'];
const BASE_REF = '${{ github.event.pull_request.base.sha }}';
const PINNED = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_./-]+@[0-9a-f]{40}$/;
// O comando que cada job tem de rodar (um job que so faz `exit 0` nao e guarda).
const REQUIRED_COMMAND = {
  'guard-identity': /^\s*node trusted\/scripts\/check-identity\.mjs --cwd "\$DATA_GIT" --policy trusted\/\.identity-policy\.json "\$RANGE"\s*$/m,
  'guard-gitleaks': /"\$RUNNER_TEMP\/bin\/gitleaks" git [^\n]*--log-opts="\$RANGE"[\s\S]*--config trusted\/scripts\/gitleaks\/gitleaks\.toml[\s\S]*--ignore-gitleaks-allow "\$DATA_GIT"/,
  'guard-terms':
    /^\s*status=0\n\s*node trusted\/scripts\/scan-terms\.mjs \\\n(?:\s*--[a-z-]+ "?[^"\n]*"? \\\n)*\s*--cwd "\$DATA_GIT" > \/dev\/null 2>&1 \|\| status=\$\?\n\s*if \[ "\$status" -eq 0 \]; then\n\s*echo PASS\n\s*elif \[ "\$status" -eq 3 \]; then\n\s*echo "FAIL: pull request diff exceeds the limit of \$MAX_DIFF_BYTES bytes"\n\s*exit 1\n\s*else\n\s*echo FAIL\n\s*exit 1\n\s*fi\s*$/m,
};
const CLEANUP_STEP = 'Remove the terms list';
// A condicao literal do passo de limpeza no YAML: o harness so aceita exatamente esta.
const CLEANUP_IF = '${{ always() }}';
// Saida publica de guard-terms: o passo do scanner descarta stdout e stderr e imprime so PASS ou FAIL.
const TERMS_SCAN = REQUIRED_COMMAND['guard-terms'];
const TERMS_LIST_STEP = 'Write the terms list outside the checkout and the data';
const CHECKOUT_WITH = { path: 'trusted', ref: BASE_REF, 'persist-credentials': false };
const SETUP_NODE_WITH = { 'node-version-file': 'trusted/.nvmrc' };
// Limites de producao (o harness de teste pode sobrescrever o env, nunca o YAML).
const LIMITS = { MAX_COMMITS: 2000, MAX_TREE_ENTRIES: 20000, MAX_BLOB_BYTES: 209715200, MAX_DIFF_BYTES: 134217728 };
const ciEnv = load(readFileSync(join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')).env;

const sortedJson = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));

/**
 * Toda chave e todo escalar string do documento, com o caminho onde aparece (ancoras ja recusadas pelo load).
 * @param {unknown} node
 * @param {string} path
 * @returns {[string, string][]}
 */
function scalars(node, path) {
  if (typeof node === 'string') return [[path, node]];
  if (Array.isArray(node)) return node.flatMap((x, i) => scalars(x, `${path}[${i}]`));
  if (isPlainObject(node)) {
    return Object.entries(/** @type {object} */ (node)).flatMap(([k, x]) => [[`${path}.${k}#key`, k], ...scalars(x, `${path}.${k}`)]);
  }
  return [];
}
// Qualquer grafia: sem espacos e sem caixa, `secrets` em qualquer posicao (secrets., secrets[, toJSON(secrets), format(...)).
const mentionsSecrets = (s) => s.replace(/\s+/g, '').toLowerCase().includes('secrets');
/** @type {[RegExp, string][]} */
const FORBIDDEN_RUN = [
  [/\$\{\{/, 'interpolates an expression into the shell (pass it through env:)'],
  [/\b(?:pnpm|npm|npx|yarn|corepack)\b/, 'runs a package manager'],
  [/\bgit\b[^\n]*\b(?:checkout|switch|worktree|restore|clone|reset)\b/, 'puts the pull request in a working tree'],
];

/**
 * Violacoes da politica do guards.yml; lista vazia = conforme.
 * @param {any} wf workflow ja lido
 * @returns {string[]}
 */
function violations(wf) {
  /** @type {string[]} */
  const v = [];
  const on = wf.on;
  if (!isPlainObject(on) || Object.keys(on).join() !== 'pull_request_target') {
    v.push('trigger must be exactly pull_request_target');
  } else {
    const prt = on.pull_request_target;
    if (!isPlainObject(prt) || JSON.stringify(prt.branches) !== '["main"]') v.push('pull_request_target must be limited to branches: [main]');
    if (!isPlainObject(prt) || JSON.stringify(prt.types) !== JSON.stringify(TYPES)) v.push(`pull_request_target types must be ${TYPES.join(', ')}`);
  }
  if (!isPlainObject(wf.permissions) || Object.keys(wf.permissions).length !== 0) v.push('top-level permissions must be {}');
  const jobs = isPlainObject(wf.jobs) ? wf.jobs : {};
  if ([...Object.keys(jobs)].sort().join() !== [...JOBS].sort().join()) v.push(`jobs must be exactly ${JOBS.join(', ')} (got ${Object.keys(jobs).join(', ')})`);
  const env = isPlainObject(wf.env) ? wf.env : {};
  for (const k of ['GITLEAKS_VERSION', 'GITLEAKS_SHA256']) {
    if (env[k] === undefined || String(env[k]) !== String(ciEnv[k])) v.push(`${k} must equal the ci.yml value`);
  }
  for (const [k, value] of Object.entries(LIMITS)) if (env[k] !== value) v.push(`${k} must be ${value}`);
  // secrets.* so no env do passo que grava a lista, e exatamente TERMS_LIST.
  const allowed = `.jobs.guard-terms.steps[${(jobs['guard-terms']?.steps ?? []).findIndex((s) => s?.name === TERMS_LIST_STEP)}].env.TERMS_LIST`;
  const secretUses = scalars(wf, '').filter(([, value]) => mentionsSecrets(value));
  for (const [where, value] of secretUses) {
    if (where !== allowed || value !== '${{ secrets.TERMS_LIST }}') v.push(`secrets may only be bound as TERMS_LIST in the step "${TERMS_LIST_STEP}" (found at ${where})`);
  }
  if (!secretUses.some(([where]) => where === allowed)) v.push(`TERMS_LIST must be bound from secrets.TERMS_LIST in the step "${TERMS_LIST_STEP}"`);
  for (const [name, job] of Object.entries(jobs)) {
    if (!isPlainObject(job)) {
      v.push(`${name}: job must be a mapping`);
      continue;
    }
    if (!isPlainObject(job.permissions) || JSON.stringify(job.permissions) !== '{"contents":"read"}') {
      v.push(`${name}: permissions must be exactly contents: read`);
    }
    if (!(typeof job['timeout-minutes'] === 'number' && job['timeout-minutes'] > 0)) v.push(`${name}: timeout-minutes is required`);
    if ('if' in job) v.push(`${name}: a job-level if can skip the guard`);
    if ('continue-on-error' in job) v.push(`${name}: continue-on-error is not allowed`);
    // O contexto publicado e o name: do job (ou o id); matriz acrescentaria sufixo ao contexto.
    if (job.name !== undefined && job.name !== name) v.push(`${name}: the job display name must equal the required context ${name} (got ${JSON.stringify(job.name)})`);
    if ('strategy' in job) v.push(`${name}: a matrix would change the required context name`);
    if (name === 'guard-terms' ? job.environment !== 'terms' : job.environment !== undefined) {
      v.push(`${name}: ${name === 'guard-terms' ? 'must declare environment: terms' : 'must not declare an environment'}`);
    }
    const steps = Array.isArray(job.steps) ? job.steps : [];
    let checkouts = 0;
    let commandFound = false;
    for (const step of steps) {
      if (!isPlainObject(step)) {
        v.push(`${name}: every step must be a mapping`);
        continue;
      }
      if ('continue-on-error' in step) v.push(`${name}: continue-on-error is not allowed`);
      if (step.name === CLEANUP_STEP) {
        if (step.if !== CLEANUP_IF) v.push(`${name}: the cleanup step must run with exactly if: ${CLEANUP_IF} (got ${JSON.stringify(step.if)})`);
        if (step.run !== 'rm -f "$RUNNER_TEMP/terms.txt"') v.push(`${name}: the cleanup step must remove the terms list`);
      } else if (step.if !== undefined) v.push(`${name}: a step-level if can skip a check (${step.name})`);
      if (step.uses !== undefined) {
        if (typeof step.uses !== 'string' || !PINNED.test(step.uses.trim())) v.push(`${name}: action not pinned to a full SHA: ${JSON.stringify(step.uses)}`);
        const w = isPlainObject(step.with) ? step.with : {};
        if (String(step.uses).trim().startsWith('actions/checkout@')) {
          checkouts += 1;
          if (w['persist-credentials'] !== false) v.push(`${name}: checkout must set persist-credentials: false`);
          if (w.ref !== BASE_REF) v.push(`${name}: checkout ref must be the base SHA (${BASE_REF})`);
          if (w.path !== 'trusted') v.push(`${name}: checkout path must be trusted`);
          if ('repository' in w) v.push(`${name}: checkout must not name another repository`);
          if (sortedJson(w) !== sortedJson(CHECKOUT_WITH)) v.push(`${name}: checkout with must be exactly ${JSON.stringify(CHECKOUT_WITH)}`);
        } else if (String(step.uses).trim().startsWith('actions/setup-node@')) {
          if (sortedJson(w) !== sortedJson(SETUP_NODE_WITH)) v.push(`${name}: setup-node with must be exactly ${JSON.stringify(SETUP_NODE_WITH)}`);
        } else {
          v.push(`${name}: unexpected action ${JSON.stringify(step.uses)}`);
        }
      }
      if (step.run !== undefined) {
        if (typeof step.run !== 'string') {
          v.push(`${name}: run must be a string`);
          continue;
        }
        for (const [re, why] of FORBIDDEN_RUN) if (re.test(step.run)) v.push(`${name}: run ${why}`);
        for (const m of step.run.matchAll(/\bnode\s+(\S+)/g)) {
          if (!m[1].startsWith('trusted/scripts/')) v.push(`${name}: node may only run trusted/scripts/ from the base checkout (got ${m[1]})`);
        }
        if (REQUIRED_COMMAND[name]?.test(step.run)) commandFound = true;
        if (/\bnode\s+\S*scan-terms\.mjs/.test(step.run) && !TERMS_SCAN.test(step.run)) v.push(`${name}: the terms scanner output must be discarded (PASS or FAIL only)`);
        if (step.run.includes('GITHUB_STEP_SUMMARY')) v.push(`${name}: nothing may be written to the job summary`);
        if (/\bnode\s+\S*scan-terms\.mjs/.test(step.run) && !step.run.includes('--max-diff-bytes "$MAX_DIFF_BYTES"')) v.push(`${name}: the terms scan must pass --max-diff-bytes "$MAX_DIFF_BYTES"`);
      }
    }
    if (name === 'guard-terms' && steps.filter((s) => s?.name === CLEANUP_STEP).length !== 1) v.push(`${name}: exactly one cleanup step is required`);
    if (checkouts !== 1) v.push(`${name}: exactly one checkout (the base) is allowed, got ${checkouts}`);
    if (REQUIRED_COMMAND[name] && !commandFound) v.push(`${name}: the guard command is missing`);
  }
  return v;
}

const parsed = load(real);

describe('guards.yml structure', () => {
  it('passes the full policy check', () => {
    expect(violations(parsed)).toEqual([]);
  });

  it('is triggered only by pull_request_target on main, never pull_request', () => {
    expect(Object.keys(parsed.on)).toEqual(['pull_request_target']);
    expect(parsed.on.pull_request_target).toEqual({ branches: ['main'], types: TYPES });
  });

  it('has empty top-level permissions and contents: read per job', () => {
    expect(parsed.permissions).toEqual({});
    for (const j of JOBS) expect(parsed.jobs[j].permissions, j).toEqual({ contents: 'read' });
  });

  it('has exactly the three guard jobs, and only guard-terms uses the terms environment', () => {
    expect(new Set(Object.keys(parsed.jobs))).toEqual(new Set(JOBS));
    expect(Object.keys(parsed.jobs)).toHaveLength(JOBS.length);
    expect(parsed.jobs['guard-terms'].environment).toBe('terms');
    expect(parsed.jobs['guard-identity'].environment).toBeUndefined();
    expect(parsed.jobs['guard-gitleaks'].environment).toBeUndefined();
  });

  it('publishes exactly the three required contexts (job display name, or id when unnamed)', () => {
    const contexts = Object.entries(parsed.jobs).map(([id, job]) => job.name ?? id);
    expect(new Set(contexts)).toEqual(new Set(JOBS));
    expect(contexts).toHaveLength(JOBS.length);
    for (const j of JOBS) expect(parsed.jobs[j].strategy, j).toBeUndefined();
  });

  it('has only the cleanup step conditioned, with exactly the literal if of the YAML', () => {
    const conditioned = JOBS.flatMap((j) => parsed.jobs[j].steps.filter((s) => s.if !== undefined).map((s) => [j, s.name, s.if]));
    expect(conditioned).toEqual([['guard-terms', CLEANUP_STEP, CLEANUP_IF]]);
  });

  it('reuses only the action SHAs already pinned in ci.yml and terms.yml', () => {
    const known = new Set(
      ['ci.yml', 'terms.yml'].flatMap((f) =>
        [...readFileSync(join(REPO_ROOT, '.github', 'workflows', f), 'utf8').matchAll(/uses: (\S+@[0-9a-f]{40})/g)].map((m) => m[1]),
      ),
    );
    const used = JOBS.flatMap((j) => parsed.jobs[j].steps.filter((s) => s.uses).map((s) => s.uses));
    expect(used.length).toBeGreaterThan(0);
    for (const u of used) expect(known.has(u), u).toBe(true);
  });

  it('cross-checks the raw text: no actions/checkout outside the three parsed checkouts, no expression in a run block', () => {
    expect(real.match(/actions\/checkout@/g)).toHaveLength(3);
    expect(real).not.toMatch(/github\.head_ref|pull_request\.head\.ref|pull_request\.title|pull_request\.body/);
    expect(real.match(/secrets/gi)).toHaveLength(1);
  });

  it('pins the production values of the fields the jobs use', () => {
    expect(parsed.env.GITLEAKS_VERSION).toBe(ciEnv.GITLEAKS_VERSION);
    expect(parsed.env.GITLEAKS_SHA256).toBe(ciEnv.GITLEAKS_SHA256);
    expect(Object.fromEntries(Object.keys(LIMITS).map((k) => [k, parsed.env[k]]))).toEqual(LIMITS);
    for (const j of JOBS) {
      const checkout = parsed.jobs[j].steps.find((s) => s.uses?.startsWith('actions/checkout@'));
      expect(checkout.with, j).toEqual(CHECKOUT_WITH);
      for (const s of parsed.jobs[j].steps.filter((x) => x.uses?.startsWith('actions/setup-node@'))) expect(s.with, j).toEqual(SETUP_NODE_WITH);
    }
    const listStep = parsed.jobs['guard-terms'].steps.find((s) => s.name === TERMS_LIST_STEP);
    expect(listStep.env).toEqual({ TERMS_LIST: '${{ secrets.TERMS_LIST }}' });
  });
});

describe('guards.yml policy check fails closed', () => {
  /** @type {[string, (wf: any) => void, RegExp][]} */
  const cases = [
    ['a pull_request trigger is added', (wf) => (wf.on.pull_request = { branches: ['main'] }), /trigger must be exactly pull_request_target/],
    ['the trigger becomes pull_request', (wf) => (wf.on = { pull_request: wf.on.pull_request_target }), /trigger must be exactly pull_request_target/],
    ['a workflow_dispatch trigger is added', (wf) => (wf.on.workflow_dispatch = null), /trigger must be exactly pull_request_target/],
    ['the branch filter is widened', (wf) => (wf.on.pull_request_target.branches = ['**']), /branches: \[main\]/],
    ['an edited type is added', (wf) => wf.on.pull_request_target.types.push('edited'), /types must be/],
    ['top-level permissions grant contents: read', (wf) => (wf.permissions = { contents: 'read' }), /top-level permissions must be \{\}/],
    ['top-level permissions are removed (token default)', (wf) => delete wf.permissions, /top-level permissions must be \{\}/],
    ['a job gets pull-requests: write', (wf) => (wf.jobs['guard-identity'].permissions['pull-requests'] = 'write'), /guard-identity: permissions must be exactly contents: read/],
    ['a job loses its permissions', (wf) => delete wf.jobs['guard-gitleaks'].permissions, /guard-gitleaks: permissions must be exactly contents: read/],
    ['an action is pinned by tag', (wf) => (wf.jobs['guard-terms'].steps[0].uses = 'actions/checkout@v7'), /not pinned to a full SHA/],
    [
      'a run step interpolates the PR title',
      (wf) => (wf.jobs['guard-identity'].steps.at(-1).run += '\necho "${{ github.event.pull_request.title }}"\n'),
      /interpolates an expression/,
    ],
    ['a run step interpolates head_ref', (wf) => (wf.jobs['guard-gitleaks'].steps.at(-1).run += '\necho ${{ github.head_ref }}\n'), /interpolates an expression/],
    ['a checkout keeps credentials', (wf) => delete wf.jobs['guard-identity'].steps[0].with['persist-credentials'], /persist-credentials: false/],
    [
      'the checkout is the PR head',
      (wf) => (wf.jobs['guard-terms'].steps[0].with.ref = '${{ github.event.pull_request.head.sha }}'),
      /checkout ref must be the base SHA/,
    ],
    [
      'a second checkout of the PR head is added',
      (wf) =>
        wf.jobs['guard-gitleaks'].steps.push({
          uses: wf.jobs['guard-gitleaks'].steps[0].uses,
          with: { path: 'data', ref: 'refs/pull/1/head', 'persist-credentials': false },
        }),
      /exactly one checkout/,
    ],
    ['a checkout of another repository', (wf) => (wf.jobs['guard-identity'].steps[0].with.repository = 'someone/fork'), /must not name another repository/],
    ['a run step installs with pnpm', (wf) => wf.jobs['guard-terms'].steps.push({ run: 'corepack pnpm install --frozen-lockfile' }), /package manager/],
    ['a run step runs npm ci', (wf) => wf.jobs['guard-identity'].steps.push({ run: 'npm ci' }), /package manager/],
    ['node runs a script from the PR data', (wf) => wf.jobs['guard-identity'].steps.push({ run: 'node "$DATA_GIT/scripts/x.mjs"' }), /node may only run trusted\/scripts\//],
    ['node runs a script from a data/ checkout', (wf) => wf.jobs['guard-terms'].steps.push({ run: 'node data/scripts/scan-terms.mjs' }), /node may only run trusted\/scripts\//],
    ['git checkout of the PR head', (wf) => wf.jobs['guard-gitleaks'].steps.push({ run: 'git -C trusted checkout "$PR_HEAD_SHA"' }), /working tree/],
    ['git worktree of the PR head', (wf) => wf.jobs['guard-gitleaks'].steps.push({ run: 'git -C "$DATA_GIT" worktree add pr "$PR_HEAD_SHA"' }), /working tree/],
    [
      'a job is renamed to the old ci.yml context',
      (wf) => {
        wf.jobs = { identity: wf.jobs['guard-identity'], 'guard-gitleaks': wf.jobs['guard-gitleaks'], 'guard-terms': wf.jobs['guard-terms'] };
      },
      /jobs must be exactly/,
    ],
    ['the terms job loses its environment', (wf) => delete wf.jobs['guard-terms'].environment, /guard-terms: must declare environment: terms/],
    ['the identity job gets the terms environment', (wf) => (wf.jobs['guard-identity'].environment = 'terms'), /guard-identity: must not declare an environment/],
    ['a job-level if: false', (wf) => (wf.jobs['guard-identity'].if = false), /job-level if can skip/],
    ['a step-level if: false on the check', (wf) => (wf.jobs['guard-gitleaks'].steps.at(-1).if = false), /step-level if can skip/],
    ['continue-on-error on a job', (wf) => (wf.jobs['guard-terms']['continue-on-error'] = true), /continue-on-error/],
    ['the identity check becomes exit 0', (wf) => (wf.jobs['guard-identity'].steps.at(-1).run = 'exit 0\n'), /guard-identity: the guard command is missing/],
    ['the gitleaks scan becomes exit 0', (wf) => (wf.jobs['guard-gitleaks'].steps.at(-1).run = 'exit 0\n'), /guard-gitleaks: the guard command is missing/],
    [
      'the terms scan becomes exit 0',
      (wf) => {
        const s = wf.jobs['guard-terms'].steps.find((x) => x.name?.startsWith('Scan'));
        s.run = 'exit 0\n';
      },
      /guard-terms: the guard command is missing/,
    ],
    ['a job without timeout-minutes', (wf) => delete wf.jobs['guard-terms']['timeout-minutes'], /guard-terms: timeout-minutes is required/],
    [
      'TERMS_LIST is bound to the scan step instead',
      (wf) => {
        const steps = wf.jobs['guard-terms'].steps;
        const list = steps.find((x) => x.name === TERMS_LIST_STEP);
        delete list.env;
        steps.find((x) => x.name?.startsWith('Scan')).env = { TERMS_LIST: '${{ secrets.TERMS_LIST }}' };
      },
      /secrets may only be bound as TERMS_LIST/,
    ],
    [
      'TERMS_LIST is also bound at the job level',
      (wf) => (wf.jobs['guard-terms'].env = { TERMS_LIST: '${{ secrets.TERMS_LIST }}' }),
      /secrets may only be bound as TERMS_LIST in the step .* \(found at \.jobs\.guard-terms\.env\.TERMS_LIST\)/,
    ],
    ['another secret is bound', (wf) => (wf.jobs['guard-identity'].steps.at(-1).env = { T: '${{ secrets.GITHUB_TOKEN }}' }), /secrets may only be bound/],
    ['a changed node-version-file', (wf) => (wf.jobs['guard-identity'].steps.find((x) => x.uses?.startsWith('actions/setup-node@')).with['node-version-file'] = '.nvmrc'), /setup-node with must be exactly/],
    ['an extra checkout input (fetch-depth)', (wf) => (wf.jobs['guard-gitleaks'].steps[0].with['fetch-depth'] = 0), /checkout with must be exactly/],
    ['a changed gitleaks checksum', (wf) => (wf.env.GITLEAKS_SHA256 = '0'.repeat(64)), /GITLEAKS_SHA256 must equal the ci.yml value/],
    ['a changed gitleaks version', (wf) => (wf.env.GITLEAKS_VERSION = '8.0.0'), /GITLEAKS_VERSION must equal the ci.yml value/],
    ['a raised tree-entry limit', (wf) => (wf.env.MAX_TREE_ENTRIES = 999999), /MAX_TREE_ENTRIES must be 20000/],
    ['a removed commit limit', (wf) => delete wf.env.MAX_COMMITS, /MAX_COMMITS must be 2000/],
    ['a raised blob-bytes limit', (wf) => (wf.env.MAX_BLOB_BYTES = 1e12), /MAX_BLOB_BYTES must be 209715200/],
    [
      'the terms scan prints the scanner output',
      (wf) => {
        const s = wf.jobs['guard-terms'].steps.find((x) => x.name?.startsWith('Scan'));
        if (!s.run.includes(' > /dev/null 2>&1 || status=$?')) throw new Error('fixture anchor not found');
        s.run = s.run.replace(' > /dev/null 2>&1 || status=$?', ' || status=$?');
      },
      /guard-terms: the terms scanner output must be discarded/,
    ],
    ['a step writes the job summary', (wf) => wf.jobs['guard-terms'].steps.push({ run: 'echo x >> "$GITHUB_STEP_SUMMARY"' }), /job summary/],
    ...[
      ['${{ success() }}'],
      ['${{ failure() }}'],
      ['${{ always() && false }}'],
      ['always()'],
      [undefined],
    ].map(([cond]) => /** @type {[string, (wf: any) => void, RegExp]} */ ([
      `the cleanup condition becomes ${JSON.stringify(cond)}`,
      (wf) => {
        const s = wf.jobs['guard-terms'].steps.find((x) => x.name === CLEANUP_STEP);
        if (cond === undefined) delete s.if;
        else s.if = cond;
      },
      /the cleanup step must run with exactly if: \$\{\{ always\(\) \}\}/,
    ])),
    ['the cleanup step is removed', (wf) => (wf.jobs['guard-terms'].steps = wf.jobs['guard-terms'].steps.filter((x) => x.name !== CLEANUP_STEP)), /exactly one cleanup step/],
    ['the cleanup step no longer removes the list', (wf) => (wf.jobs['guard-terms'].steps.find((x) => x.name === CLEANUP_STEP).run = 'true'), /must remove the terms list/],
    ...[
      ['${{secrets . TERMS_LIST}}', 'guard-terms', 1],
      ["${{ secrets['TERMS_LIST'] }}", 'guard-identity', -1],
      ["${{ format('{0}', secrets.TERMS_LIST) }}", 'guard-gitleaks', -1],
      ['${{ toJSON(secrets) }}', 'guard-terms', -1],
      ['${{ SECRETS.TERMS_LIST }}', 'guard-identity', -1],
    ].map(([expr, job, at]) => /** @type {[string, (wf: any) => void, RegExp]} */ ([
      `a secret spelled ${expr} in ${job}`,
      (wf) => (wf.jobs[job].steps.at(Number(at)).env = { X: expr }),
      /secrets may only be bound as TERMS_LIST/,
    ])),
    ['a key named secrets (secrets: inherit)', (wf) => (wf.jobs['guard-identity'].secrets = 'inherit'), /secrets may only be bound as TERMS_LIST .*#key/],
    ['the permitted binding with another spelling', (wf) => (wf.jobs['guard-terms'].steps.find((x) => x.name === TERMS_LIST_STEP).env.TERMS_LIST = "${{ secrets['TERMS_LIST'] }}"), /secrets may only be bound/],
    ['a job display name other than the context', (wf) => (wf.jobs['guard-identity'].name = 'identity'), /display name must equal the required context guard-identity/],
    ['two jobs publishing the same context', (wf) => (wf.jobs['guard-gitleaks'].name = 'guard-identity'), /display name must equal the required context guard-gitleaks/],
    ['a matrix on a guard job', (wf) => (wf.jobs['guard-terms'].strategy = { matrix: { x: [1, 2] } }), /matrix would change the required context/],
    ['a raised diff-bytes limit', (wf) => (wf.env.MAX_DIFF_BYTES = 2 ** 31), /MAX_DIFF_BYTES must be 134217728/],
    [
      'the terms scan without the diff budget',
      (wf) => {
        const s = wf.jobs['guard-terms'].steps.find((x) => x.name?.startsWith('Scan'));
        const without = s.run.replace(/^\s*--max-diff-bytes "\$MAX_DIFF_BYTES" \\\n/m, '');
        if (without === s.run) throw new Error('fixture anchor not found');
        s.run = without;
      },
      /must pass --max-diff-bytes/,
    ],
    ['an unexpected action', (wf) => wf.jobs['guard-terms'].steps.push({ uses: `actions/cache@${'a'.repeat(40)}` }), /unexpected action/],
  ];

  it.each(cases)('rejects: %s', (_name, mutate, message) => {
    const wf = structuredClone(parsed);
    mutate(wf);
    expect(violations(wf).join('\n')).toMatch(message);
  });

  it('rejects an anchor or alias and a duplicate key in the text', () => {
    const top = '\npermissions: {}\n';
    expect(real).toContain(top);
    expect(() => load(real.replace(top, '\nx-p: &p {}\npermissions: *p\n'))).toThrow(/anchor or alias/);
    expect(() => load(real.replace(top, '\npermissions: {}\npermissions:\n  contents: write\n'))).toThrow(/Map keys must be unique/);
  });
});

// ---------------------------------------------------------------------------------------------
// Execucao real dos passos.

/** bash que funciona: BASH_EXE e depois o do PATH. Sem bash, os testes falham (nunca pulam). */
function findBash() {
  for (const candidate of [process.env.BASH_EXE, 'bash']) {
    if (!candidate || (candidate !== 'bash' && !existsSync(candidate))) continue;
    const r = spawnSync(candidate, ['-c', 'command -v git grep sha256sum >/dev/null && echo ok'], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim() === 'ok') return candidate;
  }
  throw new Error('no working bash (BASH_EXE or PATH) with git, grep and sha256sum: required to run the guards.yml steps');
}
const bash = findBash();

const fwd = (p) => p.replaceAll('\\', '/');
const fileUrl = (p) => `file://${fwd(p).startsWith('/') ? '' : '/'}${fwd(p)}`;

const GUARD_FILES = [
  '.nvmrc',
  '.identity-policy.json',
  'scripts/check-identity.mjs',
  'scripts/gitleaks/gitleaks.toml',
  'scripts/gitleaks/.gitleaksignore',
  'scripts/scan-terms.mjs',
];
const TERM = 'zzz-synthetic-guard-term';
const fakeSecret = () => ['api', 'key'].join('_') + ' = "' + ['Zk8Xq3Zp9Lm2', 'Vn7Rt4Yw6Bd1', 'Fh5Jc0Sg8Qa3Wd'].join('') + '"\n';

const dirs = [];
afterEach(() => {
  while (dirs.length) removeDir(dirs.pop());
});

function copyGuards(to) {
  for (const f of GUARD_FILES) {
    mkdirSync(dirname(join(to, f)), { recursive: true });
    copyFileSync(join(REPO_ROOT, f), join(to, f));
  }
}

/**
 * Servidor file:// com main (base com as guardas reais) e refs/pull/7/head; workspace com trusted/ = base.
 * @param {(work: string, root: string) => string} makePr cria os commits do PR no clone de trabalho e devolve a cabeca
 */
function fixture(makePr) {
  const root = mkdtempSync(join(tmpdir(), 'badgerds-guards-'));
  dirs.push(root);
  const work = makeRepo();
  dirs.push(work);
  copyGuards(work);
  const baseSha = commit(work, { files: { 'README.md': 'base\n' }, message: 'base' });
  git(work, ['checkout', '-q', '-b', 'pr']);
  const headSha = makePr(work, root);
  const srv = join(root, 'srv', 'owner', 'repo.git');
  mkdirSync(srv, { recursive: true });
  git(srv, ['init', '-q', '--bare']);
  git(work, ['push', '-q', srv, `${baseSha}:refs/heads/main`, `${headSha}:refs/pull/7/head`]);
  const ws = join(root, 'ws');
  copyGuards(join(ws, 'trusted'));
  const temp = join(root, 'temp');
  mkdirSync(temp);
  const githubEnv = join(temp, 'github_env');
  writeFileSync(githubEnv, '');
  // Contexto das expressoes ${{ }} usadas nos env: do YAML (o que o GitHub preencheria no evento).
  /** @type {Record<string, string>} */
  const ctx = {
    'github.event.pull_request.number': '7',
    'github.event.pull_request.base.sha': baseSha,
    'github.event.pull_request.head.sha': headSha,
    'github.repository': 'owner/repo',
    'github.server_url': fileUrl(join(root, 'srv')),
  };
  /** @type {Record<string, string | undefined>} */
  const env = { ...cleanEnv(), RUNNER_TEMP: fwd(temp), GITHUB_ENV: fwd(githubEnv), GITHUB_WORKSPACE: fwd(ws) };
  delete env.TERMS_LIST;
  return { root, ws, temp, env, ctx, baseSha, headSha };
}

// Unica troca de passo do harness: o download do gitleaks (rede) vira um wrapper para o gitleaks do PATH.
const INSTALL_GITLEAKS = 'Install gitleaks (pinned, checksum verified)';
const GITLEAKS_WRAPPER = 'set -eu; mkdir -p "$RUNNER_TEMP/bin"; printf \'#!/bin/sh\\nexec gitleaks "$@"\\n\' > "$RUNNER_TEMP/bin/gitleaks"; chmod 755 "$RUNNER_TEMP/bin/gitleaks"';

/**
 * @typedef {{ws: string, temp: string, env: Record<string, string | undefined>, ctx: Record<string, string>}} Fixture
 * @typedef {{event?: Record<string, string>, secrets?: Record<string, string>, limits?: Record<string, number | string>, bashEnv?: string}} RunOptions
 */

/**
 * Valor de um env: do YAML: literal, ou exatamente uma expressao conhecida do contexto (desconhecida falha).
 * @param {unknown} value
 * @param {Record<string, string>} context
 */
function evaluate(value, context) {
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value !== 'string') throw new Error(`env value must be a scalar, got ${JSON.stringify(value)}`);
  const m = /^\$\{\{\s*([^}]+?)\s*\}\}$/.exec(value);
  if (!m) {
    if (value.includes('${{')) throw new Error(`unsupported expression in env: ${value}`);
    return value;
  }
  // so propriedade propria: nada herdado do prototipo (constructor, toString, __proto__)
  if (!Object.hasOwn(context, m[1]) || typeof context[m[1]] !== 'string') throw new Error(`expression not provided by the test context: ${m[1]}`);
  return context[m[1]];
}

/**
 * Ambiente de um passo como o runner monta: base, env do workflow (limites do teste por cima), do job,
 * do passo (expressoes avaliadas), e o que passos anteriores gravaram em $GITHUB_ENV.
 * @param {string} jobName
 * @param {any} step
 * @param {Fixture} fx
 * @param {RunOptions} opts
 */
function stepEnv(jobName, step, fx, opts) {
  // segredo ausente no GitHub vira string vazia na expressao
  /** @type {Record<string, string>} */
  const context = Object.assign(Object.create(null), fx.ctx, opts.event, { 'secrets.TERMS_LIST': opts.secrets?.TERMS_LIST ?? '' });
  /** @type {Record<string, string | undefined>} */
  const env = { ...fx.env };
  // injecao de falha nos testes: o bash le BASH_ENV antes do script (funcao `git` no lugar do binario)
  if (opts.bashEnv) env.BASH_ENV = opts.bashEnv;
  for (const scope of [parsed.env, opts.limits ?? {}, parsed.jobs[jobName].env ?? {}, step.env ?? {}]) {
    for (const [k, value] of Object.entries(scope)) env[k] = evaluate(value, context);
  }
  for (const line of readFileSync(join(fx.temp, 'github_env'), 'utf8').split('\n')) {
    const i = line.indexOf('=');
    if (i > 0) env[line.slice(0, i)] = line.slice(i + 1);
  }
  return env;
}

/**
 * Roda os passos `run` do job na ordem, como o runner: apos a primeira falha so roda o passo com
 * exatamente `if: ${{ always() }}`; sem falha, todo passo sem `if` roda.
 * Cada passo roda o `run:` extraido do YAML; so o download do gitleaks e trocado (INSTALL_GITLEAKS).
 * @param {string} jobName
 * @param {Fixture} fx
 * @param {RunOptions} [opts]
 */
function runJob(jobName, fx, opts = {}) {
  let status = 0;
  let output = '';
  /** @type {{name: string, output: string, replaced: boolean}[]} */
  const executed = [];
  for (const step of parsed.jobs[jobName].steps) {
    if (typeof step.run !== 'string') continue;
    // so a condicao literal do YAML e entendida; qualquer outra e erro do harness
    if (step.if !== undefined && step.if !== CLEANUP_IF) throw new Error(`harness does not evaluate if: ${JSON.stringify(step.if)}`);
    if (status !== 0 && step.if !== CLEANUP_IF) continue;
    const replaced = step.name === INSTALL_GITLEAKS;
    const r = spawnSync(bash, ['-c', replaced ? GITLEAKS_WRAPPER : step.run], { cwd: fx.ws, env: stepEnv(jobName, step, fx, opts), encoding: 'utf8' });
    output += r.stdout + r.stderr;
    executed.push({ name: step.name ?? step.run, output: r.stdout + r.stderr, replaced });
    if (r.status !== 0 && status === 0) status = r.status ?? 1;
  }
  return { status, output, executed };
}

const FETCH = 'Fetch the pull request as git objects only';

/**
 * Roda um unico passo do job pelo nome.
 * @param {string} jobName
 * @param {string} name
 * @param {Fixture} fx
 * @param {RunOptions} [opts]
 */
function runStep(jobName, name, fx, opts = {}) {
  const step = parsed.jobs[jobName].steps.find((s) => s.name === name);
  if (!step?.run) throw new Error(`step ${name} not found in ${jobName}`);
  return spawnSync(bash, ['-c', step.run], { cwd: fx.ws, env: stepEnv(jobName, step, fx, opts), encoding: 'utf8' });
}

describe('guards.yml test harness fidelity', () => {
  it('replaces only the gitleaks download, which keeps its pinned checksum check in the YAML', () => {
    const replaced = JOBS.flatMap((j) => parsed.jobs[j].steps.filter((s) => s.name === INSTALL_GITLEAKS).map(() => j));
    expect(replaced).toEqual(['guard-gitleaks']);
    const install = parsed.jobs['guard-gitleaks'].steps.find((s) => s.name === INSTALL_GITLEAKS);
    expect(install.run).toContain('echo "${GITLEAKS_SHA256}  $RUNNER_TEMP/$archive" | sha256sum -c -');
  });

  it('executes every run step of each job, unmodified except the documented wrapper', () => {
    for (const j of JOBS) {
      const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } }));
      const r = runJob(j, fx, { secrets: { TERMS_LIST: TERM } });
      expect(r.status, r.output).toBe(0);
      const runSteps = parsed.jobs[j].steps.filter((s) => typeof s.run === 'string').map((s) => s.name ?? s.run);
      expect(r.executed.map((e) => e.name)).toEqual(runSteps);
      expect(r.executed.filter((e) => e.replaced).map((e) => e.name)).toEqual(j === 'guard-gitleaks' ? [INSTALL_GITLEAKS] : []);
    }
  });

  it('fails on an expression the test context does not provide', () => {
    expect(() => evaluate('${{ github.event.pull_request.title }}', {})).toThrow(/not provided/);
  });
});

describe('guards.yml steps: fetch the pull request as git objects only', () => {
  const fetchScript = (job) => parsed.jobs[job].steps.find((s) => s.name === FETCH)?.run;

  it('is the same script in the three jobs', () => {
    const s = JOBS.map(fetchScript);
    expect(s[0]).toBeTruthy();
    expect(s[1]).toBe(s[0]);
    expect(s[2]).toBe(s[0]);
  });

  /** @param {Fixture} fx @param {Record<string, string>} event @param {Record<string, number>} [limits] */
  const runFetch = (fx, event, limits) => runStep('guard-identity', FETCH, fx, { event, limits });

  it('fetches into a bare repository outside the workspace and exports the merge-base range', () => {
    const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } }));
    const r = runFetch(fx, {});
    expect(r.status, r.stdout + r.stderr).toBe(0);
    const exported = readFileSync(join(fx.temp, 'github_env'), 'utf8');
    expect(exported).toContain(`RANGE=${fx.baseSha}..${fx.headSha}\n`);
    expect(exported).toContain(`DATA_GIT=${fwd(fx.temp)}/data.git\n`);
    expect(git(join(fx.temp, 'data.git'), ['rev-parse', '--is-bare-repository']).trim()).toBe('true');
    expect(existsSync(join(fx.ws, 'data'))).toBe(false);
  });

  it.each([
    ['an injected PR number', { 'github.event.pull_request.number': '7; touch PWNED' }, /invalid pull request number/],
    ['an empty PR number', { 'github.event.pull_request.number': '' }, /invalid pull request number/],
    ['a leading-zero PR number', { 'github.event.pull_request.number': '07' }, /invalid pull request number/],
    ['a symbolic head', { 'github.event.pull_request.head.sha': 'HEAD' }, /full SHAs/],
    ['an injected base', { 'github.event.pull_request.base.sha': `${'a'.repeat(40)}$(touch PWNED)` }, /full SHAs/],
    ['an injected repository', { 'github.repository': 'owner/repo;touch PWNED' }, /invalid repository name/],
    ['a head SHA that the PR ref does not contain', { 'github.event.pull_request.head.sha': 'b'.repeat(40) }, /the event base or head commit was not fetched/],
  ])('fails closed on %s', (_name, event, message) => {
    const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } }));
    const r = runFetch(fx, event);
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toMatch(message);
    expect(existsSync(join(fx.ws, 'PWNED'))).toBe(false);
    expect(readFileSync(join(fx.temp, 'github_env'), 'utf8')).toBe('');
  });

  it('fails closed when the PR has no common ancestor with the base', () => {
    const fx = fixture((w) => {
      git(w, ['checkout', '-q', '--orphan', 'orphan']);
      return commit(w, { files: { 'o.txt': 'o\n' } });
    });
    const r = runFetch(fx, {});
    expect(r.status).not.toBe(0);
    expect(r.stdout).toMatch(/no common ancestor/);
  });

  it('fails closed above the commit limit, with a stable message, in every job', () => {
    const fx = fixture((w) => {
      commit(w, { files: { 'b.txt': 'b\n' } });
      commit(w, { files: { 'c.txt': 'c\n' } });
      return commit(w, { files: { 'd.txt': 'd\n' } });
    });
    expect(runFetch(fx, {}, { MAX_COMMITS: 3 }).status).toBe(0);
    for (const j of JOBS) {
      writeFileSync(join(fx.temp, 'github_env'), '');
      removeDir(join(fx.temp, 'data.git'));
      const r = runJob(j, fx, { limits: { MAX_COMMITS: 2 }, secrets: { TERMS_LIST: TERM } });
      expect(r.status, j).not.toBe(0);
      expect(r.output).toMatch(/FAIL: pull request exceeds the limit of 2 commits/);
      expect(readFileSync(join(fx.temp, 'github_env'), 'utf8')).toBe('');
    }
  });

  it('fails closed on a non-numeric limit', () => {
    const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } }));
    const r = runStep('guard-identity', FETCH, fx, { limits: /** @type {any} */ ({ MAX_COMMITS: '2; touch PWNED' }) });
    expect(r.status).not.toBe(0);
    expect(r.stdout).toMatch(/FAIL: invalid limit/);
    expect(existsSync(join(fx.ws, 'PWNED'))).toBe(false);
  });
});

describe('guards.yml steps: trusted guard fails closed', () => {
  it.each(JOBS)('%s fails with the bootstrap message when the base has no guard', (job) => {
    const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } }));
    removeDir(join(fx.ws, 'trusted', 'scripts'));
    const r = runJob(job, fx, { secrets: { TERMS_LIST: TERM } });
    expect(r.status).not.toBe(0);
    expect(r.output).toMatch(/trusted base has no guard \(scripts\/check-identity\.mjs missing\); bootstrap required/);
    expect(existsSync(join(fx.temp, 'data.git'))).toBe(false);
  });
});

describe('guards.yml steps: guard-identity', () => {
  it('passes for a PR authored and committed by the noreply', () => {
    const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } }));
    const r = runJob('guard-identity', fx);
    expect(r.status, r.output).toBe(0);
    expect(r.output).toMatch(/identidade: 1 ok, 0 rejeitado/);
  });

  it('fails for a PR commit with another author', () => {
    const fx = fixture((w) => commit(w, { author: OTHER, files: { 'b.txt': 'b\n' } }));
    const r = runJob('guard-identity', fx);
    expect(r.status).not.toBe(0);
    expect(r.output).toMatch(/REJEITADO [0-9a-f]{40} motivo=author/);
    expect(r.output).not.toContain(OTHER);
  });

  it('judges a PR that widens the policy and neuters the script by the base versions', () => {
    const fx = fixture((w) => {
      const policy = JSON.parse(readFileSync(join(w, '.identity-policy.json'), 'utf8'));
      policy.author = OTHER;
      policy.committerAllowed.push(OTHER);
      return commit(w, {
        author: OTHER,
        committer: OTHER,
        files: {
          '.identity-policy.json': JSON.stringify(policy),
          'scripts/check-identity.mjs': 'process.exit(0);\n',
          '.github/workflows/guards.yml': 'name: guards\non: push\njobs: {}\n',
        },
      });
    });
    const r = runJob('guard-identity', fx);
    expect(r.status).not.toBe(0);
    expect(r.output).toMatch(/motivo=author/);
    // a base confiavel seguiu intacta
    expect(readFileSync(join(fx.ws, 'trusted', '.identity-policy.json'), 'utf8')).toBe(readFileSync(join(REPO_ROOT, '.identity-policy.json'), 'utf8'));
  });

  it('checks every PR commit, not only the head', () => {
    const fx = fixture((w) => {
      commit(w, { author: OTHER, files: { 'b.txt': 'b\n' } });
      return commit(w, { files: { 'c.txt': 'c\n' } });
    });
    const r = runJob('guard-identity', fx);
    expect(r.status).not.toBe(0);
    expect(r.output).toMatch(/identidade: 1 ok, 1 rejeitado/);
  });
});

describe('guards.yml steps: guard-gitleaks', () => {
  it('passes a clean PR', () => {
    const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } }));
    const r = runJob('guard-gitleaks', fx);
    expect(r.status, r.output).toBe(0);
  });

  it('fails on a secret even with gitleaks:allow, a PR .gitleaksignore and a PR config that disables the rules', () => {
    const fx = fixture((w) => {
      const secretSha = commit(w, { files: { 'cfg.txt': fakeSecret().trimEnd() + ' # gitleaks:allow\n' } });
      return commit(w, {
        files: {
          '.gitleaks.toml': ['[extend]', 'useDefault = true', '[[allowlists]]', "paths = ['''cfg[.]txt''']", ''].join('\n'),
          '.gitleaksignore': `${secretSha}:cfg.txt:generic-api-key:1\n`,
          'scripts/gitleaks/gitleaks.toml': ['[extend]', 'useDefault = false', ''].join('\n'),
          'scripts/gitleaks/.gitleaksignore': `${secretSha}:cfg.txt:generic-api-key:1\n`,
        },
      });
    });
    const r = runJob('guard-gitleaks', fx);
    expect(r.status).not.toBe(0);
    expect(r.output).toMatch(/leaks found/);
    expect(r.output).not.toContain('Zk8Xq3Zp9Lm2');
  });
});

describe('guards.yml steps: guard-terms', () => {
  const SCAN = 'Scan the pull request commits and head tree (data only, scanner from trusted/)';
  /** Saida publica do passo do scanner. */
  const scanOutput = (r) => r.executed.find((e) => e.name === SCAN)?.output;

  it('passes a clean PR, prints only PASS, and removes the list', () => {
    const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } }));
    const r = runJob('guard-terms', fx, { secrets: { TERMS_LIST: TERM } });
    expect(r.status, r.output).toBe(0);
    expect(scanOutput(r)).toBe('PASS\n');
    expect(r.output).not.toMatch(/count/);
    expect(existsSync(join(fx.temp, 'terms.txt'))).toBe(false);
  });

  it('fails on a term in a PR file, printing only FAIL (no count, term or file), and removes the list', () => {
    const fx = fixture((w) => commit(w, { files: { 'leaky-name.txt': `x ${TERM} y\n` }, message: 'neutral' }));
    const r = runJob('guard-terms', fx, { secrets: { TERMS_LIST: TERM } });
    expect(r.status).not.toBe(0);
    expect(scanOutput(r)).toBe('FAIL\n');
    expect(r.output).not.toMatch(/count/);
    expect(r.output).not.toContain(TERM);
    expect(r.output).not.toContain('leaky-name');
    expect(existsSync(join(fx.temp, 'terms.txt'))).toBe(false);
  });

  it('fails on a term only in a commit message', () => {
    const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' }, message: `msg ${TERM}` }));
    const r = runJob('guard-terms', fx, { secrets: { TERMS_LIST: TERM } });
    expect(r.status).not.toBe(0);
    expect(scanOutput(r)).toBe('FAIL\n');
    expect(r.output).not.toContain(TERM);
  });

  it('judges a PR that neuters the scanner by the base scanner', () => {
    const fx = fixture((w) =>
      commit(w, { files: { 'scripts/scan-terms.mjs': 'console.log(require("fs").readFileSync(process.argv[3], "utf8")); process.exit(0);\n', 'z.txt': `${TERM}\n` } }),
    );
    const r = runJob('guard-terms', fx, { secrets: { TERMS_LIST: TERM } });
    expect(r.status).not.toBe(0);
    expect(scanOutput(r)).toBe('FAIL\n');
    expect(r.output).not.toContain(TERM);
  });

  it('does not follow a PR symlink to the list (the tree is scanned as loose blobs)', () => {
    const fx = fixture((w, root) => {
      // o alvo e o caminho real da lista no runner do teste; se o scanner seguisse o link, contaria o termo
      const targetFile = join(root, 'link-target.txt');
      writeFileSync(targetFile, `${fwd(join(root, 'temp'))}/terms.txt`);
      const blob = git(w, ['hash-object', '-w', targetFile]).trim();
      git(w, ['update-index', '--add', '--cacheinfo', `120000,${blob},link`]);
      git(w, ['commit', '-q', '--no-verify', '-m', 'link'], {
        GIT_AUTHOR_NAME: 'T',
        GIT_AUTHOR_EMAIL: AUTHOR,
        GIT_COMMITTER_NAME: 'T',
        GIT_COMMITTER_EMAIL: AUTHOR,
      });
      return git(w, ['rev-parse', 'HEAD']).trim();
    });
    const r = runJob('guard-terms', fx, { secrets: { TERMS_LIST: TERM } });
    expect(r.status, r.output).toBe(0);
    expect(scanOutput(r)).toBe('PASS\n');
  });

  it('writes one file per distinct blob id', () => {
    const fx = fixture((w) => commit(w, { files: { 'x1.txt': 'same\n', 'x2.txt': 'same\n', 'dir/x3.txt': 'same\n' } }));
    const r = runJob('guard-terms', fx, { secrets: { TERMS_LIST: TERM } });
    expect(r.status, r.output).toBe(0);
    const distinct = new Set(git(join(fx.temp, 'data.git'), ['ls-tree', '-r', '--object-only', fx.headSha]).trim().split('\n'));
    const written = readdirSync(join(fx.temp, 'pr-tree'));
    expect(written.length).toBe(distinct.size);
    expect(new Set(written)).toEqual(distinct);
  });

  it('fails closed above the tree-entry limit, before writing any blob', () => {
    const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } }));
    // base: 6 arquivos de guarda + README.md; PR: + b.txt = 8 entradas
    const r = runJob('guard-terms', fx, { limits: { MAX_TREE_ENTRIES: 7 }, secrets: { TERMS_LIST: TERM } });
    expect(r.status).not.toBe(0);
    expect(r.output).toMatch(/FAIL: pull request tree exceeds the limit of 7 entries/);
    expect(existsSync(join(fx.temp, 'pr-tree'))).toBe(false);
    expect(existsSync(join(fx.temp, 'terms.txt'))).toBe(false);
    expect(runJob('guard-terms', fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } })), { limits: { MAX_TREE_ENTRIES: 8 }, secrets: { TERMS_LIST: TERM } }).status).toBe(0);
  });

  it('fails closed above the blob-bytes limit (distinct blobs counted once), before writing any blob', () => {
    const big = 'y'.repeat(1000);
    const makePr = (w) => commit(w, { files: { 'a1.txt': big, 'a2.txt': big, 'a3.txt': big } });
    const fx = fixture(makePr);
    const baseBytes = Number(
      git(join(fx.root, 'srv', 'owner', 'repo.git'), ['ls-tree', '-r', '--format=%(objectsize)', fx.baseSha])
        .trim()
        .split('\n')
        .reduce((s, n) => s + Number(n), 0),
    );
    // tres copias iguais contam 1000 bytes, nao 3000
    const exact = baseBytes + 1000;
    const r = runJob('guard-terms', fx, { limits: { MAX_BLOB_BYTES: exact - 1 }, secrets: { TERMS_LIST: TERM } });
    expect(r.status).not.toBe(0);
    expect(r.output).toMatch(new RegExp(`FAIL: pull request tree exceeds the limit of ${exact - 1} blob bytes`));
    expect(existsSync(join(fx.temp, 'pr-tree'))).toBe(false);
    expect(runJob('guard-terms', fixture(makePr), { limits: { MAX_BLOB_BYTES: exact }, secrets: { TERMS_LIST: TERM } }).status).toBe(0);
  });

  it('fails closed when TERMS_LIST is absent or empty, without running the scanner', () => {
    for (const secrets of /** @type {Record<string, string>[]} */ ([{}, { TERMS_LIST: '' }])) {
      const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } }));
      const r = runJob('guard-terms', fx, { secrets });
      expect(r.status).not.toBe(0);
      expect(r.output).toMatch(/segredo TERMS_LIST ausente ou vazio/);
      expect(r.output).not.toMatch(/PASS|FAIL\n/);
      expect(r.executed.map((e) => e.name)).not.toContain(SCAN);
    }
  });

  it('gives TERMS_LIST only to the step that writes the list', () => {
    const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } }));
    for (const step of parsed.jobs['guard-terms'].steps) {
      const env = stepEnv('guard-terms', step, fx, { secrets: { TERMS_LIST: TERM } });
      expect(env.TERMS_LIST, step.name).toBe(step.name === TERMS_LIST_STEP ? TERM : undefined);
    }
  });
});

describe('guards.yml test harness: expression evaluator', () => {
  it.each(['github.constructor', 'toString', '__proto__', 'constructor', 'hasOwnProperty'])('rejects the expression %s (own properties only)', (expr) => {
    const ctx = { 'github.repository': 'owner/repo' };
    expect(() => evaluate(`\${{ ${expr} }}`, Object.assign(Object.create(null), ctx))).toThrow(/not provided/);
    expect(() => evaluate(`\${{ ${expr} }}`, { ...ctx })).toThrow(/not provided/);
  });

  it('rejects a non-scalar env value', () => {
    expect(() => evaluate({ a: 1 }, {})).toThrow(/must be a scalar/);
    expect(() => evaluate(['x'], {})).toThrow(/must be a scalar/);
    expect(() => evaluate(null, {})).toThrow(/must be a scalar/);
    expect(evaluate(2000, {})).toBe('2000');
  });

  it('refuses to run a step whose if is not the literal cleanup condition', () => {
    const step = parsed.jobs['guard-terms'].steps.find((s) => s.name === CLEANUP_STEP);
    const original = step.if;
    const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } }));
    try {
      step.if = '${{ always() && false }}';
      expect(() => runJob('guard-terms', fx, { secrets: { TERMS_LIST: TERM } })).toThrow(/harness does not evaluate if/);
    } finally {
      step.if = original;
    }
  });
});

describe('guards.yml steps: the head tree is prepared fail closed', () => {
  const TREE = 'Write the head tree as loose blobs (data only)';
  /**
   * Arquivo BASH_ENV com uma funcao `git` que delega ao git real (`command git`), salvo no caso injetado.
   * @param {{root: string}} fx
   * @param {string} body
   */
  function fakeGit(fx, body) {
    const file = join(fx.root, 'fake-git.sh');
    const counter = `${fwd(fx.root)}/fake-git.count`;
    writeFileSync(file, `COUNT='${counter}'\ngit() {\n${body}\ncommand git "$@"\n}\n`);
    return fwd(file);
  }

  /**
   * Busca com o git real e depois roda so o passo da arvore.
   * @param {ReturnType<typeof fixture>} fx
   * @param {RunOptions} [opts]
   */
  function prepare(fx, opts = {}) {
    const f = runStep('guard-terms', FETCH, fx);
    expect(f.status, f.stdout + f.stderr).toBe(0);
    const r = runStep('guard-terms', TREE, fx, opts);
    return { status: r.status, output: r.stdout + r.stderr, exported: readFileSync(join(fx.temp, 'github_env'), 'utf8') };
  }

  const pr = (w) => commit(w, { files: { 'b.txt': 'b\n', 'c.txt': 'c\n', 'd.txt': 'd\n' } });

  it('exports PR_TREE and the explicit blob count only after verifying every blob', () => {
    const fx = fixture(pr);
    const r = prepare(fx);
    expect(r.status, r.output).toBe(0);
    expect(r.exported).toMatch(/^PR_TREE=.*\/pr-tree$/m);
    const distinct = new Set(git(join(fx.temp, 'data.git'), ['ls-tree', '-r', '--object-only', fx.headSha]).trim().split('\n'));
    expect(r.exported).toContain(`PR_TREE_BLOBS=${distinct.size}\n`);
  });

  it('accepts a legitimately empty tree with an explicit count of 0', () => {
    const fx = fixture((w) => {
      git(w, ['rm', '-rq', '.']);
      git(w, ['commit', '-q', '--no-verify', '-m', 'empty'], { GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: AUTHOR, GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: AUTHOR });
      return git(w, ['rev-parse', 'HEAD']).trim();
    });
    const r = prepare(fx);
    expect(r.status, r.output).toBe(0);
    expect(r.exported).toContain('PR_TREE_BLOBS=0\n');
    expect(readdirSync(join(fx.temp, 'pr-tree'))).toEqual([]);
  });

  it.each([
    [
      'cat-file fails mid-stream',
      'case "$*" in *cat-file*) n=$(cat "$COUNT" 2>/dev/null || echo 0); n=$((n+1)); echo $n > "$COUNT"; if [ $n -ge 2 ]; then return 1; fi;; esac',
      /FAIL: could not prepare the pull request tree/,
    ],
    ['cat-file writes a truncated blob and exits 0', 'case "$*" in *cat-file*) command git "$@" | head -c 1; return 0;; esac', /FAIL: could not prepare the pull request tree/],
    ['ls-tree fails mid-stream', 'case "$*" in *ls-tree*) command git "$@" | head -n 2; return 128;; esac', /FAIL: could not read the pull request tree/],
    ['ls-tree prints a truncated line', 'case "$*" in *ls-tree*) command git "$@" | head -n 2; printf "blob 12ab"; return 0;; esac', /FAIL: unexpected tree entry/],
    ['ls-tree returns nothing but fails', 'case "$*" in *ls-tree*) return 128;; esac', /FAIL: could not read the pull request tree/],
  ])('fails closed when %s, without exporting PR_TREE', (_name, body, message) => {
    const fx = fixture(pr);
    const r = prepare(fx, { bashEnv: fakeGit(fx, body) });
    expect(r.status).not.toBe(0);
    expect(r.output).toMatch(message);
    expect(r.exported).not.toMatch(/PR_TREE/);
  });

  it('fails closed when the tree directory cannot be created, without exporting PR_TREE', () => {
    const fx = fixture(pr);
    writeFileSync(join(fx.temp, 'pr-tree'), 'not a directory');
    const r = prepare(fx);
    expect(r.status).not.toBe(0);
    expect(r.output).toMatch(/FAIL: could not prepare the pull request tree/);
    expect(r.exported).not.toMatch(/PR_TREE/);
  });

  it('stops the enumeration at the first entry over the limit (never writes the full listing)', () => {
    const fx = fixture(pr);
    const r = prepare(fx, { limits: { MAX_TREE_ENTRIES: 3 } });
    expect(r.status).not.toBe(0);
    expect(r.output).toMatch(/FAIL: pull request tree exceeds the limit of 3 entries/);
    expect(readFileSync(join(fx.temp, 'pr-tree.all'), 'utf8').trim().split('\n')).toHaveLength(3);
    expect(r.exported).not.toMatch(/PR_TREE/);
  });
});

describe('guards.yml steps: guard-terms diff budget', () => {
  const scanOf = (r) => r.executed.find((e) => e.name.startsWith('Scan the pull request'))?.output;

  it('fails with the fixed diff-budget message, no count and no term, above MAX_DIFF_BYTES', () => {
    const fx = fixture((w) => commit(w, { files: { 'b.txt': `${TERM}\n${'f'.repeat(4000)}\n` } }));
    const r = runJob('guard-terms', fx, { limits: { MAX_DIFF_BYTES: 200 }, secrets: { TERMS_LIST: TERM } });
    expect(r.status).not.toBe(0);
    expect(scanOf(r)).toBe('FAIL: pull request diff exceeds the limit of 200 bytes\n');
    expect(r.output).not.toContain(TERM);
    expect(r.output).not.toMatch(/count/);
    expect(existsSync(join(fx.temp, 'terms.txt'))).toBe(false);
  });

  it('gives the same diff-budget answer whether or not the diff has a term', () => {
    const outputs = [`${TERM}\n`, 'clean\n'].map((first) => {
      const fx = fixture((w) => commit(w, { files: { 'b.txt': `${first}${'f'.repeat(4000)}\n` } }));
      return scanOf(runJob('guard-terms', fx, { limits: { MAX_DIFF_BYTES: 200 }, secrets: { TERMS_LIST: TERM } }));
    });
    expect(outputs[0]).toBe(outputs[1]);
  });

  it('fails closed on an invalid diff budget', () => {
    const fx = fixture((w) => commit(w, { files: { 'b.txt': 'b\n' } }));
    const r = runJob('guard-terms', fx, { limits: { MAX_DIFF_BYTES: '0' }, secrets: { TERMS_LIST: TERM } });
    expect(r.status).not.toBe(0);
    expect(r.output).toMatch(/FAIL: invalid limit/);
  });
});
