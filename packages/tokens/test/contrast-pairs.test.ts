import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTokens } from '../scripts/build.mjs';
import { failingPairs, minimums, pairRows, renderContrastTable, ringOnStateFills, stateCoverage, stateKeys, unresolvedTokens } from '../scripts/contrast-table.mjs';
import { contrastRatio } from '../src/contrast';
import pairs from '../src/contrast-pairs.json';
import { cleanup, readReal, realSrcDir, tempDir } from './fixtures';

type Nested = { [key: string]: Nested | string };
type Pair = { fg: string; bg: string; kind: 'text' | 'ui' | 'focus' };

const here = dirname(fileURLToPath(import.meta.url));
const packageDir = join(here, '..');

const surfaces = ['base', 'subtle', 'raised', 'overlay', 'highest'].map((s) => `color.surface.${s}`);

// The agent states are derived from the PUBLISHED keys of color.state (see beforeAll), not from a fixed list.
let states: string[];
let tokens: Nested;
let css: string;

beforeAll(async () => {
  // The published tokens: built by the real buildTokens into this suite's OWN temporary outDir (never the shared
  // dist, which other suites read in parallel), then read from there as dist/tokens.json and dist/tokens.css.
  const out = join(tempDir('contrast-pairs-'), 'dist');
  await buildTokens({ srcDir: realSrcDir, outDir: out });
  tokens = JSON.parse(readFileSync(join(out, 'tokens.json'), 'utf8')) as Nested;
  css = readFileSync(join(out, 'tokens.css'), 'utf8');
  states = Object.keys((tokens.color as Nested).state as Nested);
});
afterAll(cleanup);

const at = (path: string): string => {
  let node: Nested | string = tokens;
  for (const key of path.split('.')) {
    if (typeof node === 'string' || !(key in node)) throw new Error(`token ${path} not found in dist/tokens.json`);
    node = node[key]!;
  }
  if (typeof node !== 'string') throw new Error(`token ${path} is a group, not a value`);
  return node;
};

const ratio = (fg: string, bg: string): number => contrastRatio(at(fg), at(bg));
const declared = pairs as Pair[];

describe('contrast pairs: declaration', () => {
  it('the minimums are the WCAG ones and are not loosened', () => {
    expect(minimums).toEqual({ text: 4.5, ui: 3, focus: 3 });
  });

  it('every declared pair has token names and a known kind', () => {
    expect(declared.length).toBeGreaterThan(0);
    for (const pair of declared) {
      expect(Object.keys(pair).sort(), JSON.stringify(pair)).toEqual(['bg', 'fg', 'kind']);
      expect(['text', 'ui', 'focus'], JSON.stringify(pair)).toContain(pair.kind);
      expect(pair.fg).toMatch(/^[a-z][a-z0-9.-]*$/);
      expect(pair.bg).toMatch(/^[a-z][a-z0-9.-]*$/);
    }
  });

  // The pairs the matrix must declare. Deleting any of them from contrast-pairs.json fails the test.
  const required = (): Pair[] => {
    const darkest = surfaces.slice(0, 4);
    const out: Pair[] = [];
    for (const surface of surfaces) {
      for (const fg of ['color.text.primary', 'color.text.secondary', 'input.text', ...states.map((s) => `color.state.${s}`)]) out.push({ fg, bg: surface, kind: 'text' });
      for (const fg of ['color.border.control', 'input.border', 'color.accent.default', ...states.map((s) => `color.state.${s}`)]) out.push({ fg, bg: surface, kind: 'ui' });
      for (const fg of ['focus.ring.on-surface', 'focus.ring.on-state']) out.push({ fg, bg: surface, kind: 'focus' });
    }
    for (const surface of darkest) out.push({ fg: 'color.accent.default', bg: surface, kind: 'text' });
    out.push({ fg: 'color.text.on-accent', bg: 'color.accent.default', kind: 'text' });
    out.push({ fg: 'button.primary.text', bg: 'button.primary.background', kind: 'text' });
    for (const state of states) out.push({ fg: 'color.text.on-state', bg: `color.state.${state}`, kind: 'text' });
    return out;
  };
  const missing = (list: Pair[]): string[] =>
    required()
      .filter((r) => !list.some((p) => p.fg === r.fg && p.bg === r.bg && p.kind === r.kind))
      .map((r) => `${r.fg} on ${r.bg} (${r.kind})`);

  it('the declared matrix covers every required pair', () => {
    expect(missing(declared)).toEqual([]);
  });

  it('deleting a required pair from the matrix is detected', () => {
    for (const fg of ['color.accent.default', 'color.text.on-accent', 'button.primary.text', 'color.text.on-state', 'color.state.denied']) {
      expect(missing(declared.filter((p) => p.fg !== fg)), fg).not.toEqual([]);
    }
    expect(missing(declared.filter((p) => !(p.fg === 'color.accent.default' && p.kind === 'text')))).not.toEqual([]);
    expect(missing(declared.filter((p) => !(p.fg === 'color.state.denied' && p.kind === 'ui')))).not.toEqual([]);
  });
});

