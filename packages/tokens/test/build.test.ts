import { createHash } from 'node:crypto';
import { cpSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTokens } from '../scripts/build.mjs';
import { distDigest, distManifest } from '../scripts/manifest.mjs';
import { cleanup, fixtureSrc, readReal, realSrcDir, tempDir } from './fixtures';

type Nested = { [key: string]: Nested | string };

let out: string;
let css: string;
let dts: string;
let json: Nested;

beforeAll(async () => {
  out = join(tempDir(), 'dist');
  await buildTokens({ srcDir: realSrcDir, outDir: out });
  css = readFileSync(join(out, 'tokens.css'), 'utf8');
  dts = readFileSync(join(out, 'tokens.d.ts'), 'utf8');
  json = JSON.parse(readFileSync(join(out, 'tokens.json'), 'utf8')) as Nested;
});
afterAll(cleanup);

const at = (path: string): string => {
  let node: Nested | string = json;
  for (const key of path.split('.')) {
    if (typeof node === 'string' || !(key in node)) throw new Error(`token ${path} not found in dist/tokens.json`);
    node = node[key]!;
  }
  if (typeof node !== 'string') throw new Error(`token ${path} is a group`);
  return node;
};

const rejection = (promise: Promise<unknown>): Promise<Error | undefined> =>
  promise.then(
    () => undefined,
    (error: unknown) => error as Error,
  );

/** The text of the block whose selector is exactly `selector`, or an empty string. */
function scope(text: string, selector: string): string {
  return text.split('\n\n').find((part) => part.startsWith(selector + ' {\n')) ?? '';
}

/**
 * A browser-free cascade: the value of `name` for an element whose ancestors carry the given themes
 * (outermost first). The root scope and then each theme scope apply in order; a var() is resolved on the
 * element that declares it, with the values visible there, as CSS custom properties do.
 */
function computed(text: string, themes: string[], name: string): string {
  const values: Record<string, string> = {};
  const apply = (selector: string) => {
    const resolved: Record<string, string> = {};
    for (const line of scope(text, selector).split('\n')) {
      const match = /^ {2}(--[\w-]+): (.+);$/.exec(line);
      if (match) resolved[match[1]!] = match[2]!;
    }
    const visible = { ...values, ...resolved };
    for (const [key, value] of Object.entries(resolved)) {
      let current = value;
      for (let guard = 0; guard < 20 && current.startsWith('var('); guard += 1) current = visible[current.slice(4, -1)] ?? current;
      values[key] = current;
    }
  };
  apply(':root');
  for (const theme of themes) apply(theme === 'dark' ? ':root, [data-theme="dark"]' : '[data-theme="' + theme + '"]');
  return values[name] ?? '(unset)';
}

