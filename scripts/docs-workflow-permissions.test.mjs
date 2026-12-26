// Asserts the per-job permissions of .github/workflows/docs.yml with a strict, fail-closed reader.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const real = readFileSync(fileURLToPath(new URL('../.github/workflows/docs.yml', import.meta.url)), 'utf8');

// Strict reader for the YAML subset the workflow uses, with no dependency. It fails closed: any
// form it cannot read with confidence (flow maps, anchors, aliases, merge or complex keys,
// expressions, write-all/read-all, duplicate keys, tabs, odd or unexpected indentation, a
// permissions/scope key or a checkout outside the places it parses) throws instead of being skipped.

/** @returns {never} */
function fail(n, why) {
  throw new Error(`docs.yml line ${n}: ${why}`);
}

// Removes a trailing comment (a # at the start or after whitespace, outside quotes).
function stripComment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === q) q = null;
    } else if (c === '"' || c === "'") q = c;
    else if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).trimEnd();
  }
  return s.trimEnd();
}

const KEY = /^(["']?)([A-Za-z0-9_.-]+)\1\s*:(?:\s+(.*))?$/;
const unquote = (v) => (/^(["'])(.*)\1$/.exec(v)?.[2] ?? v);

// Lines that carry structure: no blanks, no comments, no block scalar content.
function structuralLines(text) {
  const out = [];
  let scalar = null; // indent of the key that opened a block scalar
  text.split('\n').forEach((raw, i) => {
    const n = i + 1;
    const line = raw.replace(/\r$/, '');
    const indent = line.length - line.replace(/^ +/, '').length;
    const rest = line.slice(indent);
    if (scalar !== null) {
      if (rest.trim() === '' || indent > scalar) return;
      scalar = null;
    }
    if (rest.trim() === '' || rest.trimStart().startsWith('#')) return;
    if (/^[ \t]*\t/.test(line)) fail(n, 'tab in indentation');
    if (indent % 2) fail(n, 'odd indentation');
    const t = stripComment(rest);
    if (/^\?(\s|$)/.test(t) || /^(-\s+)*<<\s*:/.test(t)) fail(n, 'complex or merge key is not supported');
    if (/^(-\s+)*(&|\*)\S/.test(t) || /:\s+(&|\*)\S/.test(t)) fail(n, 'anchor or alias is not supported');
    if (/^(-\s+)*(["']?)[A-Za-z0-9_.-]+\2\s*:\s*[|>][-+0-9]*$/.test(t)) scalar = indent;
    out.push({ n, indent, text: t });
  });
  return out;
}

// Index just past the lines nested under ls[i].
function end(ls, i) {
  let j = i + 1;
  while (j < ls.length && ls[j].indent > ls[i].indent) j++;
  return j;
}

function key(l, what) {
  const m = KEY.exec(l.text);
  if (!m) fail(l.n, `expected a ${what} key, got "${l.text}"`);
  return { name: m[2], value: m[3] ?? '' };
}

function readPermissions(ls, i, used) {
  const l = ls[i];
  used.add(l.n);
  const { value } = key(l, 'permissions');
  if (/^(["']?)(read-all|write-all)\1$/.test(value)) fail(l.n, `permissions: ${unquote(value)} is not accepted`);
  if (value !== '') fail(l.n, `unsupported permissions form "${value}" (only a block map is read)`);
  /** @type {Record<string, string>} */
  const p = {};
  const stop = end(ls, i);
  if (stop === i + 1) fail(l.n, 'empty permissions block');
  for (let j = i + 1; j < stop; j++) {
    const e = ls[j];
    if (e.indent !== l.indent + 2) fail(e.n, 'unexpected indentation in permissions block');
    const m = /^(["']?)([a-z-]+)\1\s*:\s+(["']?)(read|write|none)\3$/.exec(e.text);
    if (!m) fail(e.n, `unsupported permission entry "${e.text}"`);
    if (m[2] in p) fail(e.n, `duplicate permission key ${m[2]}`);
    p[m[2]] = m[4];
    used.add(e.n);
  }
  return p;
}

function readCheckouts(ls, i, used) {
  const steps = ls[i];
  if (key(steps, 'steps').value !== '') fail(steps.n, 'steps must be a block sequence');
  const out = [];
  const stop = end(ls, i);
  for (let j = i + 1; j < stop; j = end(ls, j)) {
    const item = ls[j];
    if (item.indent !== steps.indent + 2 || !item.text.startsWith('- ')) fail(item.n, 'unexpected step layout');
    // The step's own keys: the item line (after "- ") and lines at item indent + 2.
    const props = [{ ...item, text: item.text.slice(2), indent: item.indent + 2 }];
    const last = end(ls, j);
    for (let k = j + 1; k < last; k++) if (ls[k].indent === item.indent + 2) props.push({ ...ls[k], idx: k });
    props[0].idx = j;
    const usesLines = props.filter((p) => KEY.exec(p.text)?.[2] === 'uses');
    if (usesLines.length > 1) fail(usesLines[1].n, 'duplicate uses key');
    const uses = usesLines[0];
    if (!uses || !/^actions\/checkout@/.test(unquote(KEY.exec(uses.text)?.[3] ?? ''))) continue;
    used.add(uses.n);
    const withs = props.filter((p) => KEY.exec(p.text)?.[2] === 'with');
    if (withs.length > 1) fail(withs[1].n, 'duplicate with key');
    let persist = null;
    if (withs.length) {
      const w = withs[0];
      if (key(w, 'with').value !== '') fail(w.n, 'checkout with: must be a block map');
      for (let k = w.idx + 1; k < end(ls, w.idx); k++) {
        if (ls[k].indent !== w.indent + 2) fail(ls[k].n, 'unexpected indentation in checkout with');
        const { name, value } = key(ls[k], 'input');
        if (name !== 'persist-credentials') continue;
        if (persist !== null) fail(ls[k].n, 'duplicate persist-credentials');
        persist = value;
        used.add(ls[k].n);
      }
    }
    out.push({ n: item.n, persistCredentials: persist });
  }
  return out;
}

function parseWorkflow(text) {
  const ls = structuralLines(text);
  const used = new Set();
  const seen = new Set();
  /** @type {Record<string, string> | null} */
  let top = null;
  /** @type {Record<string, { permissions: Record<string, string> | null, checkouts: { n: number, persistCredentials: string | null }[] }>} */
  const jobs = {};
  for (let i = 0; i < ls.length; i = end(ls, i)) {
    const l = ls[i];
    if (l.indent !== 0) fail(l.n, 'unexpected indentation at top level');
    const { name, value } = key(l, 'top-level');
    if (seen.has(name)) fail(l.n, `duplicate top-level key ${name}`);
    seen.add(name);
    if (name === 'permissions') top = readPermissions(ls, i, used);
    if (name !== 'jobs') continue;
    if (value !== '') fail(l.n, 'jobs must be a block map');
    for (let j = i + 1; j < end(ls, i); j = end(ls, j)) {
      const jl = ls[j];
      if (jl.indent !== 2) fail(jl.n, 'unexpected indentation for a job');
      const job = key(jl, 'job');
      if (job.name in jobs) fail(jl.n, `duplicate job ${job.name}`);
      if (job.value !== '') fail(jl.n, `job ${job.name} must be a block map`);
      /** @type {(typeof jobs)[string]} */
      const entry = { permissions: null, checkouts: [] };
      jobs[job.name] = entry;
      const props = new Set();
      for (let k = j + 1; k < end(ls, j); k = end(ls, k)) {
        const pl = ls[k];
        if (pl.indent !== 4) fail(pl.n, `unexpected indentation in job ${job.name}`);
        const p = key(pl, 'job property');
        if (props.has(p.name)) fail(pl.n, `duplicate key ${p.name} in job ${job.name}`);
        props.add(p.name);
        if (p.name === 'permissions') entry.permissions = readPermissions(ls, k, used);
        if (p.name === 'steps') entry.checkouts = readCheckouts(ls, k, used);
      }
    }
  }
  // Anything that looks like permissions, a scope key or a checkout and was not read above.
  for (const l of ls) {
    if (used.has(l.n)) continue;
    if (/\bpermissions\b/.test(l.text)) fail(l.n, 'permissions in a form or place that is not read');
    if (/(^|[\s{,"'])(pages|id-token|contents)["']?\s*:/.test(l.text)) fail(l.n, 'permission scope outside a permissions block');
    if (/actions\/checkout@/.test(l.text) || /persist-credentials/.test(l.text)) fail(l.n, 'checkout in a form that is not read');
  }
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
      if (c.persistCredentials !== 'false') v.push(`${name}: checkout must set persist-credentials: false`);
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
      for (const c of job.checkouts) expect(c.persistCredentials, name).toBe('false');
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
      /unsupported permissions form/,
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
      /unsupported permissions form/,
    ],
    [
      'a duplicate permission key',
      mutate(deployPerms, '      contents: read\n      pages: write\n      id-token: write\n      pages: none\n'),
      /duplicate/,
    ],
    [
      'a duplicate job permissions block',
      mutate(verifyPerms, '    permissions:\n      contents: read\n    permissions:\n      pages: write\n    steps:\n      - name: Checkout'),
      /duplicate/,
    ],
    [
      'a tab in the indentation',
      mutate(deployPerms, '      contents: read\n\t     pages: write\n      id-token: write\n'),
      /tab/,
    ],
    [
      'an odd indentation in a permissions block',
      mutate(deployPerms, '      contents: read\n       pages: write\n      id-token: write\n'),
      /indentation/,
    ],
    [
      'job properties at a non-standard indentation',
      mutate('  build:\n    runs-on: ubuntu-24.04\n', '  build:\n      permissions:\n        id-token: write\n      runs-on: ubuntu-24.04\n'),
      /unexpected indentation in job build/,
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
      /checkout in a form that is not read/,
    ],
  ];

  it.each(rejected)('rejects: %s', (_name, text, message) => {
    expect(() => assertWorkflow(text)).toThrow(message);
  });
});
