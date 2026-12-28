// Proof of ADR-0002 on the rendered state badge, Angular implementation. The same suite runs in packages/react (only
// the import block differs). The author accepted 5 pairs / 8 measurements of the state colors below the color-blind
// threshold on the condition that F2 proves, on what is rendered, that each state keeps a glyph of distinct silhouette
// and a visible label, also under simulated protanopia, deuteranopia and tritanopia:
// 1. silhouettes: each glyph, as rendered in the badge, is rasterized as a filled mask and every pair is compared (IoU);
// 2. color-blind: the badge pixels are simulated with the matrices of the token test (packages/tokens/test), the glyph
//    and the label keep their contrast and their distinct silhouettes, and the state fills reproduce exactly the
//    accepted exceptions of ADR-0002 (read from the token test data, not retyped) and no new pair.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { agentStates, type AgentState } from '@teamcode/badgerds-contract/components/state-badge';
import { area, decodePng, fillEnclosed, iou, silhouette, type Mask } from '@teamcode/badgerds-contract/raster';
import { page } from 'vitest/browser';
import { afterEach, describe, expect, it } from 'vitest';
import { knownBelowThreshold, pairs, THRESHOLD as DELTA_E_THRESHOLD } from '../../tokens/test/color-blind-exceptions';
import { deltaE2000, labSimulated, simulateLinear, toLinear, type Rgb, type Simulation } from '../../tokens/test/color-science';
import { iconAdapter, stateBadgeAdapter } from './adapter';

/**
 * HYPOTHESIS, fixed before the first run and never tuned to make a pair pass: two glyphs have distinct silhouettes
 * when the IoU of their filled masks is at most 0.70. No norm or study is behind the number; if a pair goes above it,
 * the glyphs are redrawn, not the threshold.
 */
const SILHOUETTE_MAX_IOU = 0.7;
/** Size of the silhouette raster, in pixels. */
const RASTER = 64;
/** Contrast the glyph and the label must keep against the fill under each simulation (text, WCAG 1.4.3). */
const MIN_TEXT_CONTRAST = 4.5;
const simulations: Simulation[] = ['protanopia', 'deuteranopia', 'tritanopia'];
/** Neutral test labels, distinct per state. */
const labelOf = (state: AgentState) => `Label ${agentStates.indexOf(state) + 1}`;

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function mountBadge(state: AgentState) {
  const adapter = stateBadgeAdapter();
  const handle = await adapter.mount({ state, label: labelOf(state) } as never);
  cleanups.push(() => handle.unmount());
  return { root: adapter.locate('root') as HTMLElement, icon: adapter.locate('icon') as SVGSVGElement, label: adapter.locate('label') as HTMLElement };
}

/** The 6x6 IoU matrix in a stable, readable form (two decimals). */
function formatMatrix(names: readonly string[], matrix: number[][]): string {
  const width = Math.max(...names.map((n) => n.length));
  const head = `${''.padEnd(width)} ${names.map((_, j) => `[${j + 1}]`.padStart(5)).join(' ')}`;
  return [head, ...names.map((name, i) => `${name.padEnd(width)} ${matrix[i]!.map((v) => v.toFixed(2).padStart(5)).join(' ')}  [${i + 1}]`)].join('\n');
}

function iouMatrix(masks: Mask[]): number[][] {
  return masks.map((a) => masks.map((b) => iou(a, b)));
}

const hex = (rgb: readonly number[]) => `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
const luminanceOfLinear = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const luminance = (color: string, kind: Simulation | 'normal'): number =>
  luminanceOfLinear(kind === 'normal' ? ([1, 3, 5].map((i) => toLinear(parseInt(color.slice(i, i + 2), 16) / 255)) as Rgb) : simulateLinear(color, kind));
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Each pixel of an image as `#rrggbb`. */
function colorsOf(image: ImageData): string[] {
  const out: string[] = [];
  for (let i = 0; i < image.data.length; i += 4) out.push(hex([image.data[i]!, image.data[i + 1]!, image.data[i + 2]!]));
  return out;
}

