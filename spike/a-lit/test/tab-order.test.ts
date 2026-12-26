import { describe, expect, it } from 'vitest';
import { activeStopIndex, composedContains, isTabStop, type TabNode } from '../src/dialog/tab-order';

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
