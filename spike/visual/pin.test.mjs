// The visual baseline is only meaningful if it is generated and compared in the same image. These checks
// keep the digest used by update-baseline.mjs and by the CI job `visual` identical, and keep the CI job
// read-only and free of publication or credential steps.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { IMAGE } from './update-baseline.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ci = readFileSync(join(root, '.github', 'workflows', 'ci.yml'), 'utf8');
const visual = ci.slice(ci.indexOf('\n  visual:\n'), ci.indexOf('\n  audit:\n'));

describe('visual baseline image pin', () => {
  it('pins the Playwright image by sha256 digest', () => {
    expect(IMAGE).toMatch(/^mcr\.microsoft\.com\/playwright@sha256:[0-9a-f]{64}$/);
  });

  it('uses the same image in update-baseline.mjs and in the CI job', () => {
    expect(visual).toContain(`image: ${IMAGE}`);
  });

  it('runs read-only, on ubuntu-24.04, with the SHA-pinned checkout and nothing that publishes', () => {
    expect(visual).toContain('runs-on: ubuntu-24.04');
    expect(visual).toMatch(/permissions:\n\s+contents: read/);
    expect(visual).toMatch(/uses: actions\/checkout@[0-9a-f]{40}/);
    expect(visual).not.toMatch(/secrets\.|id-token|npm publish|upload-artifact|docker push/);
  });
});
