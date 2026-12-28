import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';
import { browserCommands } from '../src/browser-commands';

// Browser suites: the DOM helpers (test/dom.browser.ts) and the parity suites (test/*.parity.browser.ts), where each
// contract runs on the React and the Angular adapter in one browser.
// From the workspace root run
// corepack pnpm --dir packages/contract run test:browser
// (the script builds the Angular package first: its adapter uses the built components).
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  // Pre-bundled up front: a dependency discovered mid-run makes Vite reload the page and fail the tests of that run.
  optimizeDeps: { include: ['react', 'react-dom', 'react-dom/client', '@angular/compiler', '@angular/core', '@angular/forms', '@angular/platform-browser'] },
  test: {
    include: ['test/*.browser.ts'],
    attachmentsDir: 'node_modules/.vitest/attachments',
    browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' }], commands: browserCommands },
  },
});
