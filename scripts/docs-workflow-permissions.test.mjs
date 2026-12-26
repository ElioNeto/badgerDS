// Asserts the per-job permissions of .github/workflows/docs.yml (line-based parse, no YAML dependency).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const text = readFileSync(fileURLToPath(new URL('../.github/workflows/docs.yml', import.meta.url)), 'utf8');
const lines = text.split('\n');

function jobs() {
  const start = lines.findIndex((l) => l === 'jobs:');
  const out = {};
  let cur = null;
  for (const l of lines.slice(start + 1)) {
    const m = /^ {2}([a-z][\w-]*):\s*$/.exec(l);
    if (m) {
      cur = out[m[1]] = [];
    } else if (cur) cur.push(l);
  }
  return out;
}

function permissions(body) {
  const i = body.findIndex((l) => /^ {4}permissions:\s*$/.test(l));
  if (i < 0) return null; // inherits the workflow default
  const p = {};
  for (const l of body.slice(i + 1)) {
    const m = /^ {6}([\w-]+):\s*(\S+)\s*$/.exec(l);
    if (!m) break;
    p[m[1]] = m[2];
  }
  return p;
}

const top = (() => {
  const i = lines.findIndex((l) => l === 'permissions:');
  const p = {};
  for (const l of lines.slice(i + 1)) {
    const m = /^ {2}([\w-]+):\s*(\S+)\s*$/.exec(l);
    if (!m) break;
    p[m[1]] = m[2];
  }
  return p;
})();

describe('docs.yml permissions', () => {
  const all = jobs();

  it('has the three expected jobs and a read-only workflow default', () => {
    expect(Object.keys(all)).toEqual(['build', 'verify', 'deploy']);
    expect(top).toEqual({ contents: 'read' });
  });

  it('only deploy has pages or id-token write', () => {
    for (const [name, body] of Object.entries(all)) {
      const p = permissions(body) ?? top;
      if (name === 'deploy') expect(p).toEqual({ contents: 'read', pages: 'write', 'id-token': 'write' });
      else expect(p).toEqual({ contents: 'read' });
    }
  });

  it('every job that checks out has contents: read and persist-credentials: false', () => {
    for (const [name, body] of Object.entries(all)) {
      const joined = body.join('\n');
      const checkouts = [...joined.matchAll(/uses: actions\/checkout@[^\n]*\n((?: {8,}[^\n]*\n?)*)/g)];
      for (const c of checkouts) {
        expect(c[1], `${name}: checkout must set persist-credentials: false`).toMatch(/persist-credentials: false/);
      }
      if (checkouts.length) expect((permissions(body) ?? top).contents, name).toBe('read');
    }
  });
});
