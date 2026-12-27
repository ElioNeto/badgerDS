import { describe, expect, it } from 'vitest';
import { collectTabStops, wrapTarget, type TabProbe } from '../src/dialog/wrap';

type Item = { id: string; tabIndex: number; blocked?: boolean; hidden?: boolean };
const probe: TabProbe<Item> = { tabIndex: (e) => e.tabIndex, blocked: (e) => !!e.blocked, visible: (e) => !e.hidden };
const ids = (items: Item[]) => items.map((i) => i.id);

describe('collectTabStops', () => {
  it('drops negative tabindex, blocked (disabled, inert) and effectively hidden candidates', () => {
    const items: Item[] = [
      { id: 'a', tabIndex: 0 },
      { id: 'neg', tabIndex: -1 },
      { id: 'dis', tabIndex: 0, blocked: true },
      { id: 'hid', tabIndex: 0, hidden: true },
      { id: 'b', tabIndex: 0 },
    ];
    expect(ids(collectTabStops(items, probe))).toEqual(['a', 'b']);
  });
  it('a hidden last button does not mask the real last stop', () => {
    const items: Item[] = [{ id: 'first', tabIndex: 0 }, { id: 'last', tabIndex: 0 }, { id: 'ghost', tabIndex: 0, hidden: true }];
    const stops = collectTabStops(items, probe);
    expect(ids(stops).at(-1)).toBe('last');
    expect(wrapTarget(stops, stops[1] ?? null, false)).toBe(stops[0]);
  });
  it('orders positive tabindex first (ascending, stable), then tabindex 0 in DOM order', () => {
    const items: Item[] = [
      { id: 'z0', tabIndex: 0 },
      { id: 'p3', tabIndex: 3 },
      { id: 'p1a', tabIndex: 1 },
      { id: 'z1', tabIndex: 0 },
      { id: 'p1b', tabIndex: 1 },
    ];
    expect(ids(collectTabStops(items, probe))).toEqual(['p1a', 'p1b', 'p3', 'z0', 'z1']);
  });
  it('wraps on the effective edges when a positive tabindex reorders the dialog', () => {
    const items: Item[] = [{ id: 'dom-first', tabIndex: 0 }, { id: 'dom-last', tabIndex: 5 }];
    const stops = collectTabStops(items, probe);
    expect(wrapTarget(stops, stops[1] ?? null, false)).toBe(stops[0]);
    expect(wrapTarget(stops, stops[0] ?? null, true)).toBe(stops[1]);
    expect(ids(stops)).toEqual(['dom-last', 'dom-first']);
  });
});

describe('wrapTarget', () => {
  const stops = ['a', 'b', 'c'];
  it('wraps Tab from the last stop to the first', () => expect(wrapTarget(stops, 'c', false)).toBe('a'));
  it('wraps Shift+Tab from the first stop to the last', () => expect(wrapTarget(stops, 'a', true)).toBe('c'));
  it('leaves the middle and the other edges to the platform', () => {
    expect(wrapTarget(stops, 'b', false)).toBeNull();
    expect(wrapTarget(stops, 'b', true)).toBeNull();
    expect(wrapTarget(stops, 'a', false)).toBeNull();
    expect(wrapTarget(stops, 'c', true)).toBeNull();
  });
  it('ignores focus that is not on a stop (outside, programmatic, nowhere)', () => {
    expect(wrapTarget(stops, null, false)).toBeNull();
    expect(wrapTarget(stops, 'x', false)).toBeNull();
    expect(wrapTarget(stops, 'x', true)).toBeNull();
  });
  it('does nothing without stops and a single stop wraps to itself', () => {
    expect(wrapTarget([], null, false)).toBeNull();
    expect(wrapTarget(['a'], 'a', false)).toBe('a');
    expect(wrapTarget(['a'], 'a', true)).toBe('a');
  });
});
