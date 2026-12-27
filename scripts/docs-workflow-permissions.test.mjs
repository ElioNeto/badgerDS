// Asserts the per-job permissions and checkouts of .github/workflows/docs.yml on the parsed
// workflow (yaml 2.9.1, strict: duplicate keys, parse errors and warnings, anchors and aliases fail).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isAlias, parseDocument, visit } from 'yaml';

const real = readFileSync(fileURLToPath(new URL('../.github/workflows/docs.yml', import.meta.url)), 'utf8');

// https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions#permissions
const SCOPES = new Set([
  'actions',
  'attestations',
  'checks',
  'contents',
  'deployments',
  'discussions',
  'id-token',
  'issues',
  'models',
  'packages',
  'pages',
  'pull-requests',
  'repository-projects',
  'security-events',
  'statuses',
]);
const LEVELS = new Set(['read', 'write', 'none']);

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function load(text) {
  const doc = parseDocument(text, { uniqueKeys: true, merge: false, prettyErrors: true });
  const problems = [...doc.errors, ...doc.warnings].map((e) => e.message);
  if (problems.length) throw new Error(`docs.yml YAML error: ${problems.join('; ')}`);
  visit(doc, {
    Node(_key, node) {
      if (isAlias(node) || ('anchor' in node && node.anchor)) throw new Error('docs.yml: anchor or alias is not supported');
    },
  });
  const wf = doc.toJS({ maxAliasCount: 0 });
  if (!isPlainObject(wf)) throw new Error('docs.yml: the workflow must be a mapping');
  return wf;
}

// A permissions value as a mapping of known scopes; undefined means "not declared".
function permissions(where, value) {
  if (value === undefined) return undefined;
  if (!isPlainObject(value)) {
    throw new Error(`${where}: permissions must be a mapping of scopes, got ${JSON.stringify(value)}`);
  }
  for (const [scope, level] of Object.entries(value)) {
    if (!SCOPES.has(scope)) throw new Error(`${where}: unknown permission scope ${JSON.stringify(scope)}`);
    if (!LEVELS.has(level)) throw new Error(`${where}: ${scope} must be read, write or none, got ${JSON.stringify(level)}`);
  }
  return /** @type {Record<string, string>} */ (value);
}

function parseWorkflow(text) {
  const wf = load(text);
  const top = permissions('workflow', wf.permissions) ?? null;
  if (!isPlainObject(wf.jobs)) throw new Error('docs.yml: jobs must be a mapping');
  /** @type {Record<string, { permissions: Record<string, string> | null, checkouts: { persistCredentials: unknown }[] }>} */
  const jobs = {};
  for (const [name, job] of Object.entries(wf.jobs)) {
    if (!isPlainObject(job)) throw new Error(`${name}: job must be a mapping`);
    const steps = job.steps ?? [];
    if (!Array.isArray(steps)) throw new Error(`${name}: steps must be a sequence`);
    const checkouts = [];
    for (const step of steps) {
      if (!isPlainObject(step)) throw new Error(`${name}: every step must be a mapping`);
      if (step.uses === undefined) continue;
      if (typeof step.uses !== 'string') throw new Error(`${name}: uses must be a string, got ${JSON.stringify(step.uses)}`);
      if (!step.uses.trim().startsWith('actions/checkout')) continue;
      if (step.with !== undefined && !isPlainObject(step.with)) throw new Error(`${name}: checkout with must be a mapping`);
      checkouts.push({ persistCredentials: step.with?.['persist-credentials'] });
    }
    jobs[name] = { permissions: permissions(name, job.permissions) ?? null, checkouts };
  }
  // Independent cross-check: every raw occurrence must be a checkout step read above.
  const raw = text.match(/actions\/checkout/g)?.length ?? 0;
  const found = Object.values(jobs).reduce((n, j) => n + j.checkouts.length, 0);
  if (raw !== found) throw new Error(`docs.yml: ${raw} occurrences of actions/checkout but ${found} checkout steps parsed`);
  return { top, jobs };
}

const sorted = (p) => JSON.stringify(Object.entries(p ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));
const same = (p, q) => p != null && sorted(p) === sorted(q);

