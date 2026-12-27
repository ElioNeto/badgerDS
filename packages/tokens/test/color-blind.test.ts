// Color-blind distinguishability of the state colors and the accent. The criterion, the method and how to read a
// result are fixed in docs/adr/0002-token-accessibility-criteria.md, which was committed BEFORE this test ran.
// Simulation: Machado et al. (2009) matrices, severity 1.0, in linear RGB (see color-science.ts).
// Distance: CIEDE2000 between the two simulated colors. Threshold: 10 (a hypothesis without source, ADR-0002).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTokens } from '../scripts/build.mjs';
import { deltaE2000, labOf, labSimulated, machado, type Simulation } from './color-science';
import { cleanup, realSrcDir, tempDir } from './fixtures';

type Nested = { [key: string]: Nested | string };

/** The threshold of ADR-0002. Never lowered to make a pair pass. */
const THRESHOLD = 10;
const simulations: Simulation[] = ['protanopia', 'deuteranopia', 'tritanopia'];
const states = ['running', 'awaiting-approval', 'denied', 'limit-reached', 'done', 'account-switched'];

/**
 * The 8 measurements below the threshold, which belong to 5 distinct pairs (accent/account-switched x2,
 * running/done x1, awaiting-approval/limit-reached x3, denied/limit-reached x1, denied/done x1), ACCEPTED BY THE AUTHOR as documented exceptions on 2026-12-27 (ADR-0002, sections
 * "Exceções" and "Decisão do autor"): `a|b|simulation` -> ΔE00. Conditions: each state keeps its own icon id and
 * label id (WCAG 1.4.1), F2 must prove them rendered (distinct glyph, visible label, check under simulated
 * protanopia/deuteranopia/tritanopia), and the glyph names are still placeholders. The test fails if a listed value changes (more than 0.01), if a pair
 * not listed falls below the threshold, or if a listed pair reaches the threshold (stale entry).
 */
const knownBelowThreshold: Record<string, number> = {
  'accent|account-switched|protanopia': 0.6561,
  'accent|account-switched|deuteranopia': 5.5946,
  'running|done|tritanopia': 2.9225,
  'awaiting-approval|limit-reached|protanopia': 5.4123,
  'awaiting-approval|limit-reached|deuteranopia': 3.0262,
  'awaiting-approval|limit-reached|tritanopia': 4.7059,
  'denied|limit-reached|tritanopia': 6.2054,
  'denied|done|deuteranopia': 6.8812,
};

const here = dirname(fileURLToPath(import.meta.url));
let colors: Record<string, string>;

afterAll(cleanup);

beforeAll(async () => {
  const out = join(tempDir(), 'dist');
  await buildTokens({ srcDir: realSrcDir, outDir: out });
  const tokens = JSON.parse(readFileSync(join(out, 'tokens.json'), 'utf8')) as Nested;
  const color = (tokens.color as Nested)!;
  colors = { accent: (color.accent as Nested).default as string };
  for (const state of states) colors[state] = (color.state as Nested)[state] as string;
}, 60_000);

/** The 21 pairs: the blue/violet pair (accent, account-switched) first, then the accent with the other states, then the state pairs. */
function pairs(): [string, string][] {
  const out: [string, string][] = [['accent', 'account-switched']];
  for (const state of states) if (state !== 'account-switched') out.push(['accent', state]);
  for (let i = 0; i < states.length; i += 1) for (let j = i + 1; j < states.length; j += 1) out.push([states[i]!, states[j]!]);
  return out;
}

const distanceHex = (a: string, b: string, kind: Simulation | 'normal'): number => (kind === 'normal' ? deltaE2000(labOf(a), labOf(b)) : deltaE2000(labSimulated(a, kind), labSimulated(b, kind)));
const distance = (a: string, b: string, kind: Simulation | 'normal'): number => distanceHex(colors[a]!, colors[b]!, kind);

