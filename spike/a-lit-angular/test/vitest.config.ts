import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// From the workspace root, build both packages with
// corepack pnpm --filter spike-a-lit --filter spike-a-lit-angular run build
// then run corepack pnpm --filter spike-a-lit-angular run test:browser.
// The tests use the Chromium install shared with the consumer runner.
export default defineConfig({
  test: {
    include: ['test/*.browser.ts'],
    attachmentsDir: 'node_modules/.vitest/attachments',
    browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' }] },
  },
});
