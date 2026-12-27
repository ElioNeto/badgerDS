// The output oracle: after formatting, the exact text of every artifact must be what the independently
// resolved effective trees say (no Style Dictionary involved), the CSS must pass a strict whole-file grammar,
// and the CSS cascade must give every theme exactly its own token set, however themes are nested.
// The tests that tamper with a build use the test-only hooks; the public buildTokens has none.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import StyleDictionary from 'style-dictionary';
import { afterAll, describe, expect, it } from 'vitest';
import { buildTokens } from '../scripts/build.mjs';
import { distManifest } from '../scripts/manifest.mjs';
import { OUTPUT_FILES } from '../scripts/outputs.mjs';
import { buildTokensForTest } from '../scripts/internal/test-hooks.mjs';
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

/** Builds with a tampering step after formatting; the build must fail, writing nothing. */
async function tampered(tamper: (files: Files) => void, withLight = false, src?: string): Promise<Error | undefined> {
  const source = src ?? (withLight ? fixtureSrc({}, { 'semantic.light': lightSemantic() }) : realSrcDir);
  const dir = outDir();
  const error = await rejection(buildTokensForTest({ srcDir: source, outDir: dir, themes: withLight ? themes() : undefined }, { afterFormat: tamper }));
  expect(existsSync(dir), 'nothing is written when the oracle fails').toBe(false);
  expect(error, 'the build rejects').toBeInstanceOf(Error);
  return error;
}
const lines = (text: string) => text.split('\n');

describe('the oracle accepts what the formatter emits', () => {
  it('the real tokens and a two-theme build pass, and the public API has no hooks', async () => {
    await buildTokens({ srcDir: realSrcDir, outDir: outDir() });
    await buildTokens({ srcDir: fixtureSrc({}, { 'semantic.light': lightSemantic() }), outDir: outDir(), themes: themes() });
    for (const option of ['afterFormat', 'afterValidation']) {
      const error = await rejection(buildTokens({ srcDir: realSrcDir, outDir: outDir(), [option]: () => undefined } as never));
      expect(error?.message, option).toContain(`unknown option "${option}"`);
    }
  });
});

describe('tampering after formatting is caught: values, keys, declarations', () => {
  it('one value changed in tokens.json, tokens.css and tokens.d.ts', async () => {
    for (const [file, from, to] of [
      ['tokens.json', '"#1f1f1f"', '"#1f1f1e"'],
      ['tokens.css', '--color-gray-900: #1f1f1f;', '--color-gray-900: #1f1f1e;'],
      ['tokens.d.ts', '"#1f1f1f"', '"#1f1f1e"'],
    ] as const) {
      const error = await tampered((files) => {
        files[file] = files[file]!.replace(from, to);
      });
      expect(error?.message, file).toMatch(/output oracle: theme "dark": token "color\.gray\.900": tokens\./);
      expect(error?.message, file).toContain(file);
    }
  });

  it('one key dropped from tokens.json, one extra key, one extra empty group, one duplicate key', async () => {
    const dropped = await tampered((files) => {
      files['tokens.json'] = files['tokens.json']!.replace('      "500": "#808080",\n', '');
    });
    expect(dropped?.message).toMatch(/token "color\.gray\.500".*missing/);
    const extra = await tampered((files) => {
      files['tokens.json'] = files['tokens.json']!.replace('  "color": {\n', '  "color": {\n    "extra": "#123456",\n');
    });
    expect(extra?.message).toMatch(/tokens\.json line \d+ is unexpected/);
    const emptyGroup = await tampered((files) => {
      files['tokens.json'] = files['tokens.json']!.replace('  "color": {\n', '  "empty": {},\n  "color": {\n');
    });
    expect(emptyGroup?.message).toMatch(/tokens\.json line \d+ is unexpected/);
    const duplicate = await tampered((files) => {
      files['tokens.json'] = files['tokens.json']!.replace('    "white": "#ffffff",\n', '    "white": "#ffffff",\n    "white": "#ffffff",\n');
    });
    expect(duplicate?.message).toMatch(/tokens\.json line \d+ is unexpected/);
  });

  it('tokens.d.ts: an extra declaration of another type, a duplicate constant and a dropped constant', async () => {
    const extra = await tampered((files) => {
      files['tokens.d.ts'] += 'export const Extra: number;\n';
    });
    expect(extra?.message).toMatch(/tokens\.d\.ts line \d+ is unexpected/);
    const duplicate = await tampered((files) => {
      files['tokens.d.ts'] = files['tokens.d.ts']!.replace('export const ColorGray400: "#999999";\n', 'export const ColorGray400: "#999999";\nexport const ColorGray400: "#999999";\n');
    });
    expect(duplicate?.message).toMatch(/tokens\.d\.ts line \d+ is unexpected/);
    const dropped = await tampered((files) => {
      files['tokens.d.ts'] = files['tokens.d.ts']!.replace('export const ColorGray400: "#999999";\n', '');
    });
    expect(dropped?.message).toMatch(/token "color\.gray\.400".*missing/);
  });

  it('a declaration dropped, one added, and a changed value inside a theme scope name the theme and the token', async () => {
    const dropped = await tampered((files) => {
      files['tokens.css'] = files['tokens.css']!.replace('  --color-surface-base: var(--color-gray-900);\n', '');
    });
    expect(dropped?.message).toMatch(/theme "dark": token "color\.surface\.base".*missing/);
    const added = await tampered((files) => {
      files['tokens.css'] = files['tokens.css']!.replace('  --color-gray-900: #1f1f1f;\n', '  --color-gray-900: #1f1f1f;\n  --color-rogue: #ff0000;\n');
    });
    expect(added?.message).toMatch(/tokens\.css line \d+ is unexpected/);
    const changed = await tampered((files) => {
      files['tokens.css'] = files['tokens.css']!.replace('--color-surface-base: var(--color-white);', '--color-surface-base: var(--color-black);');
    }, true);
    expect(changed?.message).toMatch(/output oracle: theme "light": token "color\.surface\.base"/);
    const aliasDropped = await tampered((files) => {
      const css = files['tokens.css']!;
      const light = css.indexOf('[data-theme="light"] {');
      files['tokens.css'] = css.slice(0, light) + css.slice(light).replace('  --dialog-background: var(--color-surface-overlay);\n', '');
    }, true);
    expect(aliasDropped?.message).toMatch(/output oracle: theme "light": token "dialog\.background".*missing/);
  });
});

