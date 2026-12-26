import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

// The Angular bundle is built by `ng build` and served as static files; the scenarios then run in
// the real browser page next to it, so real keyboard events reach the real elements.
export default defineConfig({
  publicDir: 'dist/browser',
  test: {
    include: ['tests/**/*.consumer.ts'],
    browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: 'chromium' }] },
  },
});
