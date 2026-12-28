import { describe, expect, it } from 'vitest';
import { area, centered, convexHull, iou, outerShape } from '../src/raster';

/** A mask from rows of `#` (ink) and `.`. */
function grid(rows: string[]): Uint8Array {
  return Uint8Array.from(rows.join('').split(''), (c) => (c === '#' ? 1 : 0));
}

describe('convexHull', () => {
  it('fills the area an open stroke spans (an L becomes its triangle)', () => {
    const ink = grid(['#....', '#....', '#....', '#....', '#####']);
    const hull = convexHull(ink, 5);
    expect([...hull].reduce((a, b) => a + b, 0)).toBeGreaterThan([...ink].reduce((a, b) => a + b, 0));
    // the corner opposite the L stays out, the inside of the angle is in
    expect(hull[4]).toBe(0);
    expect(hull[3 * 5 + 1]).toBe(1);
  });

  it('keeps a filled square as it is and an empty mask empty', () => {
    expect([...convexHull(grid(['...', '.#.', '...']), 3)]).toEqual([0, 0, 0, 0, 1, 0, 0, 0, 0]);
    expect([...convexHull(new Uint8Array(9), 3)].every((b) => b === 0)).toBe(true);
  });
});

describe('outerShape', () => {
  it('compares shape, not position: the same stroke shifted gives IoU 1', () => {
    const a = grid(['#.....', '#.....', '###...', '......', '......', '......']);
    const b = grid(['......', '......', '......', '..#...', '..#...', '..###.']);
    expect(iou(outerShape(a, 6), outerShape(b, 6))).toBe(1);
  });

  it('centered never loses a pixel', () => {
    const mask = { size: 4, bits: grid(['##..', '#...', '....', '....']) };
    expect(area(centered(mask))).toBe(area(mask));
  });

  it('tells a vertical bar from a horizontal one', () => {
    const v = grid(['..#..', '..#..', '..#..', '..#..', '..#..']);
    const h = grid(['.....', '.....', '#####', '.....', '.....']);
    expect(iou(outerShape(v, 5), outerShape(h, 5))).toBeLessThan(0.5);
  });
});