// Returns the policy violations; parseWorkflow throws on any form it cannot read.
function violations(text) {
  const { top, jobs } = parseWorkflow(text);
  const v = [];
  const names = Object.keys(jobs);
  if (names.join() !== 'build,verify,deploy') v.push(`jobs must be build, verify, deploy (got ${names.join(', ')})`);
  if (!same(top, { contents: 'read' })) v.push('workflow default must be exactly contents: read');
  for (const [name, job] of Object.entries(jobs)) {
    const eff = job.permissions ?? top;
    if (name === 'deploy') {
      if (!same(job.permissions, { contents: 'read', pages: 'write', 'id-token': 'write' })) {
        v.push('deploy must declare exactly contents: read, pages: write, id-token: write');
      }
    } else {
      if (eff && ('pages' in eff || 'id-token' in eff)) v.push(`${name}: only deploy may have pages or id-token`);
      if (!same(eff, { contents: 'read' })) v.push(`${name}: permissions must be exactly contents: read`);
    }
    if (job.checkouts.length && eff?.contents !== 'read') v.push(`${name}: checks out without contents: read`);
    for (const c of job.checkouts) {
      if (c.persistCredentials !== false && c.persistCredentials !== 'false') {
        v.push(`${name}: checkout must set persist-credentials: false`);
      }
    }
  }
  return v;
}

function assertWorkflow(text) {
  const v = violations(text);
  if (v.length) throw new Error(v.join('\n'));
}

describe('docs.yml permissions', () => {
  const { top, jobs } = parseWorkflow(real);

  it('has the three expected jobs and a read-only workflow default', () => {
    expect(Object.keys(jobs)).toEqual(['build', 'verify', 'deploy']);
    expect(top).toEqual({ contents: 'read' });
  });

  it('only deploy has pages or id-token write', () => {
    for (const [name, job] of Object.entries(jobs)) {
      const p = job.permissions ?? top;
      if (name === 'deploy') expect(p).toEqual({ contents: 'read', pages: 'write', 'id-token': 'write' });
      else expect(p).toEqual({ contents: 'read' });
    }
  });

  it('every job that checks out has contents: read and persist-credentials: false', () => {
    for (const [name, job] of Object.entries(jobs)) {
      for (const c of job.checkouts) expect(c.persistCredentials, name).toBe(false);
      if (job.checkouts.length) expect((job.permissions ?? top)?.contents, name).toBe('read');
    }
    expect(Object.values(jobs).flatMap((j) => j.checkouts)).toHaveLength(3);
  });

  it('passes the full policy check', () => {
    expect(() => assertWorkflow(real)).not.toThrow();
  });
});

// In-memory fixtures: a minimal workflow with the same shape, then one regression per case.
const base = `name: docs
on:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@0000000000000000000000000000000000000000 # v7
        with:
          persist-credentials: false
      - run: |
          echo "permissions:"
          echo "  pages: write"
  verify:
    needs: build
    runs-on: ubuntu-24.04
    permissions:
      contents: read
    steps:
      - name: Checkout
        uses: actions/checkout@0000000000000000000000000000000000000000
        with:
          persist-credentials: false
  deploy:
    needs: [build, verify]
    runs-on: ubuntu-24.04
    permissions:
      contents: read
      pages: write
      id-token: write
    steps:
      - uses: actions/checkout@0000000000000000000000000000000000000000
        with:
          persist-credentials: false
`;

const CHECKOUT = 'actions/checkout@0000000000000000000000000000000000000000';
// Appended to the last job's steps (deploy, in the fixture and in the real file).
const extraCheckout = `      - name: >-\n          Checkout\n          again\n        uses: ${CHECKOUT}\n`;

function mutate(from, to) {
  if (!base.includes(from)) throw new Error(`fixture anchor not found: ${from}`);
  return base.replace(from, to);
}

const verifyPerms = '    permissions:\n      contents: read\n    steps:\n      - name: Checkout';
const deployPerms = '      contents: read\n      pages: write\n      id-token: write\n';