describe('tokens.css must match a strict whole-file grammar (decision A)', () => {
  const grammar = /tokens\.css line \d+ is outside the grammar/;
  it.each([
    ['a second :root rule on one line', (css: string) => `${css}\n:root { --color-gray-900: #ff0000; }\n`],
    ['a tab-indented declaration', (css: string) => css.replace('  --color-gray-900: #1f1f1f;', '\t--color-gray-900: #1f1f1f;')],
    ['a tab-indented last declaration of a block', (css: string) => css.replace('  --color-violet-400: #a78bfa;\n', '  --color-violet-400: #a78bfa;\n\t--late: #ffffff;\n')],
    ['!important', (css: string) => css.replace('--color-gray-900: #1f1f1f;', '--color-gray-900: #1f1f1f !important;')],
    ['a comment line', (css: string) => css.replace(':root {\n', ':root {\n  /* hidden */\n')],
    ['an at-rule', (css: string) => `${css}\n@import url(x.css);\n`],
    ['an uppercase selector', (css: string) => css.replace(':root {\n', ':ROOT {\n')],
    ['a second block for the same selector', (css: string) => `${css}\n:root {\n  --color-gray-900: #ff0000;\n}\n`],
    ['odd whitespace after the colon', (css: string) => css.replace('--color-gray-900: #1f1f1f;', '--color-gray-900:  #1f1f1f;')],
    ['two declarations on one line', (css: string) => css.replace('--color-gray-900: #1f1f1f;', '--color-gray-900: #1f1f1f; --x: 1;')],
  ])('%s fails the build naming the line', async (_label, mutate) => {
    const error = await tampered((files) => {
      files['tokens.css'] = mutate(files['tokens.css']!);
    });
    expect(error?.message).toMatch(grammar);
  });

  it('a priority on an untyped value (red !important) fails, and so does any change of an untyped value', async () => {
    const src = fixtureSrc({ semantic: { ...readReal('semantic'), note: { $value: 'red' } } });
    const important = await tampered((files) => {
      files['tokens.css'] = files['tokens.css']!.replace('--note: red;', '--note: red !important;');
    }, false, src);
    expect(important?.message).toMatch(grammar);
    const changed = await tampered((files) => {
      files['tokens.css'] = files['tokens.css']!.replace('--note: red;', '--note: blue;');
    }, false, src);
    expect(changed?.message).toMatch(/token "note"/);
  });

  it('carriage returns and a missing or doubled final newline are rejected in every artifact', async () => {
    for (const file of OUTPUT_FILES) {
      const crlf = await tampered((files) => {
        files[file] = files[file]!.replace(/\n/g, '\r\n');
      });
      expect(crlf?.message, file).toContain(`${file} contains a carriage return`);
      const noNewline = await tampered((files) => {
        files[file] = files[file]!.replace(/\n$/, '');
      });
      expect(noNewline?.message, file).toContain(`${file} must end with exactly one newline`);
      const doubled = await tampered((files) => {
        files[file] += '\n';
      });
      expect(doubled?.message, file).toContain(`${file} must end with exactly one newline`);
    }
  });
});