describe('contrast pairs: published tokens', () => {
  it('every pair token exists in the published dist tokens', () => {
    expect(unresolvedTokens(declared, tokens)).toEqual([]);
    for (const pair of declared) {
      expect(() => at(pair.fg), pair.fg).not.toThrow();
      expect(() => at(pair.bg), pair.bg).not.toThrow();
    }
  });

  it('a pair whose token is missing from the dist fails', () => {
    const missing = { fg: 'color.text.nope', bg: 'color.surface.base', kind: 'text' as const };
    expect(unresolvedTokens([missing], tokens)).toEqual(['color.text.nope']);
    // a token omitted from the dist makes the pairs that use it unresolved
    const without = JSON.parse(JSON.stringify(tokens)) as { color: { border: Record<string, string> } };
    delete without.color.border.control;
    expect(unresolvedTokens(declared, without as Nested)).toContain('color.border.control');
    // a group is not a value either
    expect(unresolvedTokens([{ fg: 'color.surface', bg: 'color.surface.base', kind: 'text' }], tokens)).toEqual(['color.surface']);
  });

  // The gate: the rows come from pairRows and the predicate is its own `pass`, the same for every pair (and the
  // same one the generated table prints). Nothing re-implements the comparison here.
  it('every declared pair meets its minimum', () => {
    expect(failingPairs(tokens, declared)).toEqual([]);
  });

  it('the gate fails on a deliberately failing pair, through the same function', () => {
    const bad: Pair = { fg: 'color.accent.default', bg: 'color.surface.highest', kind: 'text' };
    const failures = failingPairs(tokens, [...declared, bad]);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('color.accent.default on color.surface.highest (text): 4.3997 < 4.5');
    // a ui pair that is too faint is caught the same way
    expect(failingPairs(tokens, [{ fg: 'color.border.divider', bg: 'color.surface.base', kind: 'ui' }])).toHaveLength(1);
  });

  // Plan Task 14 Step 1 reference values (Codex calculation, confirmed in the generated table; sources, not pass
  // conditions): control border #808080 on the five surfaces 4.17 / 4.08 / 3.93 / 3.59 / 3.34; the six states pass
  // 4.5:1 on the surfaces, the lowest being 4.77 (denied on #303030). The criterion is the minimums, enforced by the
  // gate above; the values are not pinned here so that a palette change that still meets the minimums is not blocked.
});

