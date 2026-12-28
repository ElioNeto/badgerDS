import { describe, expect, it } from 'vitest';
import '../src/base.css';

const families = ['Inter', 'JetBrains Mono'];
// Every face base.css imports.
const faces = ['400 16px "Inter"', '500 16px "Inter"', '600 16px "Inter"', '400 16px "JetBrains Mono"', '500 16px "JetBrains Mono"'];

describe('base.css fonts', () => {
  it('loads Inter and JetBrains Mono from the package itself, with no external request', async () => {
    for (const face of faces) await document.fonts.load(face);
    const loaded = [...document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family.replaceAll('"', ''));
    for (const family of families) expect(loaded).toContain(family);

    const origin = window.location.origin;
    const requests = performance.getEntriesByType('resource').map((entry) => entry.name);
    expect(requests.filter((url) => url.endsWith('.woff2')).length).toBeGreaterThanOrEqual(faces.length);
    expect(requests.filter((url) => !url.startsWith(origin))).toEqual([]);
  });
});
