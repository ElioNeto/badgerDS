import { join } from 'node:path';

/** Fixed viewport of every visual snapshot. */
export const VISUAL_VIEWPORT = { width: 480, height: 320 } as const;

/**
 * The `test.browser.expect` block of a visual vitest config. Baselines are Linux-only
 * (`<name>-<browser>-linux.png` under `screenshotsDir`) and are produced and compared inside the pinned
 * Playwright image (see visual/run.mjs); a diff is written under `diffDir`.
 */
export function visualExpectConfig(screenshotsDir: string, diffDir: string) {
  return {
    toMatchScreenshot: {
      resolveScreenshotPath: ({ arg, browserName, platform, ext }: { arg: string; browserName: string; platform: string; ext: string }) =>
        join(screenshotsDir, `${arg}-${browserName}-${platform}${ext}`),
      resolveDiffPath: ({ arg, browserName, platform, ext }: { arg: string; browserName: string; platform: string; ext: string }) =>
        join(diffDir, `${arg}-${browserName}-${platform}${ext}`),
    },
  };
}
