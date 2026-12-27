import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// From the workspace root run corepack pnpm --filter spike-a-lit-angular run test:browser
// (it builds spike-a-lit and this package first; the root test script runs it too).
// The tests use the Chromium install shared with the consumer runner.
export default defineConfig({
  test: {
    include: ['test/*.browser.ts'],
    attachmentsDir: 'node_modules/.vitest/attachments',
    browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' }] },
  },
});
