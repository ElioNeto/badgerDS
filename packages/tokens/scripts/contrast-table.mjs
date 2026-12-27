// The contrast table of the tokens package: every pair declared in src/contrast-pairs.json, with the
// resolved values and the ratio computed by src/contrast.ts from the PUBLISHED dist/tokens.json.
// `node scripts/contrast-table.mjs` builds dist and writes docs/contrast-table.md (LF, byte-stable:
// the table has no date, no path and no machine-dependent value). The test compares the committed file
// with this output, so a stale table fails. The minimums are the WCAG 2.2 ones (1.4.3 and 1.4.11).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contrastRatio } from '../src/contrast.ts';
import { buildTokens } from './build.mjs';

/** @typedef {{ fg: string; bg: string; kind: 'text' | 'ui' | 'focus' }} Pair */
/** @typedef {{ [key: string]: Nested | string }} Nested */

/** Minimum ratio per kind. Never lowered to make a pair pass. */
export const minimums = /** @type {const} */ ({ text: 4.5, ui: 3, focus: 3 });

/** The state names: the keys of color.state in the PUBLISHED tokens, in their published order. The one sequence behind every per-state output. @param {Nested} tokens @returns {string[]} */
export function stateKeys(tokens) {
  const color = /** @type {Nested | undefined} */ (tokens.color);
  const state = color?.state;
  return state !== undefined && typeof state !== 'string' ? Object.keys(state) : [];
}

/** The value of a token (a string leaf) or undefined for a missing token or a group. @param {Nested} tokens @param {string} name */
export function lookup(tokens, name) {
  /** @type {Nested | string | undefined} */
  let node = tokens;
  for (const key of name.split('.')) {
    if (node === undefined || typeof node === 'string' || !Object.hasOwn(node, key)) return undefined;
    node = node[key];
  }
  return typeof node === 'string' ? node : undefined;
}

/** Token names used by the pairs that the published tokens do not resolve to a value. @param {Pair[]} pairs @param {Nested} tokens */
export function unresolvedTokens(pairs, tokens) {
  const names = pairs.flatMap((pair) => [pair.fg, pair.bg]);
  return [...new Set(names)].filter((name) => lookup(tokens, name) === undefined);
}

/** @param {Nested} tokens @param {string} name */
function value(tokens, name) {
  const found = lookup(tokens, name);
  if (found === undefined) throw new Error(`token ${name} not found in dist/tokens.json`);
  return found;
}

/** Each pair with its resolved values, ratio and minimum. @param {Nested} tokens @param {Pair[]} pairs */
export function pairRows(tokens, pairs) {
  return pairs.map((pair) => {
    const fg = value(tokens, pair.fg);
    const bg = value(tokens, pair.bg);
    const ratio = contrastRatio(fg, bg);
    const min = minimums[pair.kind];
    return { ...pair, fgValue: fg, bgValue: bg, ratio, min, pass: ratio >= min };
  });
}

/** The all-pairs gate: one line per pair whose own `pass` is false. @param {Nested} tokens @param {Pair[]} pairs */
export function failingPairs(tokens, pairs) {
  return pairRows(tokens, pairs)
    .filter((row) => !row.pass)
    .map((row) => `${row.fg} on ${row.bg} (${row.kind}): ${row.ratio.toFixed(4)} < ${row.min}`);
}

/**
 * Coverage derived from the PUBLISHED tokens: the states are the keys of color.state; agent-state must have
 * the same keys, and every state needs an icon id, a label id, a text-on-state pair and a ui pair on each surface.
 * @param {Nested} tokens @param {Pair[]} pairs @returns {string[]} one line per problem
 */
export function stateCoverage(tokens, pairs) {
  const keys = (/** @type {Nested | string | undefined} */ node) => (node !== undefined && typeof node !== 'string' ? Object.keys(node) : []);
  const color = /** @type {Nested} */ (tokens.color ?? {});
  const colors = keys(color.state).sort();
  const ids = keys(tokens['agent-state']).sort();
  const surfaces = keys(color.surface).map((s) => `color.surface.${s}`);
  const has = (/** @type {string} */ fg, /** @type {string} */ bg, /** @type {string} */ kind) => pairs.some((p) => p.fg === fg && p.bg === bg && p.kind === kind);
  /** @type {string[]} */
  const problems = [];
  for (const s of colors.filter((s) => !ids.includes(s))) problems.push(`state ${s}: in color.state but not in agent-state`);
  for (const s of ids.filter((s) => !colors.includes(s))) problems.push(`state ${s}: in agent-state but not in color.state`);
  for (const s of colors) {
    for (const part of ['icon', 'label']) if (lookup(tokens, `agent-state.${s}.${part}`) === undefined) problems.push(`state ${s}: no ${part} id`);
    if (!has('color.text.on-state', `color.state.${s}`, 'text')) problems.push(`state ${s}: no text-on-state pair`);
    for (const surface of surfaces) if (!has(`color.state.${s}`, surface, 'ui')) problems.push(`state ${s}: no ui pair on ${surface}`);
  }
  return problems;
}

/**
 * Information only, never a pass/fail: the ratio of each candidate focus ring color against each state fill.
 * @param {Nested} tokens
 * One row per ring and per published state, keyed by the state name (never by position).
 * @returns {{ ring: string; state: string; fill: string; ratio: number }[]}
 */
