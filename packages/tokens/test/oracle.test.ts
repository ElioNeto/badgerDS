// The output oracle: after formatting, every token of every theme is resolved again from the effective tree by
// a small resolver that does not use Style Dictionary, and the emitted tokens.json, tokens.d.ts and tokens.css
// (including each theme scope and the component aliases) must say the same. Any difference fails the build.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import StyleDictionary from 'style-dictionary';
import { afterAll, describe, expect, it } from 'vitest';
import { buildTokens } from '../scripts/build.mjs';
import { valueTransforms } from '../style-dictionary.config.mjs';
import { computed, scope } from './cascade';
import { cleanup, fixtureSrc, readReal, realSrcDir, tempDir } from './fixtures';

afterAll(cleanup);

type Files = Record<string, string>;
type Themes = NonNullable<Parameters<typeof buildTokens>[0]['themes']>;
const themes = (): Themes => [
  { name: 'dark', default: true, selector: ':root, [data-theme="dark"]', colorScheme: 'dark', files: { primitive: 'primitive.json', semantic: 'semantic.json', component: 'component.json' } },
  { name: 'light', selector: '[data-theme="light"]', colorScheme: 'light', files: { primitive: 'primitive.json', semantic: 'semantic.light.json' } },
];
const white = { colorSpace: 'srgb', components: [1, 1, 1] };
const lightSemantic = (extra: Record<string, unknown> = {}) => ({
  color: { $type: 'color', surface: { base: { $value: '{color.white}' }, overlay: { $value: '{color.white}' } }, text: { primary: { $value: '{color.black}' } } },
  ...extra,
});
const outDir = () => join(tempDir(), 'dist');
const rejection = (promise: Promise<unknown>): Promise<Error | undefined> =>
  promise.then(
    () => undefined,
    (error: unknown) => error as Error,
  );

/** Builds with a tampering step after formatting and returns the rejection (the build must fail, writing nothing). */
async function tampered(tamper: (files: Files) => void, withLight = false): Promise<Error | undefined> {
  const src = withLight ? fixtureSrc({}, { 'semantic.light': lightSemantic() }) : realSrcDir;
  const dir = outDir();
  const error = await rejection(buildTokens({ srcDir: src, outDir: dir, themes: withLight ? themes() : undefined, afterFormat: tamper }));
  expect(existsSync(dir), 'nothing is written when the oracle fails').toBe(false);
  return error;
}

describe('the oracle accepts what the formatter emits', () => {
  it('the real tokens and a two-theme build pass', async () => {
    await buildTokens({ srcDir: realSrcDir, outDir: outDir() });
    await buildTokens({ srcDir: fixtureSrc({}, { 'semantic.light': lightSemantic() }), outDir: outDir(), themes: themes() });
  });
});

