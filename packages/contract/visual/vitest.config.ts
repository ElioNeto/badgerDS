import { playwright } from '@vitest/browser-playwright';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { VISUAL_VIEWPORT, visualExpectConfig } from '../src/visual-config';

// Reusable visual config: a component package copies this file (include glob and screenshot directory)
// and keeps the rest. Baselines: visual/__screenshots__, Linux only, produced by `node visual/run.mjs update`.
const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: here,
  test: {
    include: ['tests/**/*.visual.ts'],
    testTimeout: 30000,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium', viewport: VISUAL_VIEWPORT }],
      expect: visualExpectConfig(join(here, '__screenshots__'), join(here, '.diff')),
    },
  },
});