describe('only the fixed output names are published (decision B)', () => {
  it('a fourth file, or a missing one, fails the build', async () => {
    const extra = await tampered((files) => {
      files['extra.css'] = ':root {}\n';
    });
    expect(extra?.message).toContain('unexpected output file "extra.css"');
    const missing = await tampered((files) => {
      delete files['tokens.json'];
    });
    expect(missing?.message).toContain('tokens.json was not produced');
  });

  it('a successful build writes exactly the four files', async () => {
    const dir = outDir();
    await buildTokens({ srcDir: realSrcDir, outDir: dir });
    expect(readdirSync(dir).sort()).toEqual(['a11y.css', 'tokens.css', 'tokens.d.ts', 'tokens.json']);
  });
});

const source = () => readFileSync(new URL('../src/css/a11y.css', import.meta.url), 'utf8').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
const header = '/* Generated by @teamcode/badgerds-tokens (pnpm build). Do not edit. */';

describe('a11y.css is checked against its source (the fourth output)', () => {

  it('the published file is the header, one empty line and the normalized source, LF only', async () => {
    const dir = outDir();
    await buildTokens({ srcDir: realSrcDir, outDir: dir });
    expect(readFileSync(join(dir, 'a11y.css'), 'utf8')).toBe(`${header}\n\n${source()}\n`);
  });

  it('a wrong content with correct LF endings and a final newline is rejected, naming the file and the line', async () => {
    const wrongValue = await tampered((files) => {
      files['a11y.css'] = files['a11y.css']!.replace('outline-offset: var(--focus-offset);', 'outline-offset: 0;');
    });
    expect(wrongValue?.message).toMatch(/a11y\.css line \d+ is ".*outline-offset: 0;", expected ".*outline-offset: var\(--focus-offset\);"/);
    const emptied = await tampered((files) => {
      files['a11y.css'] = `${header}\n`;
    });
    expect(emptied?.message).toMatch(/a11y\.css line \d+: missing/);
    const extraRule = await tampered((files) => {
      files['a11y.css'] += '.x { color: red; }\n';
    });
    expect(extraRule?.message).toMatch(/a11y\.css line \d+ is unexpected/);
    const noHeader = await tampered((files) => {
      files['a11y.css'] = files['a11y.css']!.split('\n').slice(2).join('\n');
    });
    expect(noHeader?.message).toContain('a11y.css line 1');
    const tokensCopy = await tampered((files) => {
      files['a11y.css'] = files['tokens.css']!;
    });
    expect(tokensCopy?.message).toContain('a11y.css line');
  });

  it('a missing a11y.css fails the build', async () => {
    const missing = await tampered((files) => {
      delete files['a11y.css'];
    });
    expect(missing?.message).toContain('a11y.css was not produced');
  });
});

