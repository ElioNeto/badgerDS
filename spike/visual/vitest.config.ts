import { playwright } from '@vitest/browser-playwright';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// One run per variant (VISUAL_VARIANT = a-react | a-angular | b-react | b-angular). The variant page
// built by build-variants.mjs is served as static files and the states run in the real browser page next
// to it. Baselines live in spike/visual/__screenshots__/<variant>/<state>-chromium-linux.png and are
// generated on Linux only (see run.mjs and update-baseline.mjs).
const here = dirname(fileURLToPath(import.meta.url));
const variant = process.env.VISUAL_VARIANT;
if (!variant || !/^[a-z]+-[a-z]+$/.test(variant)) throw new Error('VISUAL_VARIANT must be set (a-react, a-angular, b-react, b-angular)');

export default defineConfig({
  root: here,
  publicDir: join(here, '.build', 'dist', variant),
  define: { __VARIANT__: JSON.stringify(variant) },
  test: {
    include: ['tests/**/*.visual.ts'],
    testTimeout: 30000,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium', viewport: { width: 480, height: 320 } }],
      expect: {
        toMatchScreenshot: {
          resolveScreenshotPath: ({ arg, browserName, platform, ext }) => join(here, '__screenshots__', variant, `${arg}-${browserName}-${platform}${ext}`),
          resolveDiffPath: ({ arg, browserName, platform, ext }) => join(here, '.build', 'diff', variant, `${arg}-${browserName}-${platform}${ext}`),
        },
      },
    },
  },
});