describe('build', () => {
  it('build emits css, json and d.ts', () => {
    expect(readdirSync(out).sort()).toEqual(['tokens.css', 'tokens.d.ts', 'tokens.json']);

    // css: custom properties for the three layers, dark theme scope, references kept between layers
    expect(css).toContain('--color-gray-900: #1f1f1f;');
    expect(css).toContain('--color-alpha-white-10: rgba(255, 255, 255, 0.1);');
    expect(css).toContain('--color-surface-base: var(--color-gray-900);');
    expect(css).toContain('--button-primary-text: var(--color-text-on-accent);');
    expect(css).toMatch(/:root, \[data-theme="dark"\] \{\n {2}color-scheme: dark;/);

    // json: resolved values of the dark theme
    expect(at('color.surface.base')).toBe('#1f1f1f');
    expect(at('color.surface.highest')).toBe('#303030');
    expect(at('color.text.secondary')).toBe('#999999');
    expect(at('color.border.control')).toBe('#808080');
    expect(at('color.border.divider')).toBe('rgba(255, 255, 255, 0.1)');
    expect(at('focus.width')).toBe('2px');
    expect(at('focus.offset')).toBe('2px');
    expect(at('button.primary.text')).toBe(at('color.text.on-accent'));

    // d.ts: literal types
    expect(dts).toMatch(/export const ColorSurfaceBase\s*:\s*"#1f1f1f";/);
    expect(dts).toMatch(/export const FocusWidth\s*:\s*"2px";/);
  });

  it('publishes the initial values of the plan', () => {
    const surfaces = ['base', 'subtle', 'raised', 'overlay', 'highest'].map((name) => at(`color.surface.${name}`));
    expect(surfaces).toEqual(['#1f1f1f', '#212121', '#242424', '#2b2b2b', '#303030']);
    expect(at('color.text.primary')).toBe('#ffffff');
    expect(at('color.text.on-accent')).toBe('#000000');
    expect(at('color.accent.default')).toBe('#0099ff');
    const states = ['running', 'awaiting-approval', 'denied', 'limit-reached', 'done', 'account-switched'].map((name) => at(`color.state.${name}`));
    expect(states).toEqual(['#2dd4bf', '#f5a524', '#f87171', '#fb923c', '#4ade80', '#a78bfa']);
  });

  it('focus tokens: 2px width and offset, one ring per context, each declaring its adjacent background', () => {
    expect(at('focus.width')).toBe('2px');
    expect(at('focus.offset')).toBe('2px');
    expect(at('focus.ring.on-surface')).toBe(at('color.accent.default'));
    expect(['#ffffff', '#000000']).toContain(at('focus.ring.on-state'));
    expect(at('focus.ring.on-state')).not.toBe(at('color.accent.default'));
    const semantic = readReal('semantic') as { focus: { ring: Record<string, { $description?: string }> } };
    for (const context of ['on-surface', 'on-state']) {
      const text = semantic.focus.ring[context]!.$description ?? '';
      expect(text, `${context} declares its adjacent background`).toMatch(/Measured against: .*color\.surface\.base/);
    }
  });

  it('throws naming the token on a circular alias', async () => {
    const src = fixtureSrc({
      semantic: { loop: { $type: 'dimension', a: { $value: '{loop.b}' }, b: { $value: '{loop.c}' }, c: { $value: '{loop.a}' } } },
    });
    const error = await rejection(buildTokens({ srcDir: src, outDir: join(tempDir(), 'dist') }));
    expect(error, 'the build rejects').toBeInstanceOf(Error);
    expect(error!.message).toContain('token "loop.a"');
    expect(error!.message).toContain('circular alias: loop.a -> loop.b -> loop.c -> loop.a');
  });

  it('throws naming the token on a missing alias target', async () => {
    const src = fixtureSrc({ semantic: { broken: { $type: 'dimension', link: { $value: '{nope.target}' } } } });
    const error = await rejection(buildTokens({ srcDir: src, outDir: join(tempDir(), 'dist') }));
    expect(error, 'the build rejects').toBeInstanceOf(Error);
    expect(error!.message).toContain('token "broken.link"');
    expect(error!.message).toContain('{nope.target}');
  });

  it('output is byte-identical on a second run', async () => {
    const again = join(tempDir(), 'dist');
    await buildTokens({ srcDir: realSrcDir, outDir: again });
    for (const file of ['tokens.css', 'tokens.json', 'tokens.d.ts']) {
      expect(readFileSync(join(again, file)).equals(readFileSync(join(out, file))), file).toBe(true);
    }
    expect(distDigest(again)).toBe(distDigest(out));
  });

  it('output uses LF line endings', () => {
    for (const file of ['tokens.css', 'tokens.json', 'tokens.d.ts']) {
      const text = readFileSync(join(out, file), 'utf8');
      expect(text.includes('\r'), `${file} has no CR`).toBe(false);
      expect(text.endsWith('\n'), `${file} ends with a newline`).toBe(true);
    }
  });

  it('formats exactly the validated content: a source changed after validation is never emitted', async () => {
    const src = fixtureSrc();
    const dir = join(tempDir(), 'dist');
    const hostile = '{"color":{"$type":"color","surface":{"base":{"$value":"{color.white}","$value":"{color.black}"}}}}';
    let calls = 0;
    await buildTokens({
      srcDir: src,
      outDir: dir,
      // test seam: runs after the gate has validated and before Style Dictionary formats
      afterValidation: () => {
        calls += 1;
        writeFileSync(join(src, 'semantic.json'), hostile);
      },
    });
    expect(calls, 'the seam ran between validation and formatting').toBe(1);
    for (const file of ['tokens.css', 'tokens.json', 'tokens.d.ts']) {
      expect(readFileSync(join(dir, file)).equals(readFileSync(join(out, file))), `${file} equals the build of the validated content`).toBe(true);
    }
  });

  it('running state differs from accent', () => {
    expect(at('color.state.running')).not.toBe(at('color.accent.default'));
  });

  it('font families are the OFL ones declared', () => {
    const generic = new Set(['system-ui', 'ui-monospace', 'sans-serif', 'monospace', 'serif']);
    const named = (value: string) =>
      value
        .split(',')
        .map((part) => part.trim().replace(/^["']|["']$/g, ''))
        .filter((name) => !generic.has(name));
    expect(named(at('font.family.sans'))).toEqual(['Inter']);
    expect(named(at('font.family.mono'))).toEqual(['JetBrains Mono']);
    expect(at('font.family.interface')).toBe(at('font.family.sans'));
    expect(at('font.family.code')).toBe(at('font.family.mono'));
    expect(css).toMatch(/--font-family-sans: Inter, system-ui, sans-serif;/);
  });
});

describe('themes', () => {
  it('a second theme is only a semantic override scope, with no rework of the other layers', async () => {
    // Adding a light theme is one entry in the theme list and one semantic file.
    const src = fixtureSrc(
      {},
      {
        'semantic.light': {
          color: { $type: 'color', surface: { base: { $value: '{color.white}' }, overlay: { $value: '{color.white}' } }, text: { primary: { $value: '{color.black}' } } },
        },
      },
    );
    const dir = join(tempDir(), 'dist');
    await buildTokens({
      srcDir: src,
      outDir: dir,
      themes: [
        { name: 'dark', default: true, selector: ':root, [data-theme="dark"]', colorScheme: 'dark', files: { primitive: 'primitive.json', semantic: 'semantic.json', component: 'component.json' } },
        { name: 'light', selector: '[data-theme="light"]', colorScheme: 'light', files: { primitive: 'primitive.json', semantic: 'semantic.light.json' } },
      ],
    });
    const themed = readFileSync(join(dir, 'tokens.css'), 'utf8');
    // the component layer is declared in every theme scope as a var() reference, so it follows the theme
    expect(themed).toContain('[data-theme="light"] {\n  color-scheme: light;');
    const light = scope(themed, '[data-theme="light"]');
    expect(light).toContain('--dialog-background: var(--color-surface-overlay);');
    expect(scope(themed, ':root, [data-theme="dark"]')).toContain('--dialog-background: var(--color-surface-overlay);');
    expect(scope(themed, ':root')).not.toContain('--dialog-background');
    // cascade: a container with the light scope that changes the semantic variable changes the component value
    expect(computed(themed, ['light'], '--dialog-background')).toBe('#ffffff');
    expect(computed(themed, ['dark'], '--dialog-background')).toBe('#2b2b2b');
    // a dark container nested in a light one goes back to the dark values
    expect(computed(themed, ['light', 'dark'], '--dialog-background')).toBe('#2b2b2b');
    // the published JSON stays the default (dark) theme
    const published = JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')) as { color: { surface: { base: string } } };
    expect(published.color.surface.base).toBe('#1f1f1f');
  });
});

describe('dist manifest', () => {
  const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');

  it('lists every file with the sha256 of its actual bytes, sorted', () => {
    const lines = distManifest(out).trimEnd().split('\n');
    expect(lines).toEqual(['tokens.css', 'tokens.d.ts', 'tokens.json'].map((name) => `${sha(join(out, name))}  ${name}`));
    expect(distManifest(out)).not.toContain('\r');
  });

  it('the digest is the sha256 of the manifest, and changing one byte of one file changes it', () => {
    const digest = distDigest(out);
    expect(digest).toBe(createHash('sha256').update(distManifest(out)).digest('hex'));
    const copy = join(tempDir(), 'dist');
    cpSync(out, copy, { recursive: true });
    expect(distDigest(copy)).toBe(digest);
    writeFileSync(join(copy, 'tokens.json'), `${readFileSync(join(copy, 'tokens.json'), 'utf8')} `);
    expect(distDigest(copy)).not.toBe(digest);
  });
});