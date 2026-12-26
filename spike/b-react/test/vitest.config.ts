import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Real-DOM tests of the behavior no pure test can reach. From the workspace root run
// corepack pnpm --filter spike-b-react run test:browser
// (uses the Chromium install shared with the consumer runner).
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['test/*.browser.ts'],
    attachmentsDir: 'node_modules/.vitest/attachments',
    browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' }] },
  },
});
