import { describe, expect, it } from 'vitest';
import { findViolations, isAllowed } from './check-licenses.mjs';

const allowed = ['MIT', 'ISC', 'Apache-2.0'];

describe('check-licenses', () => {
  it('accepts allowlisted licenses and OR expressions with one allowed side', () => {
    expect(isAllowed('MIT', allowed)).toBe(true);
    expect(isAllowed('(MIT OR MPL-2.0)', allowed)).toBe(true);
    expect(isAllowed('Apache-2.0 OR MIT', allowed)).toBe(true);
    expect(isAllowed('MIT AND (ISC OR GPL-3.0-only)', allowed)).toBe(true);
    expect(isAllowed('GPL-3.0-only OR (MIT AND ISC)', allowed)).toBe(true);
  });

  it('rejects copyleft or unknown licenses and AND with a forbidden side', () => {
    expect(isAllowed('MPL-2.0', allowed)).toBe(false);
    expect(isAllowed('GPL-3.0-only', allowed)).toBe(false);
    expect(isAllowed('MIT AND GPL-3.0-only', allowed)).toBe(false);
    expect(isAllowed('Unknown', allowed)).toBe(false);
    expect(isAllowed('GPL-3.0-only AND (MIT OR ISC)', allowed)).toBe(false);
    expect(isAllowed('(MIT OR ISC) AND GPL-3.0-only', allowed)).toBe(false);
    expect(isAllowed('(MIT', allowed)).toBe(false);
    expect(isAllowed('MIT WITH OR', allowed)).toBe(false);
    expect(isAllowed('MIT WITH Classpath-exception-2.0', allowed)).toBe(false);
    expect(isAllowed('MIT OR ISC WITH Classpath-exception-2.0', allowed)).toBe(true);
    expect(isAllowed('MIT AND', allowed)).toBe(false);
  });

  it('accepts WITH only for an explicitly allowed exception', () => {
    expect(isAllowed('MIT WITH Classpath-exception-2.0', allowed, ['Classpath-exception-2.0'])).toBe(true);
    expect(isAllowed('MIT WITH Other-exception', allowed, ['Classpath-exception-2.0'])).toBe(false);
  });

  it('lists the offending packages', () => {
    const v = findViolations({ MIT: [{ name: 'a', versions: ['1'] }], 'MPL-2.0': [{ name: 'b', versions: ['2'] }] }, allowed);
    expect(v).toEqual([{ name: 'b', versions: ['2'], license: 'MPL-2.0' }]);
  });
});
