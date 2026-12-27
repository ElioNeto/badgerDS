import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildTokens } from '../scripts/build.mjs';
import { buildTokensForTest } from '../scripts/internal/test-hooks.mjs';
import { computed, scope } from './cascade';
import { cleanup, fixtureSrc, readReal, tempDir } from './fixtures';

afterAll(cleanup);

type Themes = NonNullable<Parameters<typeof buildTokens>[0]['themes']>;

/** Fresh theme objects on every call: dark (default) and a light override. */
const themes = (): Themes => [
  { name: 'dark', default: true, selector: ':root, [data-theme="dark"]', colorScheme: 'dark', files: { primitive: 'primitive.json', semantic: 'semantic.json', component: 'component.json' } },
  { name: 'light', selector: '[data-theme="light"]', colorScheme: 'light', files: { primitive: 'primitive.json', semantic: 'semantic.light.json' } },
];

const lightSemantic = {
  color: { $type: 'color', surface: { base: { $value: '{color.white}' }, overlay: { $value: '{color.white}' } }, text: { primary: { $value: '{color.black}' } } },
};

const outDir = () => join(tempDir(), 'dist');
const build = async (src: string, extra: { themes?: Themes; afterValidation?: () => void } = {}) => {
  const dir = outDir();
  const { afterValidation, ...rest } = extra;
  await buildTokensForTest({ srcDir: src, outDir: dir, themes: themes(), ...rest }, { afterValidation });
  return { dir, css: readFileSync(join(dir, 'tokens.css'), 'utf8') };
};
const rejection = (promise: Promise<unknown>): Promise<Error | undefined> =>
  promise.then(
    () => undefined,
    (error: unknown) => error as Error,
  );
const white = { colorSpace: 'srgb', components: [1, 1, 1] };
const black = { colorSpace: 'srgb', components: [0, 0, 0] };

describe('a second theme is only a semantic override scope', () => {
  it('declares the component layer again in its scope, and the cascade resolves every token on a light element', async () => {
    const { css, dir } = await build(fixtureSrc({}, { 'semantic.light': lightSemantic }));
    expect(css).toContain('[data-theme="light"] {\n  color-scheme: light;');
    expect(scope(css, '[data-theme="light"]')).toContain('--dialog-background: var(--color-surface-overlay);');
    expect(scope(css, ':root, [data-theme="dark"]')).toContain('--dialog-background: var(--color-surface-overlay);');
    expect(scope(css, ':root')).not.toContain('--dialog-background');

    // the root element carries no theme
    expect(computed(css, [null], '--dialog-background')).toBe('#2b2b2b');
    // a light container inside it: the overridden token follows the theme...
    expect(computed(css, [null, 'light'], '--dialog-background')).toBe('#ffffff');
    expect(computed(css, [null, 'light'], '--input-text')).toBe('#000000');
    // ...and tokens WITHOUT an override are inherited with their right final value
    expect(computed(css, [null, 'light'], '--button-primary-background')).toBe('#0099ff');
    expect(computed(css, [null, 'light'], '--input-border')).toBe('#808080');
    expect(computed(css, [null, 'light'], '--color-state-running')).toBe('#2dd4bf');
    // the root element itself carries the light theme: the default block also matches :root, the light block wins
    expect(computed(css, ['light'], '--dialog-background')).toBe('#ffffff');
    expect(computed(css, ['light'], '--button-primary-background')).toBe('#0099ff');
    expect(computed(css, ['light'], '--input-border')).toBe('#808080');
    // a dark container nested in a light one goes back to the dark values
    expect(computed(css, ['light', 'dark'], '--dialog-background')).toBe('#2b2b2b');
    expect(computed(css, [null, 'light', 'dark'], '--input-text')).toBe('#ffffff');
    expect(computed(css, [null, 'light', 'dark'], '--button-primary-background')).toBe('#0099ff');

    // the published JSON stays the default (dark) theme
    const published = JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')) as { color: { surface: { base: string } } };
    expect(published.color.surface.base).toBe('#1f1f1f');
  });
});

describe('the effective tree of each theme is what is validated and formatted', () => {
  it('a theme token replaces the base token wholesale, never merged inside $value (base dimension, theme color)', async () => {
    const src = fixtureSrc(
      { semantic: { ...readReal('semantic'), mix: { $type: 'dimension', $value: { value: 1, unit: 'px' } } } },
      { 'semantic.light': { ...lightSemantic, mix: { $type: 'color', $value: white } } },
    );
    const { css } = await build(src);
    expect(scope(css, ':root, [data-theme="dark"]')).toContain('--mix: 1px;');
    expect(scope(css, '[data-theme="light"]')).toContain('--mix: #ffffff;');
  });

  it('wholesale replacement drops base fields the override does not have (base alpha is not inherited)', async () => {
    const src = fixtureSrc(
      { semantic: { ...readReal('semantic'), tint: { $type: 'color', $value: { ...white, alpha: 0.5 } } } },
      { 'semantic.light': { ...lightSemantic, tint: { $type: 'color', $value: black } } },
    );
    const { css } = await build(src);
    expect(scope(css, ':root, [data-theme="dark"]')).toContain('--tint: rgba(255, 255, 255, 0.5);');
    expect(scope(css, '[data-theme="light"]')).toContain('--tint: #000000;');
  });

  it('an effective tree that is invalid although each file is valid alone is rejected, naming the theme and the token, and nothing is written', async () => {
    // the group type comes from the base file, the token value from the override: a color object under "dimension"
    const src = fixtureSrc(
      { semantic: { ...readReal('semantic'), grp: { $type: 'dimension', t: { $value: { value: 1, unit: 'px' } } } } },
      { 'semantic.light': { ...lightSemantic, grp: { t: { $value: white } } } },
    );
    const dir = outDir();
    const error = await rejection(buildTokens({ srcDir: src, outDir: dir, themes: themes() }));
    expect(error?.message).toContain('theme "light"');
    expect(error?.message).toContain('/grp/t');
    expect(existsSync(dir)).toBe(false);
  });

  it('a cycle that exists only in the effective tree of a theme is rejected naming the token (base a and b literal, theme a -> b -> a)', async () => {
    const px = (value: number) => ({ $type: 'dimension', $value: { value, unit: 'px' } });
    const src = fixtureSrc(
      { semantic: { ...readReal('semantic'), a: px(1), b: px(2) } },
      { 'semantic.light': { ...lightSemantic, a: { $type: 'dimension', $value: '{b}' }, b: { $type: 'dimension', $value: '{a}' } } },
    );
    const dir = outDir();
    const error = await rejection(buildTokens({ srcDir: src, outDir: dir, themes: themes() }));
    expect(error?.message).toContain('semantic.light.json: profile violation at token "a": circular alias: a -> b -> a');
    expect(existsSync(dir)).toBe(false);
  });

  it('afterValidation cannot change what is formatted: the theme list and the files it names are frozen first', async () => {
    const src = fixtureSrc({}, { 'semantic.light': lightSemantic });
    const reference = await build(src);
    const list = themes();
    const { css } = await build(src, {
      themes: list,
      afterValidation: () => {
        // swapping the light source for the dark one, and the selector, after validation
        list[1]!.files.semantic = 'semantic.json';
        list[1]!.selector = '[data-theme="hijacked"]';
        list.reverse();
        list.length = 1;
      },
    });
    expect(css).toBe(reference.css);
    expect(scope(css, '[data-theme="light"]')).toContain('--color-surface-base: var(--color-white);');
  });
});