describe('contrast pairs: negative cases and rules', () => {
  it('negative case accent-on-303030 text stays below 4.5', () => {
    const value = ratio('color.accent.default', 'color.surface.highest');
    expect(value).toBeCloseTo(4.3997, 3);
    expect(value).toBeLessThan(minimums.text);
    // and the matrix does not declare it as text
    expect(declared.some((p) => p.fg === 'color.accent.default' && p.bg === 'color.surface.highest' && p.kind === 'text')).toBe(false);
    // declared as text, the same function and predicate as the all-pairs gate flags it
    expect(pairRows(tokens, [{ fg: 'color.accent.default', bg: 'color.surface.highest', kind: 'text' }])[0]!.pass).toBe(false);
    expect(failingPairs(tokens, [{ fg: 'color.accent.default', bg: 'color.surface.highest', kind: 'text' }])).toHaveLength(1);
  });

  it('divider token is never used as a control border', () => {
    const divider = at('color.border.divider');
    expect(divider).not.toBe(at('color.border.control'));
    // no ui or focus pair uses the divider
    expect(declared.filter((p) => p.fg === 'color.border.divider' || p.bg === 'color.border.divider')).toEqual([]);
    // control tokens resolve to the control border, by reference in the published css
    expect(at('input.border')).toBe(at('color.border.control'));
    expect(css).toContain('--input-border: var(--color-border-control);');
    expect(css).not.toMatch(/--input-border: var\(--color-border-divider\)/);
    // the divider composition is 1.35 to 1.37 on the five surfaces: far below the 3:1 of a control limit
    const values = surfaces.map((s) => ratio('color.border.divider', s));
    for (const value of values) {
      expect(value).toBeGreaterThanOrEqual(1.35);
      expect(value).toBeLessThan(1.375);
      expect(value).toBeLessThan(minimums.ui);
    }
    // dialog.border is the only component border that uses it: a divider, not a control limit
    expect(css).toContain('--dialog-border: var(--color-border-divider);');
  });

  it('primary button uses on-accent text, not white', () => {
    expect(at('button.primary.text')).toBe(at('color.text.on-accent'));
    expect(at('button.primary.text')).not.toBe(at('color.text.primary'));
    expect(at('button.primary.text')).not.toBe('#ffffff');
    expect(at('button.primary.background')).toBe(at('color.accent.default'));
    expect(css).toContain('--button-primary-text: var(--color-text-on-accent);');
    expect(ratio('button.primary.text', 'button.primary.background')).toBeGreaterThanOrEqual(minimums.text);
    // white on the accent is 2.9998: it fails the 4.5 minimum for text
    expect(contrastRatio('#ffffff', at('color.accent.default'))).toBeLessThan(minimums.text);
  });

  it('accent text is declared only on the darkest surfaces', () => {
    const accentText = declared.filter((p) => p.fg === 'color.accent.default' && p.kind === 'text');
    expect(accentText.length).toBeGreaterThan(0);
    const luminance = (name: string): number => {
      const hex = at(name);
      const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      return 0.2126 * lin(channels[0]!) + 0.7152 * lin(channels[1]!) + 0.0722 * lin(channels[2]!);
    };
    const highest = Math.max(...surfaces.map(luminance));
    for (const pair of accentText) {
      expect(surfaces, pair.bg).toContain(pair.bg);
      expect(luminance(pair.bg), `${pair.bg} is not among the darkest surfaces`).toBeLessThan(highest);
    }
    expect(accentText.map((p) => p.bg)).not.toContain('color.surface.highest');
    // and no other foreground of the matrix is accent-colored text on a surface it fails
    for (const pair of accentText) expect(ratio(pair.fg, pair.bg)).toBeGreaterThanOrEqual(minimums.text);
  });

  it('focus ring reaches 3:1 against its declared adjacent background in every context', () => {
    const semantic = readReal('semantic') as { focus: { ring: Record<string, { $description: string }> } };
    const adjacent = (ring: string): string[] => {
      const text = semantic.focus.ring[ring]!.$description;
      const match = /Measured against: (.+?)\.(?:\s|$)/.exec(text);
      if (!match) throw new Error(`focus.ring.${ring} does not declare its adjacent background`);
      return match[1]!.split(',').map((s) => s.trim());
    };
    for (const ring of ['on-surface', 'on-state']) {
      const backgrounds = adjacent(ring);
      expect(backgrounds.length).toBeGreaterThan(0);
      // the declared adjacent backgrounds are exactly the focus pairs of the matrix (every context is covered)
      expect(declared.filter((p) => p.fg === `focus.ring.${ring}`).map((p) => p.bg)).toEqual(backgrounds);
      for (const background of backgrounds) {
        expect(ratio(`focus.ring.${ring}`, background), `focus.ring.${ring} on ${background}`).toBeGreaterThanOrEqual(minimums.focus);
      }
    }
    // on-surface is the accent, on-state is not (the accent would hide on a state fill)
    expect(at('focus.ring.on-surface')).toBe(at('color.accent.default'));
    expect(at('focus.ring.on-state')).not.toBe(at('color.accent.default'));
    // the ring is 2px wide (Task 13 structure)
    expect(at('focus.width')).toBe('2px');
  });

  // Author decision (F1): focus.ring.on-state stays white and is measured against the adjacent SURFACE through
  // the 2px gap. The ring is never inset and never clippable (Task 15 verifies it in a browser). The ratio
  // against the state FILL is information only: 3:1 against the fill is NOT claimed and NOT asserted.
  it('prints the ring-versus-state-fill ratios as information, not as a pass/fail', () => {
    const rows = ringOnStateFills(tokens);
    const keys = stateKeys(tokens);
    const rings = [...new Set(rows.map((r) => r.ring))];
    expect(keys).toEqual(states);
    expect(rows).toHaveLength(rings.length * keys.length); // three rings x every published state
    for (const row of rows) expect(Number.isFinite(row.ratio)).toBe(true);
    const lines = rings.map((ring) => `${ring.padEnd(32)} ${keys.map((k) => `${k} ${rows.find((r) => r.ring === ring && r.state === k)!.ratio.toFixed(2)}`).join(' / ')}`);
    console.info(['ring versus state fill (information, not asserted):', ...lines].join('\n'));
  });

  it('the informational measurements, the table header and the counts follow the published states, by name', () => {
    const clone = () => JSON.parse(JSON.stringify(tokens)) as { color: { state: Record<string, string> } };
    // a seventh state: one more measurement per ring, one more header column, all keyed by name
    const seven = clone();
    seven.color.state.paused = '#336699';
    const sevenRows = ringOnStateFills(seven as unknown as Nested);
    const rings = [...new Set(sevenRows.map((r) => r.ring))];
    expect(sevenRows).toHaveLength(rings.length * (states.length + 1));
    for (const ring of rings) expect(sevenRows.find((r) => r.ring === ring && r.state === 'paused')).toBeDefined();
    const sevenDoc = renderContrastTable(seven as unknown as Nested, declared);
    expect(sevenDoc).toContain('| `color.state.paused` |');
    expect(sevenDoc.split('\n').find((l) => l.startsWith('| Ring |'))!.split('|').filter((c) => c.includes('color.state.'))).toHaveLength(states.length + 1);
    // reordered keys: the header follows the new order and every value stays attached to its name
    const reversed = clone();
    reversed.color.state = Object.fromEntries(Object.entries(reversed.color.state).reverse());
    expect(stateKeys(reversed as unknown as Nested)).toEqual([...states].reverse());
    const original = ringOnStateFills(tokens);
    for (const row of ringOnStateFills(reversed as unknown as Nested)) {
      expect(row.ratio, `${row.ring} on ${row.state}`).toBe(original.find((o) => o.ring === row.ring && o.state === row.state)!.ratio);
    }
    const header = renderContrastTable(reversed as unknown as Nested, declared).split('\n').find((l) => l.startsWith('| Ring |'))!;
    expect(header).toBe("| Ring | " + [...states].reverse().map((s) => "`color.state." + s + "`").join(" | ") + " |");
    // each cell of a row is the value of the state named by its column
    const doc = renderContrastTable(reversed as unknown as Nested, declared);
    const whiteRow = doc.split('\n').find((l) => l.startsWith('| white (focus.ring.on-state)'))!;
    const cells = whiteRow.split('|').slice(2, -1).map((c) => c.trim());
    [...states].reverse().forEach((s, i) => expect(cells[i], s).toBe(original.find((o) => o.ring.startsWith('white') && o.state === s)!.ratio.toFixed(2)));
  });

  it('text on a state fill is on-state (black), and each state color is also a 3:1 non-text pair on every surface', () => {
    expect(at('color.text.on-state')).toBe('#000000');
    for (const state of states) {
      expect(ratio('color.text.on-state', `color.state.${state}`), state).toBeGreaterThanOrEqual(minimums.text);
      for (const surface of surfaces) expect(ratio(`color.state.${state}`, surface), `${state} on ${surface}`).toBeGreaterThanOrEqual(minimums.ui);
    }
  });

  it('the on-state ring rule (never inset, never clippable) is stated in the token description', () => {
    const semantic = readReal('semantic') as { focus: { ring: Record<string, { $description: string }> } };
    expect(semantic.focus.ring['on-state']!.$description).toMatch(/NEVER inset and NEVER clippable/);
  });

  it('the states are derived from the published keys and every state is fully covered', () => {
    expect(states.length).toBeGreaterThan(0);
    expect(Object.keys((tokens['agent-state'] as Nested) ?? {}).sort()).toEqual([...states].sort());
    expect(stateCoverage(tokens, declared)).toEqual([]);
    // a seventh state added in memory without icon, label or pairs fails
    const extended = JSON.parse(JSON.stringify(tokens)) as { color: { state: Record<string, string> } };
    extended.color.state.paused = '#123456';
    const problems = stateCoverage(extended as unknown as Nested, declared);
    expect(problems.join('\n')).toContain('paused');
    expect(problems.length).toBeGreaterThanOrEqual(9); // not in agent-state, icon, label, text-on-state, five ui pairs
    // an agent-state entry without a color is a mismatch too
    const orphan = JSON.parse(JSON.stringify(tokens)) as { [key: string]: Record<string, unknown> };
    orphan['agent-state']!.ghost = { icon: 'x', label: 'y' };
    expect(stateCoverage(orphan as unknown as Nested, declared).join('\n')).toContain('ghost');
    // a missing label id or a missing ui pair is caught
    const noLabel = JSON.parse(JSON.stringify(tokens)) as { [key: string]: Record<string, Record<string, string>> };
    delete noLabel['agent-state']!.denied!.label;
    expect(stateCoverage(noLabel as unknown as Nested, declared).join('\n')).toContain('denied: no label id');
    const noUi = declared.filter((p) => !(p.fg === 'color.state.denied' && p.kind === 'ui' && p.bg === 'color.surface.base'));
    expect(stateCoverage(tokens, noUi).join('\n')).toContain('denied: no ui pair on color.surface.base');
    const noText = declared.filter((p) => !(p.fg === 'color.text.on-state' && p.bg === 'color.state.done'));
    expect(stateCoverage(tokens, noText).join('\n')).toContain('done: no text-on-state pair');
  });

  it('every agent state has a distinct icon id and label id', () => {
    const icons = states.map((s) => at(`agent-state.${s}.icon`));
    const labels = states.map((s) => at(`agent-state.${s}.label`));
    expect(new Set(icons).size).toBe(states.length);
    expect(new Set(labels).size).toBe(states.length);
    // an icon id is never reused as a label id, so color is never the only signal and neither is a shared glyph
    expect(new Set([...icons, ...labels]).size).toBe(2 * states.length);
    // "denied" and "limit reached" are distinct states with their own icon and label
    expect(at('agent-state.denied.icon')).not.toBe(at('agent-state.limit-reached.icon'));
    expect(at('agent-state.denied.label')).not.toBe(at('agent-state.limit-reached.label'));
    // every state with a color has a declaration and vice versa
    expect(Object.keys((tokens['agent-state'] as Nested) ?? {}).sort()).toEqual([...states].sort());
    for (const state of states) expect(() => at(`color.state.${state}`)).not.toThrow();
  });
});

describe('contrast table', () => {
  it('the committed docs/contrast-table.md is the table generated from the pairs and the published tokens', () => {
    const committed = readFileSync(join(packageDir, 'docs', 'contrast-table.md'), 'utf8');
    expect(committed).toBe(renderContrastTable(tokens, declared));
    expect(committed).not.toContain('\r');
    expect(committed.endsWith('\n') && !committed.endsWith('\n\n')).toBe(true);
  });
});

const lin = (c: number): number => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

describe('contrast table documentation', () => {
  it('states the on-state ring rule and the known gaps', () => {
    const doc = renderContrastTable(tokens, declared);
    expect(doc).toContain('NEVER inset and NEVER clippable');
    expect(doc).toContain('Placeholder and disabled');
    expect(doc).not.toMatch(/3:1 against the state fill (is|are) (met|reached)/);
  });
});