export function ringOnStateFills(tokens) {
  /** @type {[string, string][]} */
  const rings = [
    ['accent (focus.ring.on-surface)', value(tokens, 'focus.ring.on-surface')],
    ['white (focus.ring.on-state)', value(tokens, 'focus.ring.on-state')],
    ['black (color.black)', value(tokens, 'color.black')],
  ];
  return rings.flatMap(([ring, color]) =>
    stateKeys(tokens).map((state) => ({ ring, state, fill: `color.state.${state}`, ratio: contrastRatio(color, value(tokens, `color.state.${state}`)) })),
  );
}

const two = (/** @type {number} */ n) => n.toFixed(2);
const code = (/** @type {string} */ text) => `\`${text}\``;

/** @param {Nested} tokens */
function negativeCases(tokens) {
  const accent = value(tokens, 'color.accent.default');
  const divider = value(tokens, 'color.border.divider');
  const surfaces = ['base', 'subtle', 'raised', 'overlay', 'highest'].map((s) => value(tokens, `color.surface.${s}`));
  const dividerRatios = surfaces.map((s) => contrastRatio(divider, s));
  const range = `${two(Math.min(...dividerRatios))} to ${two(Math.max(...dividerRatios))}`;
  return [
    { label: `${code('color.accent.default')} as text on ${code('color.surface.highest')}`, ratio: two(contrastRatio(accent, value(tokens, 'color.surface.highest'))), min: minimums.text, why: 'below 4.5: accent text only on the four darkest surfaces' },
    { label: `${code('color.border.divider')} on the five surfaces`, ratio: range, min: minimums.ui, why: 'composition only: never the limit of a control' },
    { label: `white on ${code('color.accent.default')}`, ratio: two(contrastRatio('#ffffff', accent)), min: minimums.text, why: 'the primary button uses on-accent text' },
  ];
}

/** The markdown table. @param {Nested} tokens @param {Pair[]} pairs */
export function renderContrastTable(tokens, pairs) {
  const rows = pairRows(tokens, pairs);
  const fills = ringOnStateFills(tokens);
  const stateOrder = stateKeys(tokens);
  const lines = [
    '# Contrast table',
    '',
    'Generated by `scripts/contrast-table.mjs` from `src/contrast-pairs.json` and the published `dist/tokens.json`; do not edit by hand.',
    'Ratio: WCAG relative luminance, alpha composed over the background in sRGB first. Minimums: text 4.5, ui 3, focus 3.',
    '',
    '## Declared pairs',
    '',
    '| Foreground | Background | Kind | Foreground value | Background value | Ratio | Minimum | Result |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows.map((r) => `| ${code(r.fg)} | ${code(r.bg)} | ${r.kind} | ${code(r.fgValue)} | ${code(r.bgValue)} | ${two(r.ratio)} | ${r.min} | ${r.pass ? 'pass' : 'FAIL'} |`),
    '',
    '## Negative cases (not declared, kept as evidence)',
    '',
    '| Case | Ratio | Minimum | Why it is not a pair |',
    '| --- | --- | --- | --- |',
    ...negativeCases(tokens).map((c) => `| ${c.label} | ${c.ratio} | ${c.min} | ${c.why} |`),
    '',
    '## Focus ring against the state fills (information, not asserted)',
    '',
    '**Rule (author decision, F1).** `focus.ring.on-state` stays white and is measured against the adjacent surface through the 2px focus offset, not against the state fill. The on-state ring is NEVER inset and NEVER clippable: the gap must always expose the adjacent surface. Task 15 verifies this in a browser. The ratios below are information only: 3:1 against the state fill is not claimed and not tested.',
    '',
    `| Ring | ${stateOrder.map((s) => code(`color.state.${s}`)).join(' | ')} |`,
    `| --- | ${stateOrder.map(() => '---').join(' | ')} |`,
    ...[...new Set(fills.map((r) => r.ring))].map((ring) => `| ${ring} | ${stateOrder.map((s) => two(fills.find((r) => r.ring === ring && r.state === s)?.ratio ?? Number.NaN)).join(' | ')} |`),
    '',
    '## Known gaps (for F2 and Task 15)',
    '',
    '- Placeholder and disabled text have no token and no pair yet. They are exempt from WCAG 1.4.3 only as inactive components; placeholder text is not exempt and needs its own token and pair before a form component uses it.',
    '- The agent-state icon and label ids (`agent-state.*`) are placeholders pending the author confirmation. WCAG 1.4.1 needs a real glyph mapping and rendered labels (Task 15 or the component). `running` and `done` (1.07) and `denied` and `account-switched` (1.02) are close in luminance, so they rely on the icon and the label, not on the color.',
    '',
  ];
  return lines.join('\n');
}

const here = dirname(fileURLToPath(import.meta.url));

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const packageDir = join(here, '..');
  const distDir = join(packageDir, 'dist');
  await buildTokens({ srcDir: join(packageDir, 'src', 'tokens'), outDir: distDir });
  const tokens = JSON.parse(readFileSync(join(distDir, 'tokens.json'), 'utf8'));
  const pairs = JSON.parse(readFileSync(join(packageDir, 'src', 'contrast-pairs.json'), 'utf8'));
  mkdirSync(join(packageDir, 'docs'), { recursive: true });
  writeFileSync(join(packageDir, 'docs', 'contrast-table.md'), renderContrastTable(tokens, pairs));
}
