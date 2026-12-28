import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Real-browser suites of the package. From the workspace root run
// corepack pnpm --dir packages/angular run test:browser
export default defineConfig({
  test: {
    include: ['test/*.browser.ts'],
    attachmentsDir: 'node_modules/.vitest/attachments',
    browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' }] },
  },
});