describe('the oracle fails the build when the emitted artifacts are tampered after formatting', () => {
  it('one emitted value changed in tokens.json', async () => {
    const error = await tampered((files) => {
      files['tokens.json'] = files['tokens.json']!.replace('"#1f1f1f"', '"#1f1f1e"');
    });
    expect(error?.message).toMatch(/output oracle: theme "dark": token "color\.gray\.900"/);
    expect(error?.message).toContain('tokens.json');
  });

  it('one emitted value changed in tokens.css (the root scope)', async () => {
    const error = await tampered((files) => {
      files['tokens.css'] = files['tokens.css']!.replace('--color-gray-900: #1f1f1f;', '--color-gray-900: #1f1f1e;');
    });
    expect(error?.message).toMatch(/output oracle: theme "dark": token "color\.gray\.900"/);
  });

  it('one emitted value changed in tokens.d.ts', async () => {
    const error = await tampered((files) => {
      files['tokens.d.ts'] = files['tokens.d.ts']!.replace('"#1f1f1f"', '"#1f1f1e"');
    });
    expect(error?.message).toMatch(/output oracle: theme "dark": token "color\.gray\.900"/);
    expect(error?.message).toContain('tokens.d.ts');
  });

  it('one key dropped from tokens.json', async () => {
    const error = await tampered((files) => {
      const json = JSON.parse(files['tokens.json']!) as { color: { gray: Record<string, string> } };
      delete json.color.gray['900'];
      files['tokens.json'] = `${JSON.stringify(json, null, 2)}\n`;
    });
    expect(error?.message).toMatch(/output oracle: theme "dark": token "color\.gray\.900".*missing/);
  });

  it('one extra key added to tokens.json', async () => {
    const error = await tampered((files) => {
      const json = JSON.parse(files['tokens.json']!) as { color: Record<string, unknown> };
      json.color.extra = '#123456';
      files['tokens.json'] = `${JSON.stringify(json, null, 2)}\n`;
    });
    expect(error?.message).toMatch(/output oracle: theme "dark": token "color\.extra".*unexpected/);
  });

  it('one declaration dropped from tokens.css', async () => {
    const error = await tampered((files) => {
      files['tokens.css'] = files['tokens.css']!.replace('  --color-surface-base: var(--color-gray-900);\n', '');
    });
    expect(error?.message).toMatch(/output oracle: theme "dark": token "color\.surface\.base"/);
  });

  it('one extra declaration added to tokens.css', async () => {
    const error = await tampered((files) => {
      files['tokens.css'] = files['tokens.css']!.replace('  --color-gray-900: #1f1f1f;\n', '  --color-gray-900: #1f1f1f;\n  --color-rogue: #ff0000;\n');
    });
    expect(error?.message).toMatch(/output oracle: .*unexpected declaration --color-rogue/);
  });

  it('one value changed inside a theme scope names the theme', async () => {
    const error = await tampered((files) => {
      files['tokens.css'] = files['tokens.css']!.replace('--color-surface-base: var(--color-white);', '--color-surface-base: var(--color-black);');
    }, true);
    expect(error?.message).toMatch(/output oracle: theme "light": token "color\.surface\.base"/);
  });

  it('a component alias dropped from a theme scope names the theme and the token', async () => {
    const error = await tampered((files) => {
      const css = files['tokens.css']!;
      const light = css.indexOf('[data-theme="light"] {');
      files['tokens.css'] = css.slice(0, light) + css.slice(light).replace('  --dialog-background: var(--color-surface-overlay);\n', '');
    }, true);
    expect(error?.message).toMatch(/output oracle: theme "light": token "dialog\.background"/);
  });
});

describe('what a callback can reach is not what is formatted', () => {
  it('mutating the exported value transforms inside the callback changes nothing', async () => {
    const src = realSrcDir;
    const reference = outDir();
    await buildTokens({ srcDir: src, outDir: reference });
    const dir = outDir();
    await buildTokens({
      srcDir: src,
      outDir: dir,
      afterValidation: () => {
        // the export is frozen and the build holds its own copy: either way nothing changes
        try {
          (valueTransforms as string[]).length = 0;
          (valueTransforms as string[]).push('attribute/cti');
        } catch {
          // a frozen array throws in strict mode
        }
      },
    });
    for (const file of ['tokens.css', 'tokens.json', 'tokens.d.ts']) expect(readFileSync(join(dir, file)).equals(readFileSync(join(reference, file))), file).toBe(true);
  });

  it('a formatter replaced in the callback is caught by the oracle, not published', async () => {
    const dir = outDir();
    const error = await rejection(
      buildTokens({
        srcDir: realSrcDir,
        outDir: dir,
        afterValidation: () => {
          StyleDictionary.registerFormat({ name: 'badgerds/css-scopes', format: () => ':root {\n  --color-gray-900: #000000;\n}' });
        },
      }),
    );
    expect(error?.message).toMatch(/output oracle: theme "dark"/);
    expect(existsSync(dir)).toBe(false);
  });
});

