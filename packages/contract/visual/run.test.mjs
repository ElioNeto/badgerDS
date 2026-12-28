// The baseline is only meaningful if it is generated and compared in the image the CI `visual` job uses.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { IMAGE, containerScript } from './run.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');

describe('visual runner', () => {
  it('pins the same Playwright image as the CI visual job', () => {
    expect(IMAGE).toMatch(/^mcr\.microsoft\.com\/playwright@sha256:[0-9a-f]{64}$/);
    expect(readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8')).toContain(`image: ${IMAGE}`);
  });

  it('updates the baseline only in update mode and always builds the tokens first', () => {
    expect(containerScript('update')).toContain('--update');
    expect(containerScript('verify')).not.toContain('--update');
    expect(containerScript('verify')).toContain('badgerds-tokens run build');
  });
});