describe('color-science self-checks', () => {
  it('CIEDE2000 reproduces the published test pairs of Sharma, Wu and Dalal (2005)', () => {
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
    expect(deltaE2000([50, 3.1571, -77.2803], [50, 0, -82.7485])).toBeCloseTo(2.8615, 4);
    expect(deltaE2000([50, 2.5, 0], [50, 0, -2.5])).toBeCloseTo(4.3065, 4);
    expect(deltaE2000([60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387])).toBeCloseTo(1.2644, 4);
    expect(deltaE2000([22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619])).toBeCloseTo(2.0373, 4);
    expect(deltaE2000([50, 0, 0], [50, 0, 0])).toBe(0);
  });

  it('the Machado matrices keep white (rows sum to 1) and a gray stays gray', () => {
    for (const kind of simulations) for (const row of machado[kind]) expect(row[0] + row[1] + row[2]).toBeCloseTo(1, 3);
    for (const kind of simulations) expect(deltaE2000(labSimulated('#808080', kind), labOf('#808080'))).toBeLessThan(0.1);
  });

  it('a known confusion pair is brought together by the simulation (red and green under protanopia)', () => {
    expect(distance('denied', 'done', 'protanopia')).toBeLessThan(distance('denied', 'done', 'normal'));
  });
});

describe('state colors stay distinguishable under protanopia, deuteranopia and tritanopia', () => {
  it('the threshold is the one of ADR-0002 and the ADR was written first', () => {
    expect(THRESHOLD).toBe(10);
    const adr = readFileSync(join(here, '..', '..', '..', 'docs', 'adr', '0002-token-accessibility-criteria.md'), 'utf8');
    expect(adr).toContain('ΔE00 >= 10');
    expect(adr).toContain('hipótese inicial **sem fonte**');
  });

  it('has the full distance table (printed only with COLORBLIND_TABLE=1) with the blue/violet pair first', () => {
    // generated AND printed only on request: COLORBLIND_TABLE=1
    if (process.env.COLORBLIND_TABLE === '1') {
      const rows = pairs().map(([a, b]) => `${`${a} / ${b}`.padEnd(36)} normal ${distance(a, b, 'normal').toFixed(2).padStart(6)}  ${simulations.map((s) => `${s} ${distance(a, b, s).toFixed(2).padStart(6)}`).join('  ')}`);
      console.info(`CIEDE2000 distances (threshold ${THRESHOLD}; accent ${colors.accent}, account-switched ${colors['account-switched']} first):\n${rows.join('\n')}`);
    }
    expect(pairs()[0]).toEqual(['accent', 'account-switched']);
    expect(pairs()).toHaveLength(21);
  });

  it('the blue/violet pair (accent vs account-switched) meets the threshold in every simulation, or is listed', () => {
    for (const kind of simulations) {
      const value = distance('accent', 'account-switched', kind);
      const key = `accent|account-switched|${kind}`;
      if (key in knownBelowThreshold) expect(value).toBeLessThan(THRESHOLD);
      else expect(value, key).toBeGreaterThanOrEqual(THRESHOLD);
    }
  });

  it('every pair of the six states and the accent has ΔE00 >= 10 in every simulation, except the pairs listed as known-below-threshold', () => {
    const below: Record<string, number> = {};
    for (const [a, b] of pairs()) for (const kind of simulations) {
      const value = distance(a, b, kind);
      if (value < THRESHOLD) below[`${a}|${b}|${kind}`] = value;
    }
    // new pair below the threshold, or a listed pair that reached it (stale entry)
    expect(Object.keys(below).sort()).toEqual(Object.keys(knownBelowThreshold).sort());
    // listed values must not drift
    for (const [key, value] of Object.entries(knownBelowThreshold)) expect(Math.abs((below[key] ?? Infinity) - value), key).toBeLessThanOrEqual(0.01);
  });

  it('the criterion can fail: a pair of near-identical colors is below the threshold', () => {
    for (const kind of simulations) expect(distanceHex('#2dd4bf', '#2dd4c0', kind)).toBeLessThan(THRESHOLD);
  });
});
