// Pixel helpers shared by the component suites (Vitest browser mode): the silhouette of a rendered glyph as a binary
// mask, the overlap of two masks (IoU) and the decoding of a screenshot into pixels. Only tests import this module.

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
 * The silhouette of a rendered inline SVG glyph at `size` x `size` pixels: the glyph is redrawn from the rendered
 * element (its paths, viewBox and computed stroke width, caps and joins), every pixel with alpha >= 50% is ink, and
 * every region the ink encloses (not reachable from the border through non-ink, 4-connected) is filled. So the mask
 * is the outer shape of the glyph: a closed outline counts as a solid shape, an open stroke only as itself.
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
  return { size, bits: fillEnclosed(ink, size) };
}

/** Fills every non-ink region not connected to the border (4-connectivity). */
export function fillEnclosed(ink: Uint8Array, size: number): Uint8Array {
  const outside = new Uint8Array(size * size);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = y * size + x;
    if (ink[i] || outside[i]) return;
    outside[i] = 1;
    stack.push(i);
  };
  for (let k = 0; k < size; k += 1) {
    push(k, 0);
    push(k, size - 1);
    push(0, k);
    push(size - 1, k);
  }
  while (stack.length > 0) {
    const i = stack.pop()!;
    const x = i % size;
    const y = (i - x) / size;
    push(x + 1, y);
    push(x - 1, y);
    push(x, y + 1);
    push(x, y - 1);
  }
  return outside.map((o) => (o ? 0 : 1));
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