/** The most frequent color of an image: the fill of a badge. */
function dominant(colors: string[]): string {
  const counts = new Map<string, number>();
  for (const color of colors) counts.set(color, (counts.get(color) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]![0];
}

/** Screenshot of an element, as pixels. */
async function shoot(element: Element): Promise<ImageData> {
  return decodePng(await page.screenshot({ element, save: false }));
}

/** `rgb(r, g, b)` (a computed color) as `#rrggbb`. */
const computedHex = (value: string) => hex(value.match(/\d+/g)!.slice(0, 3).map(Number));

describe('state glyphs have distinct silhouettes (ADR-0002, condition 2)', () => {
  it(`every pair of the six rendered glyphs overlaps at most IoU ${SILHOUETTE_MAX_IOU} (${RASTER}x${RASTER} filled masks)`, async () => {
    const masks: Mask[] = [];
    for (const state of agentStates) masks.push(await silhouette((await mountBadge(state)).icon, RASTER));
    for (const mask of masks) expect(area(mask)).toBeGreaterThan(RASTER); // a glyph was drawn, not an empty image
    const matrix = iouMatrix(masks);
    console.info(`Silhouette IoU of the rendered state glyphs (${RASTER}x${RASTER}, max ${SILHOUETTE_MAX_IOU}):\n${formatMatrix(agentStates, matrix)}`);
    agentStates.forEach((a, i) =>
      agentStates.forEach((b, j) => {
        expect(matrix[i]![j], `${a} / ${b}`).toBeCloseTo(matrix[j]![i]!, 10);
        if (i === j) expect(matrix[i]![j]).toBe(1);
        else expect(matrix[i]![j], `${a} / ${b}`).toBeLessThanOrEqual(SILHOUETTE_MAX_IOU);
      }),
    );
  });

  it('denied and limit-reached never share a glyph or a label', async () => {
    const denied = await mountBadge('denied');
    const limit = await mountBadge('limit-reached');
    const paths = (svg: SVGSVGElement) => [...svg.querySelectorAll('path')].map((p) => p.getAttribute('d')).join(' ');
    expect(paths(denied.icon)).not.toBe(paths(limit.icon));
    expect(denied.label.textContent).not.toBe(limit.label.textContent);
    expect(iou(await silhouette(denied.icon, RASTER), await silhouette(limit.icon, RASTER))).toBeLessThanOrEqual(SILHOUETTE_MAX_IOU);
  });

  it('the measure can fail: the same outline with other inner detail (circle and octagon icons) is above the threshold', async () => {
    const masks: Mask[] = [];
    for (const name of ['info', 'error', 'info']) {
      const adapter = iconAdapter();
      const handle = await adapter.mount({ name, size: 'md' } as never);
      cleanups.push(() => handle.unmount());
      masks.push(await silhouette(adapter.locate('root') as SVGSVGElement, RASTER));
    }
    const value = iou(masks[0]!, masks[1]!);
    console.info(`Silhouette IoU of the info (circle) and error (octagon) icons: ${value.toFixed(2)}`);
    expect(iou(masks[0]!, masks[2]!)).toBe(1);
    expect(value).toBeGreaterThan(SILHOUETTE_MAX_IOU);
  });
});

describe('state badges stay distinguishable under protanopia, deuteranopia and tritanopia (ADR-0002, condition 2)', () => {
  it('each label is shown and distinct; glyph and label keep their contrast against the simulated fill', async () => {
    const labels = new Set<string>();
    for (const state of agentStates) {
      const { root, label } = await mountBadge(state);
      expect(label.textContent).toBe(labelOf(state));
      expect(label.getBoundingClientRect().width).toBeGreaterThan(0);
      labels.add(label.textContent!);
      const pixels = colorsOf(await shoot(root));
      const fill = dominant(pixels);
      expect(fill, state).toBe(computedHex(getComputedStyle(root).backgroundColor));
      // the darkest rendered pixel is the ink of the glyph and the label (the on-state text color)
      const ink = pixels.reduce((a, b) => (luminance(b, 'normal') < luminance(a, 'normal') ? b : a));
      expect(ink, state).toBe(computedHex(getComputedStyle(root).color));
      for (const kind of simulations) {
        const value = contrast(luminance(fill, kind), luminance(ink, kind));
        expect(value, `${state} ${kind}`).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      }
    }
    expect(labels.size).toBe(agentStates.length);
  });

  it('the glyphs read from the simulated pixels keep distinct silhouettes', async () => {
    for (const kind of simulations) {
      const masks: Mask[] = [];
      for (const state of agentStates) {
        const { root, icon } = await mountBadge(state);
        const fill = dominant(colorsOf(await shoot(root)));
        const image = await shoot(icon);
        expect(image.width).toBe(image.height);
        // ink: a simulated pixel darker than half of the simulated fill
        const half = luminance(fill, kind) / 2;
        const ink = Uint8Array.from(colorsOf(image), (color) => (luminance(color, kind) < half ? 1 : 0));
        masks.push({ size: image.width, bits: fillEnclosed(ink, image.width) });
      }
      for (const mask of masks) expect(area(mask), kind).toBeGreaterThan(0);
      const matrix = iouMatrix(masks);
      console.info(`Silhouette IoU from the ${kind} pixels (${masks[0]!.size}x${masks[0]!.size}):\n${formatMatrix(agentStates, matrix)}`);
      agentStates.forEach((a, i) =>
        agentStates.forEach((b, j) => {
          if (i !== j) expect(matrix[i]![j], `${kind}: ${a} / ${b}`).toBeLessThanOrEqual(SILHOUETTE_MAX_IOU);
        }),
      );
    }
  });

  it('the rendered fills reproduce the 5 pairs / 8 measurements accepted in ADR-0002 as known exceptions, and no new pair', async () => {
    const colors: Record<string, string> = {};
    for (const state of agentStates) colors[state] = dominant(colorsOf(await shoot((await mountBadge(state)).root)));
    // the accent is not part of the badge; a swatch of its token is rendered next to it so the 21 pairs of ADR-0002 are complete
    const swatch = document.body.appendChild(document.createElement('span'));
    swatch.style.cssText = 'display: inline-block; inline-size: var(--space-5); block-size: var(--space-5); background-color: var(--color-accent-default)';
    cleanups.push(() => swatch.remove());
    colors.accent = dominant(colorsOf(await shoot(swatch)));

    const below: Record<string, number> = {};
    for (const [a, b] of pairs()) {
      for (const kind of simulations) {
        const value = deltaE2000(labSimulated(colors[a]!, kind), labSimulated(colors[b]!, kind));
        if (value < DELTA_E_THRESHOLD) below[`${a}|${b}|${kind}`] = value;
      }
    }
    console.info(`Rendered fills: ${JSON.stringify(colors)}\nBelow ΔE00 ${DELTA_E_THRESHOLD} (accepted exceptions of ADR-0002):\n${Object.entries(below).map(([k, v]) => `  ${k} ${v.toFixed(4)}`).join('\n')}`);
    expect(Object.keys(knownBelowThreshold)).toHaveLength(8);
    expect(new Set(Object.keys(knownBelowThreshold).map((key) => key.split('|').slice(0, 2).join('|'))).size).toBe(5);
    // a new pair below the threshold, or an accepted one that reached it, fails here
    expect(Object.keys(below).sort()).toEqual(Object.keys(knownBelowThreshold).sort());
    for (const [key, value] of Object.entries(knownBelowThreshold)) expect(Math.abs(below[key]! - value), key).toBeLessThanOrEqual(0.01);
  });
});
