import { describe, expect, it } from 'vitest';
import { wrapTarget } from '../src/dialog/wrap';

describe('wrapTarget', () => {
  const stops = ['a', 'b', 'c'];
  it('wraps Tab from the last stop to the first', () => expect(wrapTarget(stops, 'c', false)).toBe('a'));
  it('wraps Shift+Tab from the first stop to the last', () => expect(wrapTarget(stops, 'a', true)).toBe('c'));
  it('leaves the middle to the platform', () => {
    expect(wrapTarget(stops, 'b', false)).toBeNull();
    expect(wrapTarget(stops, 'b', true)).toBeNull();
  });
  it('leaves Tab from the first and Shift+Tab from the last to the platform', () => {
    expect(wrapTarget(stops, 'a', false)).toBeNull();
    expect(wrapTarget(stops, 'c', true)).toBeNull();
  });
  it('pulls focus back in when it is outside the stops or nowhere', () => {
    expect(wrapTarget(stops, null, false)).toBe('a');
    expect(wrapTarget(stops, 'x', false)).toBe('a');
    expect(wrapTarget(stops, 'x', true)).toBe('c');
  });
  it('does nothing without stops', () => expect(wrapTarget([], null, false)).toBeNull());
  it('a single stop always wraps to itself', () => {
    expect(wrapTarget(['a'], 'a', false)).toBe('a');
    expect(wrapTarget(['a'], 'a', true)).toBe('a');
  });
});
