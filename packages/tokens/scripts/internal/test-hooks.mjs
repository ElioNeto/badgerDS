// INTERNAL, FOR TESTS ONLY. The tests that tamper with a build (a callback between the gate and the formatter, a
// mutation of the formatted artifacts) import this module. The public buildTokens (../build.mjs) has no hooks
// and rejects any option it does not know, and the CLI does not import this file.
import { runBuild } from './pipeline.mjs';

/**
 * @param {{ srcDir: string; outDir: string; themes?: import('../../style-dictionary.config.mjs').Theme[] }} options
 * @param {{ afterValidation?: () => void | Promise<void>; afterFormat?: (files: Record<string, string>) => void | Promise<void> }} hooks
 * @returns {Promise<void>}
 */
export const buildTokensForTest = (options, hooks) => runBuild(options, hooks);
