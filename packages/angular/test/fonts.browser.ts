import { describe, expect, it } from 'vitest';
import '../src/base.css';

const families = ['Inter', 'JetBrains Mono'];

describe('base.css fonts', () => {
  it('loads Inter and JetBrains Mono from the package itself, with no external request', async () => {
    for (const family of families) await document.fonts.load(`400 16px "${family}"`);
    const loaded = [...document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family.replaceAll('"', ''));
    for (const family of families) expect(loaded).toContain(family);

    const origin = window.location.origin;
    const requests = performance.getEntriesByType('resource').map((entry) => entry.name);
    expect(requests.filter((url) => url.endsWith('.woff2')).length).toBeGreaterThanOrEqual(families.length);
    expect(requests.filter((url) => !url.startsWith(origin))).toEqual([]);
  });
});
