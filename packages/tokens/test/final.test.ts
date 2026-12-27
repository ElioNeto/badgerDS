// Final review items: theme overrides applied after the base component layer, valid TypeScript identifiers,
// CSS-wide keywords, and the package exports map.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { afterAll, describe, expect, it } from 'vitest';
import { buildTokens } from '../scripts/build.mjs';
import { OUTPUT_FILES } from '../scripts/outputs.mjs';
import { buildTokensForTest } from '../scripts/internal/test-hooks.mjs';
import { computed, scope } from './cascade';
import { cleanup, fixtureSrc, readReal, realSrcDir, tempDir } from './fixtures';

afterAll(cleanup);

type Themes = NonNullable<Parameters<typeof buildTokens>[0]['themes']>;
const themes = (component?: string): Themes => [
  { name: 'dark', default: true, selector: ':root, [data-theme="dark"]', colorScheme: 'dark', files: { primitive: 'primitive.json', semantic: 'semantic.json', component: 'component.json' } },
  { name: 'light', selector: '[data-theme="light"]', colorScheme: 'light', files: { primitive: 'primitive.json', semantic: 'semantic.light.json', ...(component ? { component } : {}) } },
];
const outDir = () => join(tempDir(), 'dist');
const rejection = (promise: Promise<unknown>): Promise<Error | undefined> =>
  promise.then(
    () => undefined,
    (error: unknown) => error as Error,
  );
const packageDir = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('theme overrides are applied after the base component layer', () => {
  it('a light semantic file that sets button.primary.background to color.black emits that value, not the dark one', async () => {
    const src = fixtureSrc({}, { 'semantic.light': { button: { primary: { background: { $type: 'color', $value: '{color.black}' } } } } });
    const dir = outDir();
    await buildTokens({ srcDir: src, outDir: dir, themes: themes() });
    const css = readFileSync(join(dir, 'tokens.css'), 'utf8');
    expect(scope(css, '[data-theme="light"]')).toContain('--button-primary-background: var(--color-black);');
    expect(scope(css, ':root, [data-theme="dark"]')).toContain('--button-primary-background: var(--color-accent-default);');
    expect(computed(css, [null, 'light'], '--button-primary-background')).toBe('#000000');
    expect(computed(css, ['light'], '--button-primary-background')).toBe('#000000');
    expect(computed(css, [null], '--button-primary-background')).toBe('#0099ff');
    expect(computed(css, [null, 'light', 'dark'], '--button-primary-background')).toBe('#0099ff');
  });

  it('a theme with its own component file overrides the base component tokens too', async () => {
    const src = fixtureSrc(
      {},
      {
        'semantic.light': { color: { $type: 'color', text: { primary: { $value: '{color.black}' } } } },
        'component.light': { dialog: { padding: { $type: 'dimension', $value: '{space.inset.sm}' } } },
      },
    );
    const dir = outDir();
    await buildTokens({ srcDir: src, outDir: dir, themes: themes('component.light.json') });
    const css = readFileSync(join(dir, 'tokens.css'), 'utf8');
    expect(scope(css, '[data-theme="light"]')).toContain('--dialog-padding: var(--space-inset-sm);');
    expect(computed(css, [null, 'light'], '--dialog-padding')).toBe('8px');
    expect(computed(css, [null], '--dialog-padding')).toBe('24px');
  });
});

describe('the generated d.ts parses, and every constant name is a valid TypeScript identifier', () => {
  // the parser's own syntactic diagnostics of a declaration file
  const syntactic = (text: string) => (ts.createSourceFile('tokens.d.ts', text, ts.ScriptTarget.ES2023, true) as unknown as { parseDiagnostics: unknown[] }).parseDiagnostics;

  it('the d.ts of the real tokens has no syntactic diagnostics (and the same check does see a bad identifier)', async () => {
    const dir = outDir();
    await buildTokens({ srcDir: realSrcDir, outDir: dir });
    expect(syntactic(readFileSync(join(dir, 'tokens.d.ts'), 'utf8'))).toEqual([]);
    expect(syntactic('export const 123: "x";').length).toBeGreaterThan(0);
  });

  it.each([
    ['123', 'a name that is only digits'],
    ['3d', 'a name that starts with a digit'],
  ])('a token named %s (%s) is rejected naming the token', async (name) => {
    const src = fixtureSrc({ semantic: { ...readReal('semantic'), [name]: { $type: 'color', $value: '{color.white}' } } });
    const dir = outDir();
    const error = await rejection(buildTokens({ srcDir: src, outDir: dir }));
    expect(error?.message).toContain(`token "${name}"`);
    expect(error?.message).toContain('not a valid TypeScript identifier');
    expect(existsSync(dir)).toBe(false);
  });

  it('a name that is valid once the other words are added (a digit inside the path) is accepted', async () => {
    const src = fixtureSrc({ semantic: { ...readReal('semantic'), grid: { '3': { $type: 'dimension', $value: '{space.1}' } } } });
    const dir = outDir();
    await buildTokens({ srcDir: src, outDir: dir });
    expect(syntactic(readFileSync(join(dir, 'tokens.d.ts'), 'utf8'))).toEqual([]);
    expect(readFileSync(join(dir, 'tokens.d.ts'), 'utf8')).toContain('export const Grid3: "4px";');
  });
});

