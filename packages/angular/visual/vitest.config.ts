import { playwright } from '@vitest/browser-playwright';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { VISUAL_VIEWPORT, visualExpectConfig } from '@teamcode/badgerds-contract/visual-config';

// Visual snapshots of the Angular components (copy of packages/contract/visual/vitest.config.ts). Baselines:
// visual/__screenshots__, Linux only, produced in the pinned image by
// corepack pnpm --dir packages/angular run visual:update
const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: here,
  optimizeDeps: { include: ['@angular/compiler', '@angular/core', '@angular/forms', '@angular/platform-browser'] },
  test: {
    include: ['tests/**/*.visual.ts'],
    setupFiles: ['../test/setup.ts'],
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
