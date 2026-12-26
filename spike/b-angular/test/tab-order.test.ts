import { describe, expect, it } from 'vitest';
import { wrapTarget } from '../dialog/tab-order';

describe('native dialog Tab wrapping', () => {
  const stops = ['first', 'middle', 'last'];

  it('wraps at either edge', () => {
    expect(wrapTarget(stops, 'last', false)).toBe('first');
    expect(wrapTarget(stops, 'first', true)).toBe('last');
    expect(wrapTarget(['only'], 'only', false)).toBe('only');
  });

  it('leaves interior focus movement to the browser', () => {
    expect(wrapTarget(stops, 'first', false)).toBeNull();
    expect(wrapTarget(stops, 'middle', true)).toBeNull();
    expect(wrapTarget(stops, 'last', true)).toBeNull();
  });

  it('chooses the entry edge when focus is off the tab sequence', () => {
    expect(wrapTarget(stops, null, false)).toBe('first');
    expect(wrapTarget(stops, 'dialog', true)).toBe('last');
    expect(wrapTarget([], null, false)).toBeNull();
  });
});