describe('CSS-wide keywords are not token values', () => {
  it.each(['inherit', 'initial', 'unset', 'revert', 'revert-layer', 'INHERIT', 'Revert-Layer'])('an untyped value %s is rejected naming the token', async (keyword) => {
    const src = fixtureSrc({ semantic: { ...readReal('semantic'), mode: { $value: keyword } } });
    const dir = outDir();
    const error = await rejection(buildTokens({ srcDir: src, outDir: dir }));
    expect(error?.message).toContain('token "mode"');
    expect(error?.message).toContain('CSS-wide keyword');
    expect(existsSync(dir)).toBe(false);
  });

  it('a font family that is only a keyword is rejected too, and an ordinary value that merely contains the word is fine', async () => {
    const bad = fixtureSrc({ semantic: { ...readReal('semantic'), face: { $type: 'fontFamily', $value: 'inherit' } } });
    expect((await rejection(buildTokens({ srcDir: bad, outDir: outDir() })))?.message).toContain('token "face"');
    const fine = fixtureSrc({ semantic: { ...readReal('semantic'), label: { $value: 'inherited value' } } });
    await buildTokens({ srcDir: fine, outDir: outDir() });
  });

  it('the strict css grammar rejects a keyword in a declaration, naming the line', async () => {
    const src = fixtureSrc({ semantic: { ...readReal('semantic'), note: { $value: 'red' } } });
    const dir = outDir();
    const error = await rejection(
      buildTokensForTest({ srcDir: src, outDir: dir }, { afterFormat: (files) => void (files['tokens.css'] = files['tokens.css']!.replace('--note: red;', '--note: inherit;')) }),
    );
    expect(error?.message).toMatch(/tokens\.css line \d+ is outside the grammar \(a CSS-wide keyword/);
  });
});

describe('the package exports map: public entry points only', () => {
  const pkg = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')) as { name: string; exports: Record<string, string> };

  it('exposes exactly the build entry, the four dist outputs and package.json', () => {
    expect(pkg.exports).toEqual({
      './build': './scripts/build.mjs',
      './dist/a11y.css': './dist/a11y.css',
      './dist/tokens.css': './dist/tokens.css',
      './dist/tokens.json': './dist/tokens.json',
      './dist/tokens.d.ts': './dist/tokens.d.ts',
      './package.json': './package.json',
    });
  });

  /** A resolver as a consumer would have it: a directory whose node_modules links to the package. Falls back to self-reference. */
  function resolverFor(context: { skip: (note?: string) => never }): NodeRequire {
    const consumer = tempDir('consumer-');
    mkdirSync(join(consumer, 'node_modules', '@teamcode'), { recursive: true });
    try {
      symlinkSync(packageDir, join(consumer, 'node_modules', '@teamcode', 'badgerds-tokens'), 'junction');
    } catch (error) {
      // the self-reference tests below still run; only the consumer-directory variant is skipped
      context.skip(`cannot create a link to build a consumer directory: ${(error as Error).message}`);
    }
    return createRequire(join(consumer, 'index.js'));
  }

  const hidden = [
    '@teamcode/badgerds-tokens/scripts/internal/test-hooks.mjs',
    '@teamcode/badgerds-tokens/scripts/internal/pipeline.mjs',
    '@teamcode/badgerds-tokens/scripts/oracle.mjs',
    '@teamcode/badgerds-tokens/scripts/profile.mjs',
    '@teamcode/badgerds-tokens/src/contrast.ts',
  ];

  it('from a consumer directory, the hooks and internals do not resolve', (context) => {
    const require = resolverFor(context);
    for (const specifier of hidden) expect(() => require.resolve(specifier), specifier).toThrow(/ERR_PACKAGE_PATH_NOT_EXPORTED|not defined by "exports"/);
  });

  it('from inside the package (self reference), the hooks and internals do not resolve either', () => {
    const require = createRequire(join(packageDir, 'package.json'));
    for (const specifier of hidden) expect(() => require.resolve(specifier), specifier).toThrow(/ERR_PACKAGE_PATH_NOT_EXPORTED|not defined by "exports"/);
  });

  it('the public subpaths still resolve', (context) => {
    for (const require of [createRequire(join(packageDir, 'package.json')), resolverFor(context)]) {
      expect(require.resolve('@teamcode/badgerds-tokens/build')).toMatch(/scripts[\\/]build\.mjs$/);
      expect(require.resolve('@teamcode/badgerds-tokens/package.json')).toMatch(/package\.json$/);
    }
  });

  it('the dist subpaths resolve to the built files', async (context) => {
    const dir = join(packageDir, 'dist');
    if (!existsSync(join(dir, 'tokens.css'))) {
      // dist is generated and git-ignored: build it here the same way `pnpm build` does
      await buildTokens({ srcDir: realSrcDir, outDir: dir });
    }
    const require = resolverFor(context);
    for (const file of OUTPUT_FILES) expect(require.resolve(`@teamcode/badgerds-tokens/dist/${file}`)).toMatch(new RegExp(`dist[\\\\/]${file.replace(/\./g, '\\.')}$`));
  });
});
