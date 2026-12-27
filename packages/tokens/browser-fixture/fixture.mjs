// Fixture for the browser tests of the tokens package. It renders markup with the PACKAGED css (the
// tokens.css and a11y.css that buildTokens writes to dist/), in Chromium through Playwright, and samples
// pixels of a screenshot. The fixture holds no color literal: it takes colors from the tokens and from system
// colors, like any product code (the literal-color lint covers this directory).
import { chromium } from 'playwright';

/**
 * A complete page that loads the packaged css and renders `body`. The page background is the system color
 * Canvas (the dark scheme sets it, tokens.css declares color-scheme: dark), which differs from every
 * surface and from the ring colors, so a clipped ring is not mistaken for a ring or for a surface.
 * @param {{ tokensCss: string; a11yCss: string; body: string }} parts
 */
export function pageHtml({ tokensCss, a11yCss, body }) {
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<style>${tokensCss}</style>
<style>${a11yCss}</style>
<style>html, body { margin: 0; } body { background: Canvas; color: CanvasText; font: 14px/1 sans-serif; }</style>
</head>
<body>${body}</body>
</html>`;
}

/** Launches the Chromium installed for Playwright (the same one the other browser suites use). */
export async function launchChromium() {
  return chromium.launch({ headless: true });
}

/**
 * Pixels of the PNG of a screenshot, by position. Decoded in the page with a canvas, so no image library is needed.
 * @param {import('playwright').Page} page
 * @param {Buffer} png
 * @param {[number, number][]} points positions in the screenshot, in CSS pixels (device scale factor 1)
 * @returns {Promise<[number, number, number][]>}
 */
export async function pixelsOf(page, png, points) {
  return page.evaluate(
    async ({ base64, at }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('no 2d context');
      context.drawImage(image, 0, 0);
      return at.map(([x, y]) => {
        const data = context.getImageData(x, y, 1, 1).data;
        return /** @type {[number, number, number]} */ ([data[0] ?? -1, data[1] ?? -1, data[2] ?? -1]);
      });
    },
    { base64: png.toString('base64'), at: points },
  );
}

/**
 * Samples the pixels around the (focused) control `selector`: the gap between the control and its ring, the
 * ring itself, the fill of the control and the surface beyond the ring, on the four sides.
 * `width` and `offset` are the focus width and offset in CSS pixels. The control must sit at integer
 * coordinates and have an integer size.
 * @param {import('playwright').Page} page
 * @param {string} selector
 * @param {{ width: number; offset: number }} focus
 */
export async function probeRing(page, selector, { width, offset }) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} is not rendered`);
  const margin = offset + width + 6;
  const left = Math.round(box.x);
  const top = Math.round(box.y);
  const w = Math.round(box.width);
  const h = Math.round(box.height);
  const png = await page.screenshot({ clip: { x: left - margin, y: top - margin, width: w + 2 * margin, height: h + 2 * margin } });
  // the control occupies [margin, margin + w) x [margin, margin + h) in the screenshot; distance d >= 1 is
  // the d-th pixel outside an edge
  const midX = margin + Math.floor(w / 2);
  const midY = margin + Math.floor(h / 2);
  /** @param {number} d @returns {[number, number][]} */
  const around = (d) => [
    [midX, margin - d],
    [midX, margin + h + d - 1],
    [margin - d, midY],
    [margin + w + d - 1, midY],
  ];
  const range = (/** @type {number} */ from, /** @type {number} */ to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const gapDistances = range(1, offset);
  const ringDistances = range(offset + 1, offset + width);
  const outsideDistance = offset + width + 3;
  // The fill is sampled 3px inside the top-left corner, NOT at the center: the center holds the control's text, whose
  // anti-aliasing is font and platform dependent (Linux headless Chromium renders the glyph a few levels darker than
  // Windows there), while a corner of the box is a flat fill on every platform.
  const all = [...gapDistances.flatMap(around), ...ringDistances.flatMap(around), ...around(outsideDistance), /** @type {[number, number]} */ ([margin + 3, margin + 3])];
  const pixels = await pixelsOf(page, png, all);
  const gapCount = gapDistances.length * 4;
  const ringCount = ringDistances.length * 4;
  return {
    gap: pixels.slice(0, gapCount),
    ring: pixels.slice(gapCount, gapCount + ringCount),
    outside: pixels.slice(gapCount + ringCount, gapCount + ringCount + 4),
    fill: /** @type {[number, number, number]} */ (pixels[pixels.length - 1]),
  };
}

/**
 * Whether a probe shows the ring the way the design requires: every gap pixel is the adjacent surface, every
 * ring pixel is the ring color, the control is its fill (sampled in a corner, away from its text). A clipped ring fails the ring test; an inset ring
 * (drawn over the control) fails the gap test.
 * @param {Awaited<ReturnType<typeof probeRing>>} probe
 * @param {{ surface: [number, number, number]; ring: [number, number, number]; fill: [number, number, number] }} expected
 */
export function ringIsExposed(probe, expected) {
  const same = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a.length === b.length && a.every((v, i) => v === b[i]);
  return probe.gap.every((p) => same(p, expected.surface)) && probe.ring.every((p) => same(p, expected.ring)) && same(probe.fill, expected.fill);
}

/** @param {string} hex #rrggbb @returns {[number, number, number]} */
export function rgbOf(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`not a #rrggbb color: ${hex}`);
  return /** @type {[number, number, number]} */ ([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
}
