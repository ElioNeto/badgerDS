// Vitest browser commands shared by the component suites. They run on the Node side, with the Playwright page,
// and are registered in each browser config (`test.browser.commands`); tests call them through `commands` from
// 'vitest/browser'.
import type { BrowserCommand } from 'vitest/node';

/** Emulates `forced-colors: active` (or turns it off with `none`) for the page under test. */
export const emulateForcedColors: BrowserCommand<['active' | 'none']> = async (context, value) => {
  await context.page.emulateMedia({ forcedColors: value });
};

/** Emulates the operating system reduced-motion preference. */
export const emulateReducedMotion: BrowserCommand<['reduce' | 'no-preference']> = async (context, value) => {
  await context.page.emulateMedia({ reducedMotion: value });
};

export const browserCommands = { emulateForcedColors, emulateReducedMotion };

declare module 'vitest/browser' {
  interface BrowserCommands {
    emulateForcedColors: (value: 'active' | 'none') => Promise<void>;
    emulateReducedMotion: (value: 'reduce' | 'no-preference') => Promise<void>;
  }
}