describe('themes: aliases are redeclared wherever their resolved chain passes through an overridden token', () => {
  const chainTokens = {
    chain: { $type: 'color', panel: { $value: '{color.surface.base}' }, card: { $value: '{chain.panel}' }, border: { $value: '{color.gray.500}' } },
  };

  it('panel -> surface and card -> panel follow the override in a light root and in a light descendant of a dark root', async () => {
    const src = fixtureSrc({ semantic: { ...readReal('semantic'), ...chainTokens } }, { 'semantic.light': lightSemantic() });
    const dir = outDir();
    await buildTokens({ srcDir: src, outDir: dir, themes: themes() });
    const css = readFileSync(join(dir, 'tokens.css'), 'utf8');
    const light = scope(css, '[data-theme="light"]');
    expect(light).toContain('--chain-panel: var(--color-surface-base);');
    expect(light).toContain('--chain-card: var(--chain-panel);');
    // no override in its chain: not redeclared
    expect(light).not.toContain('--chain-border');
    for (const chain of [['light'], [null, 'light']] as (string | null)[][]) {
      expect(computed(css, chain, '--chain-panel'), `panel in ${JSON.stringify(chain)}`).toBe('#ffffff');
      expect(computed(css, chain, '--chain-card'), `card in ${JSON.stringify(chain)}`).toBe('#ffffff');
      expect(computed(css, chain, '--chain-border'), `border in ${JSON.stringify(chain)}`).toBe('#808080');
    }
    // a dark scope nested in a light one gets the dark values back
    expect(computed(css, [null, 'light', 'dark'], '--chain-card')).toBe('#1f1f1f');
    expect(computed(css, ['light', 'dark'], '--chain-panel')).toBe('#1f1f1f');
    // and a light scope nested in a dark one gets the light values
    expect(computed(css, [null, 'dark', 'light'], '--chain-card')).toBe('#ffffff');
  });
});

describe('types are checked over the resolved graph of each theme', () => {
  it('an alias that resolves to another type in a theme is rejected naming the theme and the token', async () => {
    const src = fixtureSrc(
      {
        primitive: { ...readReal('primitive'), size: { $type: 'dimension', wide: { $value: { value: 2, unit: 'px' } } } },
        semantic: { ...readReal('semantic'), layout: { padding: { $type: 'dimension', $value: '{size.wide}' } } },
      },
      // the theme swaps the target for a color: padding declared dimension would be published as #ffffff
      { 'semantic.light': lightSemantic({ size: { wide: { $type: 'color', $value: white } } }) },
    );
    const dir = outDir();
    const error = await rejection(buildTokens({ srcDir: src, outDir: dir, themes: themes() }));
    expect(error?.message).toContain('theme "light"');
    expect(error?.message).toContain('token "layout.padding"');
    expect(error?.message).toMatch(/dimension.*color/);
    expect(existsSync(dir)).toBe(false);
  });

  it('an alias without its own type takes the type of its target, and a matching declared type passes', async () => {
    const src = fixtureSrc({
      primitive: { ...readReal('primitive'), size: { $type: 'dimension', wide: { $value: { value: 2, unit: 'px' } } } },
      semantic: { ...readReal('semantic'), layout: { typed: { $type: 'dimension', $value: '{size.wide}' }, untyped: { $value: '{size.wide}' } } },
    });
    const dir = outDir();
    await buildTokens({ srcDir: src, outDir: dir });
    const css = readFileSync(join(dir, 'tokens.css'), 'utf8');
    expect(css).toContain('--layout-typed: var(--size-wide);');
    expect(computed(css, [null], '--layout-untyped')).toBe('2px');
  });

  it('a group type that disagrees with an alias target is rejected too', async () => {
    const src = fixtureSrc({
      semantic: { ...readReal('semantic'), mismatch: { $type: 'dimension', value: { $value: '{color.white}' } } },
    });
    const error = await rejection(buildTokens({ srcDir: src, outDir: outDir() }));
    expect(error?.message).toContain('token "mismatch.value"');
  });
});

describe('types the oracle cannot verify fail closed', () => {
  it('a token type outside color, dimension, duration, fontFamily and number is rejected naming the token', async () => {
    const src = fixtureSrc({
      semantic: { ...readReal('semantic'), fx: { shadowy: { $type: 'shadow', $value: { color: white, offsetX: { value: 0, unit: 'px' }, offsetY: { value: 1, unit: 'px' }, blur: { value: 2, unit: 'px' }, spread: { value: 0, unit: 'px' } } } } },
    });
    const error = await rejection(buildTokens({ srcDir: src, outDir: outDir() }));
    expect(error?.message).toContain('token "fx.shadowy"');
    expect(error?.message).toMatch(/cannot verify|not supported/);
  });
});
