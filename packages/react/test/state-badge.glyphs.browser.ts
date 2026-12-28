// Proof of ADR-0002 on the rendered state badge, React implementation. The same suite runs in packages/angular (only
// the import block differs). The author accepted 5 pairs / 8 measurements of the state colors below the color-blind
// threshold on the condition that F2 proves, on what is rendered, that each state keeps a glyph of distinct silhouette
// and a visible label, also under simulated protanopia, deuteranopia and tritanopia:
// 1. silhouettes: each glyph, as rendered in the badge, is rasterized and its outer shape (convex hull, centroid
//    aligned, see packages/contract/src/raster.ts) is compared with every other one (IoU);
// 2. color-blind: the badge pixels are simulated with the matrices of the token test (packages/tokens/test); the label
//    region and the glyph region, each measured on its own crop, keep their contrast against the simulated fill, and
//    the state fills reproduce exactly the accepted exceptions of ADR-0002 (read from the token test data, not
//    retyped) and no new pair.
// The labels are free text from the consumer: giving each state a visible, distinct, non-empty label is the
// consumer's obligation (contract, prop `label`). The label claims below hold for labels that meet it.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../src/base.css';
import { agentStates, type AgentState } from '@teamcode/badgerds-contract/components/state-badge';
import { area, decodePng, iou, outerShape, silhouette, type Mask } from '@teamcode/badgerds-contract/raster';
import { page } from 'vitest/browser';
import { afterEach, describe, expect, it } from 'vitest';
import { knownBelowThreshold, pairs, THRESHOLD as DELTA_E_THRESHOLD } from '../../tokens/test/color-blind-exceptions';
import { deltaE2000, labSimulated, simulateLinear, toLinear, type Rgb, type Simulation } from '../../tokens/test/color-science';
import { iconAdapter, stateBadgeAdapter } from './adapter';

/**
 * HYPOTHESIS, fixed before the first run and never tuned to make a pair pass: two glyphs have distinct silhouettes
 * when the IoU of their outer shapes is at most 0.70. No norm or study is behind the number; if a pair goes above it,
 * the glyphs are redrawn, not the threshold.
 */
const SILHOUETTE_MAX_IOU = 0.7;
/** Size of the silhouette raster, in pixels. */
const RASTER = 64;
/** Contrast the glyph and the label must keep against the fill under each simulation (text, WCAG 1.4.3). */
const MIN_TEXT_CONTRAST = 4.5;
const simulations: Simulation[] = ['protanopia', 'deuteranopia', 'tritanopia'];
/** Neutral test labels, distinct per state, as the contract asks of the consumer. */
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