describe('a reused output directory is never published stale (integration checklist item iv)', () => {
  const stale = async (prepare: (dir: string) => void): Promise<{ dir: string; error: Error | undefined }> => {
    const dir = outDir();
    mkdirSync(dir, { recursive: true });
    prepare(dir);
    return { dir, error: await rejection(buildTokens({ srcDir: realSrcDir, outDir: dir })) };
  };

  it('a file outside the output set makes the build fail with a clear message, and nothing is written or deleted', async () => {
    const { dir, error } = await stale((d) => writeFileSync(join(d, 'old-theme.css'), 'stale\n'));
    expect(error?.message).toContain('contains files that are not build outputs: old-theme.css');
    expect(error?.message).toContain('remove them or build into an empty directory');
    expect(readdirSync(dir)).toEqual(['old-theme.css']);
  });

  it('every stale entry is named, a directory counts, and a stale file with an output name is not stale', async () => {
    const { dir, error } = await stale((d) => {
      writeFileSync(join(d, 'b.txt'), 'x');
      writeFileSync(join(d, 'a.map'), 'x');
      mkdirSync(join(d, 'nested'));
    });
    expect(error?.message).toContain('a.map, b.txt, nested');
    expect(readdirSync(dir).sort()).toEqual(['a.map', 'b.txt', 'nested']);
    // the same name list is what the build publishes: a previous build's directory is accepted and rewritten
    const reuse = outDir();
    await buildTokens({ srcDir: realSrcDir, outDir: reuse });
    writeFileSync(join(reuse, 'a11y.css'), 'an outdated a11y.css\n');
    await buildTokens({ srcDir: realSrcDir, outDir: reuse });
    expect(readFileSync(join(reuse, 'a11y.css'), 'utf8')).toBe(`${header}\n\n${source()}\n`);
  });

  it('an existing empty directory is fine, and so is one that does not exist yet', async () => {
    const empty = await stale(() => undefined);
    expect(empty.error).toBeUndefined();
    expect(readdirSync(empty.dir).sort()).toEqual([...OUTPUT_FILES].sort());
  });

  it('the refusal happens before the gate: with a stale directory and invalid tokens, the directory is reported', async () => {
    const dir = outDir();
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'old.css'), 'x');
    const hostile = '{"color":{"$type":"color","surface":{"base":{"$value":"{color.white}","$value":"{color.black}"}}}}';
    const error = await rejection(buildTokens({ srcDir: fixtureSrc({ semantic: hostile }), outDir: dir }));
    expect(error?.message).toContain('not build outputs: old.css');
  });
  it('the manifest of a successful build lists exactly the output set, so a stale file cannot enter it', async () => {
    const dir = outDir();
    await buildTokens({ srcDir: realSrcDir, outDir: dir });
    expect(distManifest(dir).trimEnd().split('\n').map((line) => line.split('  ')[1])).toEqual([...OUTPUT_FILES].sort());
  });
});
describe('what a hook can reach is not what is formatted', () => {
  it('mutating the exported value transforms inside the hook changes nothing', async () => {
    const reference = outDir();
    await buildTokens({ srcDir: realSrcDir, outDir: reference });
    const dir = outDir();
    await buildTokensForTest(
      { srcDir: realSrcDir, outDir: dir },
      {
        afterValidation: () => {
          try {
            (valueTransforms as string[]).length = 0;
            (valueTransforms as string[]).push('attribute/cti');
          } catch {
            // a frozen array throws in strict mode
          }
        },
      },
    );
    for (const file of OUTPUT_FILES) expect(readFileSync(join(dir, file)).equals(readFileSync(join(reference, file))), file).toBe(true);
  });

  it('a formatter replaced in the hook is caught by the oracle, not published', async () => {
    const dir = outDir();
    const error = await rejection(
      buildTokensForTest(
        { srcDir: realSrcDir, outDir: dir },
        {
          afterValidation: () => {
            StyleDictionary.registerFormat({ name: 'badgerds/css-scopes', format: () => ':root {\n  --color-gray-900: #000000;\n}' });
          },
        },
      ),
    );
    expect(error?.message).toMatch(/output oracle: .*tokens\.css/);
    expect(existsSync(dir)).toBe(false);
  });
});

