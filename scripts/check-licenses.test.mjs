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
  it('allows a license only for the package named in packageExceptions', () => {
    const pkgEx = [{ name: 'caniuse-lite', license: 'CC-BY-4.0', reason: 'build-time data', review: 'reavaliar no release' }];
    const byLicense = {
      'CC-BY-4.0': [
        { name: 'caniuse-lite', versions: ['1.0.30001835'] },
        { name: 'other-data', versions: ['1.0.0'] },
      ],
    };
    expect(findViolations(byLicense, allowed, [], pkgEx)).toEqual([{ name: 'other-data', versions: ['1.0.0'], license: 'CC-BY-4.0' }]);
    expect(findViolations({ 'CC-BY-4.0': [byLicense['CC-BY-4.0'][0]] }, allowed, [], pkgEx)).toEqual([]);
    // the exception names a license: another license on the same package stays a violation
    expect(findViolations({ 'MPL-2.0': [{ name: 'caniuse-lite', versions: ['2'] }] }, allowed, [], pkgEx)).toHaveLength(1);
    // WITH rules unchanged by a package exception
    expect(isAllowed('MIT WITH Classpath-exception-2.0', allowed, [])).toBe(false);
  });

  it('keeps CC-BY-4.0 disallowed globally in the committed allowlist, with the exceptions only for caniuse-lite, axe-core and the font packages', async () => {
    const { readFileSync } = await import('node:fs');
    const list = JSON.parse(readFileSync(new URL('../.license-allowlist.json', import.meta.url), 'utf8'));
    expect(list.allowed).not.toContain('CC-BY-4.0');
    expect(list.exceptions).toEqual([]);
    expect(list.packageExceptions).toEqual([
      expect.objectContaining({ name: 'caniuse-lite', license: 'CC-BY-4.0', review: 'reavaliar no release' }),
      expect.objectContaining({ name: 'axe-core', license: 'MPL-2.0', review: 'reavaliar no release' }),
      expect.objectContaining({ name: '@fontsource/inter', license: 'OFL-1.1', review: 'reavaliar no release' }),
      expect.objectContaining({ name: '@fontsource/jetbrains-mono', license: 'OFL-1.1', review: 'reavaliar no release' }),
    ]);
    for (const exception of list.packageExceptions) expect(exception.reason).toBeTruthy();
    // the exceptions name one license each: the licenses stay disallowed globally
    expect(list.allowed).not.toContain('MPL-2.0');
    expect(list.allowed).not.toContain('OFL-1.1');
  });
});