/** Mounts an icon and returns its svg; unmounted after the test. */
async function mountIcon(name: string) {
  const adapter = iconAdapter();
  const handle = await adapter.mount({ name, size: 'md' } as never);
  cleanups.push(() => handle.unmount());
  return adapter.locate('root') as SVGSVGElement;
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

/** The most frequent color: the fill. */
function dominant(colors: string[]): string {
  const counts = new Map<string, number>();
  for (const color of colors) counts.set(color, (counts.get(color) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]![0];
}

/** The darkest color: the ink (the on-state text color is darker than every state fill). */
const darkest = (colors: string[]) => colors.reduce((a, b) => (luminance(b, 'normal') < luminance(a, 'normal') ? b : a));

/** Screenshot of an element, as pixels. */
async function shoot(element: Element): Promise<ImageData> {
  return decodePng(await page.screenshot({ element, save: false }));
}

/** The pixels of a badge screenshot inside the box of one of its parts (the label or the glyph), and nothing else. */
async function region(root: HTMLElement, part: Element): Promise<string[]> {
  const image = await shoot(root);
  const box = root.getBoundingClientRect();
  const inner = part.getBoundingClientRect();
  const scale = image.width / box.width;
  const x0 = Math.floor((inner.left - box.left) * scale);
  const x1 = Math.ceil((inner.right - box.left) * scale);
  const y0 = Math.floor((inner.top - box.top) * scale);
  const y1 = Math.ceil((inner.bottom - box.top) * scale);
  const colors = colorsOf(image);
  const out: string[] = [];
  for (let y = Math.max(0, y0); y < Math.min(image.height, y1); y += 1) for (let x = Math.max(0, x0); x < Math.min(image.width, x1); x += 1) out.push(colors[y * image.width + x]!);
  expect(out.length).toBeGreaterThan(0);
  return out;
}

/** Contrast of the ink against the fill of a region, under each simulation (and normal vision). */
function regionContrast(colors: string[]): Record<Simulation | 'normal', number> {
  const fill = dominant(colors);
  const ink = darkest(colors);
  return Object.fromEntries((['normal', ...simulations] as const).map((kind) => [kind, contrast(luminance(fill, kind), luminance(ink, kind))])) as Record<Simulation | 'normal', number>;
}

/** `rgb(r, g, b)` (a computed color) as `#rrggbb`. */
const computedHex = (value: string) => hex(value.match(/\d+/g)!.slice(0, 3).map(Number));

describe('state glyphs have distinct silhouettes (ADR-0002, condition 2)', () => {
  it(`every pair of the six rendered glyphs has an outer-shape IoU of at most ${SILHOUETTE_MAX_IOU} (${RASTER}x${RASTER} raster)`, async () => {
    const masks: Mask[] = [];
    for (const state of agentStates) masks.push(await silhouette((await mountBadge(state)).icon, RASTER));
    for (const mask of masks) expect(area(mask)).toBeGreaterThan(RASTER); // a glyph was drawn, not an empty image
    const matrix = iouMatrix(masks);
    console.info(`Silhouette IoU of the rendered state glyphs (outer shape, ${RASTER}x${RASTER}, max ${SILHOUETTE_MAX_IOU}):\n${formatMatrix(agentStates, matrix)}`);
    agentStates.forEach((a, i) =>
      agentStates.forEach((b, j) => {
        expect(matrix[i]![j], `${a} / ${b}`).toBeCloseTo(matrix[j]![i]!, 10);
        if (i === j) expect(matrix[i]![j]).toBe(1);
        else expect(matrix[i]![j], `${a} / ${b}`).toBeLessThanOrEqual(SILHOUETTE_MAX_IOU);
      }),
    );
  });

  it('denied and limit-reached never share a glyph; with distinct labels (the consumer obligation) they never share a label', async () => {
    const denied = await mountBadge('denied');
    const limit = await mountBadge('limit-reached');
    const paths = (svg: SVGSVGElement) => [...svg.querySelectorAll('path')].map((p) => p.getAttribute('d')).join(' ');
    expect(paths(denied.icon)).not.toBe(paths(limit.icon));
    expect(denied.label.textContent).not.toBe(limit.label.textContent);
    expect(iou(await silhouette(denied.icon, RASTER), await silhouette(limit.icon, RASTER))).toBeLessThanOrEqual(SILHOUETTE_MAX_IOU);
  });

  it('the measure can fail: the same outline with other inner detail (circle and octagon icons) is above the threshold', async () => {
    const info = await silhouette(await mountIcon('info'), RASTER);
    const error = await silhouette(await mountIcon('error'), RASTER);
    const value = iou(info, error);
    console.info(`Silhouette IoU of the info (circle) and error (octagon) icons: ${value.toFixed(2)}`);
    expect(iou(info, await silhouette(await mountIcon('info'), RASTER))).toBe(1);
    expect(value).toBeGreaterThan(SILHOUETTE_MAX_IOU);
  });

  it('the measure can fail on open strokes: the same open glyph shifted by 2 units, and two similar open glyphs, are above the threshold', async () => {
    const done = await silhouette(await mountIcon('state-done'), RASTER);
    const shiftedSvg = await mountIcon('state-done');
    for (const path of shiftedSvg.querySelectorAll('path')) path.setAttribute('transform', 'translate(2 2)');
    const shifted = iou(done, await silhouette(shiftedSvg, RASTER));
    const similar = iou(done, await silhouette(await mountIcon('check'), RASTER));
    console.info(`Silhouette IoU of state-done and itself shifted by 2 units: ${shifted.toFixed(2)}; of state-done and check: ${similar.toFixed(2)}`);
    expect(shifted).toBeGreaterThan(SILHOUETTE_MAX_IOU);
    expect(similar).toBeGreaterThan(SILHOUETTE_MAX_IOU);
  });
});

describe('state badges stay distinguishable under protanopia, deuteranopia and tritanopia (ADR-0002, condition 2)', () => {
  it('the label region and the glyph region, each measured on its own, keep their contrast against the simulated fill', async () => {
    const labels = new Set<string>();
    for (const state of agentStates) {
      const { root, icon, label } = await mountBadge(state);
      expect(label.textContent).toBe(labelOf(state));
      labels.add(label.textContent!);
      const fill = computedHex(getComputedStyle(root).backgroundColor);
      for (const [name, part] of [['label', label], ['glyph', icon]] as const) {
        const colors = await region(root, part);
        expect(dominant(colors), `${state} ${name} fill`).toBe(fill);
        // the label ink is the on-state text color itself; the thin glyph stroke is antialiased at 16px, so its
        // darkest pixel is only close to it and the glyph is judged by its contrast alone
        if (name === 'label') expect(darkest(colors), `${state} label ink`).toBe(computedHex(getComputedStyle(part).color));
        const values = regionContrast(colors);
        for (const kind of simulations) expect(values[kind], `${state} ${name} ${kind}`).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      }
    }
    expect(labels.size).toBe(agentStates.length);
  });

  for (const hide of ['opacity: 0', 'color: transparent']) {
    it(`the label measurement fails when only the label is hidden (${hide})`, async () => {
      for (const state of agentStates) {
        const { root, icon, label } = await mountBadge(state);
        label.setAttribute('style', hide);
        const hidden = regionContrast(await region(root, label));
        for (const kind of simulations) expect(hidden[kind], `${state} ${kind}`).toBeLessThan(MIN_TEXT_CONTRAST);
        // the glyph is still there and still passes: the label region is measured on its own
        expect(regionContrast(await region(root, icon)).protanopia).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      }
    });
  }

  it('sanity check: the glyph outer shapes read from the simulated pixels (16x16) stay distinct', async () => {
    // A sanity check only, at the rendered size: the colour-blind evidence is the contrast above and the ΔE00 check below.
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
        masks.push(outerShape(ink, image.width));
      }
      for (const mask of masks) expect(area(mask), kind).toBeGreaterThan(0);
      const matrix = iouMatrix(masks);
      console.info(`Sanity check, outer-shape IoU from the ${kind} pixels (${masks[0]!.size / 2}x${masks[0]!.size / 2}):\n${formatMatrix(agentStates, matrix)}`);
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