describe('themes: every theme scope declares the full token set (decision E)', () => {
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
    // the full set: also what the theme does not override
    expect(light).toContain('--chain-border: var(--color-gray-500);');
    expect(light).toContain('--button-primary-background: var(--color-accent-default);');
    for (const chain of [['light'], [null, 'light']] as (string | null)[][]) {
      expect(computed(css, chain, '--chain-panel'), `panel in ${JSON.stringify(chain)}`).toBe('#ffffff');
      expect(computed(css, chain, '--chain-card'), `card in ${JSON.stringify(chain)}`).toBe('#ffffff');
      expect(computed(css, chain, '--chain-border'), `border in ${JSON.stringify(chain)}`).toBe('#808080');
    }
    expect(computed(css, [null, 'light', 'dark'], '--chain-card')).toBe('#1f1f1f');
    expect(computed(css, ['light', 'dark'], '--chain-panel')).toBe('#1f1f1f');
    expect(computed(css, [null, 'dark', 'light'], '--chain-card')).toBe('#ffffff');
  });

  it('sibling themes with disjoint overrides compose: light changes x, sepia changes y, in every nesting', async () => {
    const base = { sib: { $type: 'color', x: { $value: '{color.gray.900}' }, y: { $value: '{color.gray.800}' } } };
    const src = fixtureSrc(
      { semantic: { ...readReal('semantic'), ...base } },
      { 'semantic.light': { sib: { $type: 'color', x: { $value: '{color.white}' } } }, 'semantic.sepia': { sib: { $type: 'color', y: { $value: '{color.black}' } } } },
    );
    const dir = outDir();
    const three: Themes = [
      ...themes(),
      { name: 'sepia', selector: '[data-theme="sepia"]', colorScheme: 'light', files: { primitive: 'primitive.json', semantic: 'semantic.sepia.json' } },
    ];
    await buildTokens({ srcDir: src, outDir: dir, themes: three });
    const css = readFileSync(join(dir, 'tokens.css'), 'utf8');
    // a light element nested in a sepia one has light's x and the BASE y (sepia's y does not leak)
    expect(computed(css, [null, 'sepia', 'light'], '--sib-x')).toBe('#ffffff');
    expect(computed(css, [null, 'sepia', 'light'], '--sib-y')).toBe('#242424');
    expect(computed(css, [null, 'light', 'sepia'], '--sib-x')).toBe('#1f1f1f');
    expect(computed(css, [null, 'light', 'sepia'], '--sib-y')).toBe('#000000');
    expect(computed(css, [null, 'sepia', 'dark'], '--sib-y')).toBe('#242424');
  });

  it('a theme cannot add a token, override a primitive, name its own primitive file or use another selector', async () => {
    const addsToken = fixtureSrc({}, { 'semantic.light': lightSemantic({ onlyLight: { $type: 'color', $value: white } }) });
    expect((await rejection(buildTokens({ srcDir: addsToken, outDir: outDir(), themes: themes() })))?.message).toContain('theme "light": token "onlyLight" is not a token of the default theme');
    const primitive = fixtureSrc({}, { 'semantic.light': lightSemantic({ color: { $type: 'color', gray: { '900': { $value: white } } } }) });
    expect((await rejection(buildTokens({ srcDir: primitive, outDir: outDir(), themes: themes() })))?.message).toContain('theme "light": token "color.gray.900" is a primitive of the default theme');
    const own = themes();
    own[1]!.files.primitive = 'other.json';
    expect((await rejection(buildTokens({ srcDir: addsToken, outDir: outDir(), themes: own })))?.message).toContain('its own primitive file is unsupported by this build');
    const selector = themes();
    selector[1]!.selector = '.light';
    expect((await rejection(buildTokens({ srcDir: addsToken, outDir: outDir(), themes: selector })))?.message).toContain('the selector ".light" is unsupported by this build');
  });
});

