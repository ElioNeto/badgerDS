import { describe, expect, it } from 'vitest';
import { contrastRatio, relativeLuminance } from '../src/contrast';

const within = (actual: number, expected: number) => Math.abs(actual - expected) < 1e-3;

describe('relativeLuminance', () => {
  it('is 1 for white and 0 for black', () => {
    expect(relativeLuminance([255, 255, 255])).toBeCloseTo(1, 6);
    expect(relativeLuminance([0, 0, 0])).toBeCloseTo(0, 6);
  });
});

describe('contrastRatio', () => {
  it('matches the spec table within 1e-3', () => {
    const table: [string, string, number][] = [
      ['rgba(255,255,255,0.10)', '#1f1f1f', 1.3518],
      ['#ffffff', '#0099ff', 2.9998],
      ['#000000', '#0099ff', 7.0005],
      ['#0099ff', '#1f1f1f', 5.4947],
      ['#999999', '#1f1f1f', 5.7855],
      ['#0099ff', '#303030', 4.3997],
    ];
    for (const [fg, bg, expected] of table) {
      expect(within(contrastRatio(fg, bg), expected), `${fg} on ${bg}`).toBe(true);
    }
  });

  it('is 21 for black on white and does not depend on argument order', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 6);
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 6);
  });

  it('composites alpha over the background in sRGB before linearizing', () => {
    expect(contrastRatio('rgba(255,255,255,1)', '#000000')).toBeCloseTo(21, 6);
    expect(contrastRatio('rgba(255,255,255,0)', '#1f1f1f')).toBeCloseTo(1, 6);
  });

  it('throws on a malformed color', () => {
    for (const bad of ['red', '#12345', '#gggggg', 'rgba(1,2,3)', 'rgba(1,2,3,2)', 'rgba(256,0,0,1)', '']) {
      expect(() => contrastRatio(bad, '#000000'), bad).toThrow();
    }
  });

  it('throws when the background is not an opaque #rrggbb color', () => {
    expect(() => contrastRatio('#ffffff', 'rgba(0,0,0,0.5)')).toThrow();
    expect(() => contrastRatio('#ffffff', 'blue')).toThrow();
  });
});