describe('workflow permissions checker fails closed', () => {
  it('accepts the base fixture', () => {
    expect(() => assertWorkflow(base)).not.toThrow();
  });

  const rejected = [
    [
      'verify adds pages: write after a comment line',
      mutate(verifyPerms, '    permissions:\n      contents: read\n      # needed later\n      pages: write\n    steps:\n      - name: Checkout'),
      /verify: only deploy may have pages or id-token/,
    ],
    [
      'build declares id-token: write in an inline map',
      mutate('  build:\n    runs-on: ubuntu-24.04\n', '  build:\n    runs-on: ubuntu-24.04\n    permissions: { contents: read, id-token: write }\n'),
      /build: only deploy may have pages or id-token/,
    ],
    [
      'a job uses permissions: write-all',
      mutate(verifyPerms, '    permissions: write-all\n    steps:\n      - name: Checkout'),
      /write-all/,
    ],
    [
      'a job uses permissions: read-all',
      mutate(verifyPerms, '    permissions: read-all\n    steps:\n      - name: Checkout'),
      /read-all/,
    ],
    ['deploy loses contents: read', mutate(deployPerms, '      pages: write\n      id-token: write\n'), /deploy must declare exactly/],
    [
      'a checkout without persist-credentials: false',
      mutate('        with:\n          persist-credentials: false\n  deploy:', '  deploy:'),
      /persist-credentials/,
    ],
    [
      'a checkout with persist-credentials: true',
      mutate('          persist-credentials: false\n  deploy:', '          persist-credentials: true\n  deploy:'),
      /persist-credentials/,
    ],
    [
      'permissions through an anchor and alias',
      mutate('permissions:\n  contents: read\n', 'x-ro: &ro\n  contents: read\npermissions: *ro\n'),
      /anchor or alias is not supported/,
    ],
    [
      'permissions from an expression',
      mutate(verifyPerms, '    permissions: ${{ fromJSON(vars.P) }}\n    steps:\n      - name: Checkout'),
      /verify: permissions must be a mapping of scopes/,
    ],
    [
      'a duplicate permission key',
      mutate(deployPerms, '      contents: read\n      pages: write\n      id-token: write\n      pages: none\n'),
      /YAML error: Map keys must be unique/,
    ],
    [
      'a duplicate job permissions block',
      mutate(verifyPerms, '    permissions:\n      contents: read\n    permissions:\n      pages: write\n    steps:\n      - name: Checkout'),
      /YAML error: Map keys must be unique/,
    ],
    [
      'a tab in the indentation',
      mutate(deployPerms, '      contents: read\n\t     pages: write\n      id-token: write\n'),
      /YAML error: Tabs/,
    ],
    [
      'an odd indentation in a permissions block',
      mutate(deployPerms, '      contents: read\n       pages: write\n      id-token: write\n'),
      /YAML error/,
    ],
    [
      'a job written at a non-standard (valid) indentation grants id-token',
      base.replace(
        /(?<=\n {2}build:\n)[\s\S]*?(?= {2}verify:)/,
        (b) => `      permissions:\n        id-token: write\n${b.replace(/^(?=.)/gm, '  ')}`,
      ),
      /build: only deploy may have pages or id-token/,
    ],
    [
      'a quoted permission key and value',
      mutate(verifyPerms, '    permissions:\n      "contents": read\n      \'pages\': "write"\n    steps:\n      - name: Checkout'),
      /verify: only deploy may have pages or id-token/,
    ],
    [
      'a checkout in a flow map',
      mutate(
        '      - uses: actions/checkout@0000000000000000000000000000000000000000\n        with:\n          persist-credentials: false\n',
        '      - { uses: actions/checkout@0000000000000000000000000000000000000000 }\n',
      ),
      /deploy: checkout must set persist-credentials: false/,
    ],
    [
      'a fourth checkout after a multi-line name, without persist-credentials',
      `${base}${extraCheckout}`,
      /persist-credentials/,
    ],
    [
      'a checkout with a folded uses scalar, without persist-credentials',
      `${base}      - name: Checkout folded\n        uses: >-\n          ${CHECKOUT}\n`,
      /persist-credentials/,
    ],
    [
      'a checkout with a quoted uses, without persist-credentials',
      `${base}      - uses: "${CHECKOUT}"\n`,
      /persist-credentials/,
    ],
    ['a parse error', `${base}  broken: [\n`, /YAML error/],
    [
      'an actions/checkout occurrence that is not a parsed checkout step',
      `${base}      - uses: some/action@0000000000000000000000000000000000000000\n        with:\n          ref: ${CHECKOUT}\n`,
      /4 occurrences of actions\/checkout but 3 checkout steps parsed/,
    ],
    ['a uses that is not a string', `${base}      - uses: [${CHECKOUT}]\n`, /uses must be a string/],
  ];

  it('rejects the real docs.yml with a fourth checkout after a multi-line name', () => {
    expect(real.endsWith('\n')).toBe(true);
    expect(() => assertWorkflow(`${real}${extraCheckout}`)).toThrow(/deploy: checkout must set persist-credentials: false/);
  });

  it.each(rejected)('rejects: %s', (_name, text, message) => {
    expect(() => assertWorkflow(text)).toThrow(message);
  });
});