describe('types are checked over the resolved graph of each theme', () => {
  it('an alias that resolves to another type in a theme is rejected naming the theme and the token', async () => {
    const src = fixtureSrc(
      {
        primitive: { ...readReal('primitive'), size: { $type: 'dimension', wide: { $value: { value: 2, unit: 'px' } } } },
        semantic: { ...readReal('semantic'), layout: { padding: { $type: 'dimension', $value: '{size.wide}' } } },
      },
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
    const src = fixtureSrc({ semantic: { ...readReal('semantic'), mismatch: { $type: 'dimension', value: { $value: '{color.white}' } } } });
    const error = await rejection(buildTokens({ srcDir: src, outDir: outDir() }));
    expect(error?.message).toContain('token "mismatch.value"');
  });

  it('the final value is checked against the declared type, also when the target declares none (decision C)', async () => {
    const src = fixtureSrc({ semantic: { ...readReal('semantic'), raw: { $value: 'red' }, dim: { $type: 'dimension', $value: '{raw}' } } });
    const dir = outDir();
    const error = await rejection(buildTokens({ srcDir: src, outDir: dir }));
    expect(error?.message).toContain('token "dim"');
    expect(error?.message).toMatch(/does not fit the type dimension/);
    expect(existsSync(dir)).toBe(false);
    for (const [type, value] of [
      ['color', 'red'],
      ['duration', 'red'],
      ['number', 'red'],
    ] as const) {
      const bad = fixtureSrc({ semantic: { ...readReal('semantic'), raw: { $value: value }, typed: { $type: type, $value: '{raw}' } } });
      expect((await rejection(buildTokens({ srcDir: bad, outDir: outDir() })))?.message, type).toContain('token "typed"');
    }
  });
});

describe('valid inputs the oracle must accept, with the contract of the rehearsal (every emitted value is a string)', () => {
  const built = async (semantic: Record<string, unknown>) => {
    const dir = outDir();
    await buildTokens({ srcDir: fixtureSrc({ semantic: { ...readReal('semantic'), ...semantic } }), outDir: dir });
    return {
      css: readFileSync(join(dir, 'tokens.css'), 'utf8'),
      json: JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')) as Record<string, unknown>,
      dts: readFileSync(join(dir, 'tokens.d.ts'), 'utf8'),
    };
  };

  it('a number token is the string "1" in tokens.json and tokens.d.ts, and 1 in the css', async () => {
    const { css, json, dts } = await built({ count: { $type: 'number', $value: 1 }, plain: { $value: 5 } });
    expect(css).toContain('--count: 1;');
    expect(json.count).toBe('1');
    expect(json.plain).toBe('5');
    expect(dts).toContain('export const Count: "1";');
    expect(dts).toContain('export const Plain: "5";');
  });

  it('a token with a Unicode name (café) is emitted and verified', async () => {
    const { css, json, dts } = await built({ café: { $type: 'color', $value: '{color.white}' } });
    expect(css).toContain('--café: var(--color-white);');
    expect(json.café).toBe('#ffffff');
    expect(dts).toContain('export const Café: "#ffffff";');
  });

  it('a font family with an apostrophe is escaped the same way in css and json, and the d.ts literal is a proper string', async () => {
    const { css, json, dts } = await built({ face: { $type: 'fontFamily', $value: ["Joe's Font", 'serif'] }, solo: { $type: 'fontFamily', $value: "Joe's" } });
    expect(css).toContain("--face: 'Joe\\'s Font', serif;");
    expect(json.face).toBe("'Joe\\'s Font', serif");
    expect(dts).toContain(`export const Face: ${JSON.stringify("'Joe\\'s Font', serif")};`);
    expect(dts).toContain(`export const Solo: ${JSON.stringify("Joe\\'s")};`);
  });

  it('a chain of 51 aliases resolves (no artificial depth limit)', async () => {
    const chain: Record<string, unknown> = { c51: { $value: '{color.white}' } };
    for (let i = 50; i >= 0; i -= 1) chain[`c${i}`] = { $value: `{ch.c${i + 1}}` };
    const { css, json } = await built({ ch: { $type: 'color', ...chain } });
    expect(computed(css, [null], '--ch-c0')).toBe('#ffffff');
    expect((json.ch as Record<string, string>).c0).toBe('#ffffff');
  });
});

describe('what this build does not support fails closed, naming the token', () => {
  const white3 = { colorSpace: 'srgb', components: [1, 1, 1] };
  it.each([
    ['a shadow', { $type: 'shadow', $value: { color: white3, offsetX: { value: 0, unit: 'px' }, offsetY: { value: 1, unit: 'px' }, blur: { value: 2, unit: 'px' }, spread: { value: 0, unit: 'px' } } }],
    ['a gradient', { $type: 'gradient', $value: [{ color: white3, position: 0 }, { color: white3, position: 1 }] }],
    ['a color in another color space', { $type: 'color', $value: { colorSpace: 'display-p3', components: [1, 0, 0] } }],
  ])('%s is unsupported by this build', async (_label, token) => {
    const src = fixtureSrc({ semantic: { ...readReal('semantic'), fx: { thing: token } } });
    const dir = outDir();
    const error = await rejection(buildTokens({ srcDir: src, outDir: dir }));
    expect(error?.message).toContain('token "fx.thing"');
    expect(error?.message).toContain('unsupported by this build');
    expect(error?.message).not.toContain('[object Object]');
    expect(existsSync(dir)).toBe(false);
  });
});

describe('file names', () => {
  it('a valid file named with two leading dots (..palette.json) is not mistaken for a parent segment', async () => {
    const src = fixtureSrc({}, { '..palette': readReal('semantic') });
    const list = themes().slice(0, 1);
    list[0]!.files.semantic = '..palette.json';
    await buildTokens({ srcDir: src, outDir: outDir(), themes: list });
  });
});
