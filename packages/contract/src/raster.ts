// Pixel helpers shared by the component suites (Vitest browser mode): the silhouette (outer shape) of a rendered glyph
// as a binary mask, the overlap of two masks (IoU) and the decoding of a screenshot into pixels. Only tests import this module.

/** A square binary mask, row by row: 1 inside the shape, 0 outside. */
export interface Mask {
  size: number;
  bits: Uint8Array;
}

async function pixelsOf(src: string, width: number, height: number): Promise<ImageData> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

/**
 * The silhouette of a rendered inline SVG glyph, rasterized at `size` x `size` pixels: the glyph is redrawn from the
 * rendered element (its paths, viewBox and computed stroke width, caps and joins) and every pixel with alpha >= 50% is
 * ink; the silhouette is `outerShape` of that ink. The glyphs are stroke-only (icon.css sets `fill: none` and the
 * paths carry no fill), so the redraw forces `fill: none` too; a filled glyph would need its computed fill copied.
 */
export async function silhouette(svg: SVGSVGElement, size: number): Promise<Mask> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.removeAttribute('class');
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(size));
  clone.setAttribute('height', String(size));
  const rendered = [...svg.querySelectorAll('path')];
  clone.querySelectorAll('path').forEach((path, i) => {
    const style = getComputedStyle(rendered[i]!);
    path.setAttribute('style', `fill: none; stroke: currentColor; stroke-width: ${style.strokeWidth}; stroke-linecap: ${style.strokeLinecap}; stroke-linejoin: ${style.strokeLinejoin}`);
  });
  const source = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
  const { data } = await pixelsOf(source, size, size);
  const ink = new Uint8Array(size * size);
  for (let i = 0; i < ink.length; i += 1) ink[i] = data[i * 4 + 3]! >= 128 ? 1 : 0;
  return outerShape(ink, size);
}

/**
 * The outer shape of an ink mask (`size` x `size`, row by row), compared by `iou`: the CONVEX HULL of the ink, so an
 * open stroke (an arc, a check, an arrow) counts by the area it spans and not only by its thin line, then moved so its
 * centroid is at the center of a mask twice as large (no pixel is lost), so the comparison is about shape, not
 * position: the same glyph shifted is the same silhouette. No parameter: no radius or tolerance to choose.
 */
export function outerShape(ink: Uint8Array, size: number): Mask {
  return centered({ size, bits: convexHull(ink, size) });
}

type Point = [number, number];
const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** The pixels whose center lies inside or on the convex hull of the ink pixels (each pixel taken as its square). */
export function convexHull(ink: Uint8Array, size: number): Uint8Array {
  const points: Point[] = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) if (ink[y * size + x]) points.push([x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]);
  }
  const out = new Uint8Array(size * size);
  if (points.length === 0) return out;
  // Andrew's monotone chain, counter-clockwise (in a y-down grid the sign only flips; the inside test below follows it).
  const sorted = [...new Map(points.map((p) => [`${p[0]},${p[1]}`, p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const chain = (list: Point[]) => {
    const half: Point[] = [];
    for (const p of list) {
      while (half.length >= 2 && cross(half[half.length - 2]!, half[half.length - 1]!, p) <= 0) half.pop();
      half.push(p);
    }
    half.pop();
    return half;
  };
  const hull = [...chain(sorted), ...chain([...sorted].reverse())];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const center: Point = [x + 0.5, y + 0.5];
      out[y * size + x] = hull.every((p, i) => cross(p, hull[(i + 1) % hull.length]!, center) >= 0) ? 1 : 0;
    }
  }
  return out;
}

/** The mask moved (by whole pixels) so its centroid is at the center of a mask twice its size. */
export function centered(mask: Mask): Mask {
  const { size, bits } = mask;
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let i = 0; i < bits.length; i += 1) {
    if (!bits[i]) continue;
    sx += i % size;
    sy += Math.floor(i / size);
    n += 1;
  }
  const out = new Uint8Array(4 * size * size);
  if (n === 0) return { size: 2 * size, bits: out };
  const dx = size - Math.round(sx / n + 0.5);
  const dy = size - Math.round(sy / n + 0.5);
  for (let i = 0; i < bits.length; i += 1) if (bits[i]) out[(Math.floor(i / size) + dy) * 2 * size + (i % size) + dx] = 1;
  return { size: 2 * size, bits: out };
}

/** Intersection over union of two masks of the same size (1 for identical non-empty masks, 0 for disjoint ones). */
export function iou(a: Mask, b: Mask): number {
  if (a.size !== b.size) throw new Error('masks of different sizes');
  let both = 0;
  let either = 0;
  for (let i = 0; i < a.bits.length; i += 1) {
    both += a.bits[i]! & b.bits[i]!;
    either += a.bits[i]! | b.bits[i]!;
  }
  if (either === 0) throw new Error('two empty masks');
  return both / either;
}

/** Number of pixels inside a mask. */
export const area = (mask: Mask): number => mask.bits.reduce((sum, bit) => sum + bit, 0);

/** Decodes a base64 PNG (a screenshot) into its pixels, at its own size. */
export async function decodePng(base64: string): Promise<ImageData> {
  const source = `data:image/png;base64,${base64}`;
  const probe = new Image();
  probe.src = source;
  await probe.decode();
  return pixelsOf(source, probe.naturalWidth, probe.naturalHeight);
}
