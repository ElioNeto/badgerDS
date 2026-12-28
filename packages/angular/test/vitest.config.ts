import { browserCommands } from '@teamcode/badgerds-contract/browser-commands';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// Real-browser suites of the package. From the workspace root run
// corepack pnpm --dir packages/angular run test:browser
// Pre-bundled up front: a dependency discovered mid-run makes Vite reload the page and fail the tests of that run.
export default defineConfig({
  optimizeDeps: { include: ['axe-core', '@angular/compiler', '@angular/core', '@angular/forms', '@angular/platform-browser'] },
  test: {
    include: ['test/*.browser.ts'],
    setupFiles: ['test/setup.ts'],
    attachmentsDir: 'node_modules/.vitest/attachments',
    browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' }], commands: browserCommands },
  },
});
