type Rgb = [number, number, number];

const HEX = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/;
const RGBA = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d*\.?\d+)\s*\)$/;

function parseHex(input: string): Rgb {
  const m = HEX.exec(input);
  if (!m) throw new Error(`Invalid hex color: "${input}"`);
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

function parseForeground(input: string): { rgb: Rgb; alpha: number } {
  if (HEX.test(input)) return { rgb: parseHex(input), alpha: 1 };
  const m = RGBA.exec(input);
  if (!m) throw new Error(`Invalid color: "${input}"`);
  const rgb: Rgb = [Number(m[1]), Number(m[2]), Number(m[3])];
  const alpha = Number(m[4]);
  if (rgb.some((c) => c > 255)) throw new Error(`rgba channel out of range: "${input}"`);
  if (!(alpha >= 0 && alpha <= 1)) throw new Error(`rgba alpha out of range: "${input}"`);
  return { rgb, alpha };
}

function linearize(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb;
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function contrastRatio(fg: string, bg: string): number {
  const back = parseHex(bg);
  const { rgb, alpha } = parseForeground(fg);
  const composed = rgb.map((c, i) => alpha * c + (1 - alpha) * back[i]) as Rgb;
  const l1 = relativeLuminance(composed);
  const l2 = relativeLuminance(back);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}
