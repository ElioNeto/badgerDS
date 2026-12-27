import { describe, expect, it } from 'vitest';
import { activeStopIndex, composedContains, focusWhenReady, isCurrentCandidate, isTabStop, type TabNode } from '../src/dialog/tab-order';

function node(localName: string, attrs: Record<string, string> = {}, extra: Partial<TabNode> = {}): TabNode {
  return {
    localName,
    getAttribute: (n) => (n in attrs ? attrs[n]! : null),
    hasAttribute: (n) => n in attrs,
    ...extra,
  };
}

describe('isTabStop', () => {
  it('accepts natively tabbable controls and the delegating hosts', () => {
    for (const tag of ['button', 'select', 'textarea', 'input', 'bds-input', 'bds-button']) expect(isTabStop(node(tag))).toBe(true);
    expect(isTabStop(node('a', { href: '#' }))).toBe(true);
  });
  it('rejects controls outside the Tab order', () => {
    expect(isTabStop(node('button', { tabindex: '-1' }))).toBe(false);
    expect(isTabStop(node('button', { disabled: '' }))).toBe(false);
    expect(isTabStop(node('bds-input', { disabled: '' }))).toBe(false);
    expect(isTabStop(node('input', { type: 'hidden' }))).toBe(false);
    expect(isTabStop(node('a'))).toBe(false);
    expect(isTabStop(node('div'))).toBe(false);
  });
  it('accepts non-native elements with tabindex >= 0 and contenteditable', () => {
    expect(isTabStop(node('div', { tabindex: '0' }))).toBe(true);
    expect(isTabStop(node('div', { contenteditable: 'true' }))).toBe(true);
  });
});

describe('activeStopIndex through the composed tree', () => {
  it('finds the host stop when the active element is the control inside its shadow root', () => {
    const host = node('bds-input');
    const shadow: TabNode = { host };
    const inner = node('input', {}, { parentNode: shadow });
    const other = node('button');
    expect(composedContains(host, inner)).toBe(true);
    expect(activeStopIndex([other, host], inner)).toBe(1);
    expect(activeStopIndex([other, host], other)).toBe(0);
  });
  it('returns -1 when focus is outside every stop', () => {
    expect(activeStopIndex([node('button')], node('input'))).toBe(-1);
    expect(activeStopIndex([node('button')], null)).toBe(-1);
  });
});

describe('activeStopIndex with a focusable ancestor', () => {
  // <div tabindex=0 (A)><button (B)></div> ... <button (C, last)>
  const a = node('div', { tabindex: '0' });
  const b = node('button', {}, { parentNode: a });
  const c = node('button');
  const stops = [a, b, c];
  it('picks the closest stop, not the first ancestor in the list', () => {
    expect(activeStopIndex(stops, b)).toBe(1);
    expect(activeStopIndex(stops, a)).toBe(0);
  });
  // the trap rule used by the dialog: Shift+Tab on the first stop or Tab on the last wraps
  const next = (at: number, shift: boolean): number | null => (shift ? (at <= 0 ? stops.length - 1 : null) : at === -1 || at === stops.length - 1 ? 0 : null);
  it('Shift+Tab from the button goes to the ancestor (native, no wrap); Tab from the ancestor goes to the button', () => {
    expect(next(activeStopIndex(stops, b), true)).toBeNull();
    expect(next(activeStopIndex(stops, a), false)).toBeNull();
  });
  it('Tab from the last wraps to the first; Shift+Tab from the first wraps to the last', () => {
    expect(next(activeStopIndex(stops, c), false)).toBe(0);
    expect(next(activeStopIndex(stops, a), true)).toBe(2);
  });
});

describe('focusWhenReady', () => {
  const make = (updateComplete?: Promise<unknown>) => {
    const calls: string[] = [];
    return { calls, el: { focus: () => calls.push('focus'), updateComplete } as never };
  };
  it('focuses after the first render when still current and inside', async () => {
    const { calls, el } = make(Promise.resolve());
    focusWhenReady(el, () => true, () => true);
    expect(calls).toEqual([]);
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual(['focus']);
  });
  it('focuses synchronously when the candidate has no updateComplete', () => {
    const { calls, el } = make();
    focusWhenReady(el, () => true, () => true);
    expect(calls).toEqual(['focus']);
  });
  it('ignores the continuation when the dialog closed or reopened since (not current)', async () => {
    const { calls, el } = make(Promise.resolve());
    let current = true;
    focusWhenReady(el, () => current, () => true);
    current = false;
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual([]);
  });
  it('ignores the continuation when the candidate moved out of the dialog', async () => {
    const { calls, el } = make(Promise.resolve());
    let inside = true;
    focusWhenReady(el, () => true, () => inside);
    inside = false;
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual([]);
  });
});

describe('deferred focus validates the CURRENT candidates', () => {
  it('does not focus a candidate that lost its slot assignment although it is still a child of the host', async () => {
    const calls: string[] = [];
    const host = node('bds-dialog');
    const child = { ...node('bds-input', {}, { parentNode: host, assignedSlot: null }), focus: () => calls.push('focus'), updateComplete: Promise.resolve() };
    // the dialog's candidates come from the slot's assigned elements: the child is no longer among them
    let assigned: unknown[] = [child];
    expect(composedContains(host, child)).toBe(true); // the old "child of the host" check would accept it
    focusWhenReady(child, () => true, (c) => isCurrentCandidate(assigned, c));
    assigned = [];
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual([]);
  });
  it('still focuses a candidate that stays among the current candidates', async () => {
    const calls: string[] = [];
    const child = { ...node('button'), focus: () => calls.push('focus'), updateComplete: Promise.resolve() };
    const assigned: unknown[] = [child];
    focusWhenReady(child, () => true, (c) => isCurrentCandidate(assigned, c));
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual(['focus']);
  });
});
