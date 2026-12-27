import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import StyleDictionary from 'style-dictionary';
import type { DesignTokens } from 'style-dictionary/types';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildTokens, defaultSource, type FlatToken } from './build.ts';
import { assertProfile } from './profile.ts';
import { validateTokenDocument } from './validate.ts';

const here = dirname(fileURLToPath(import.meta.url));
const readPackage = (file: string) => readFileSync(join(here, file), 'utf8');
const readJson = (file: string) => JSON.parse(readPackage(file));
const posix = (path: string) => path.split('\\').join('/');

// Every run builds into its own directory under the OS temp dir, so no other process (for example the
// package typecheck, which writes ./dist) can change what these tests read.
const sandbox = mkdtempSync(join(tmpdir(), 'dtcg-rehearsal-'));
const out = join(sandbox, 'dist');
const read = (file: string) => readFileSync(join(sandbox, file), 'utf8');
afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

let tokens: FlatToken[];
let startedAt = 0;
const byName = (name: string) => {
  const token = tokens.find((t) => t.path.join('.') === name);
  if (!token) throw new Error(`token ${name} not found`);
  return token;
};

beforeAll(async () => {
  mkdirSync(out, { recursive: true });
  expect(readdirSync(out), 'output directory starts empty').toEqual([]);
  startedAt = Date.now();
  tokens = await buildTokens({ outDir: out });
});

describe('alias resolution', () => {
  it('alias chain resolves primitive to semantic to component', () => {
    const component = byName('dialog.backdrop.color');
    const semantic = byName('color.overlay.scrim');
    const primitive = byName('color.neutral.translucent');

    // each layer comes from its own file and points to the next one by alias
    expect(component.filePath).toMatch(/tokens\/component\.json$/);
    expect(component.original.$value).toBe('{color.overlay.scrim}');
    expect(semantic.filePath).toMatch(/tokens\/semantic\.json$/);
    expect(semantic.original.$value).toBe('{color.neutral.translucent}');
    expect(primitive.filePath).toMatch(/tokens\/primitive\.json$/);
    expect(typeof primitive.original.$value).toBe('object');

    // and all three resolve to the same final value
    expect(component.$value).toBe(semantic.$value);
    expect(semantic.$value).toBe(primitive.$value);
    expect(primitive.$value).toBe('rgba(26, 26, 26, 0.5)');
  });

  it('circular alias fails naming the token', async () => {
    const circular = {
      a: { $type: 'dimension', $value: '{b}' },
      b: { $type: 'dimension', $value: '{c}' },
      c: { $type: 'dimension', $value: '{a}' },
    };
    await expect(buildTokens({ tokens: circular, outDir: join(sandbox, 'fail') })).rejects.toThrow(
      /Circular definition cycle for \{a\} => \{a\}, \{b\}, \{c\}, \{a\}/,
    );
  });

  it('missing alias target fails naming the token', async () => {
    const missing = { a: { $type: 'dimension', $value: '{nope.target}' } };
    await expect(buildTokens({ tokens: missing, outDir: join(sandbox, 'fail') })).rejects.toThrow(
      /\{a\} tries to reference \{nope\.target\}, which is not defined/,
    );
  });
});

/** Parses `rgba(r, g, b, a)` or `#rrggbb[aa]` into [r, g, b, a] with a in 0..1. */
function parseColor(value: string): [number, number, number, number] {
  const rgba = value.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);
  if (rgba) return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), rgba[4] === undefined ? 1 : Number(rgba[4])];
  const hex = value.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i);
  if (hex) return [parseInt(hex[1]!, 16), parseInt(hex[2]!, 16), parseInt(hex[3]!, 16), hex[4] ? parseInt(hex[4], 16) / 255 : 1];
  throw new Error(`unsupported color ${value}`);
}

function sameValue(a: string, b: string): boolean {
  if (a === b) return true;
  const [ar, ag, ab, aa] = parseColor(a);
  const [br, bg, bb, ba] = parseColor(b);
  return ar === br && ag === bg && ab === bb && Math.abs(aa - ba) <= 1 / 255;
}

const pascal = (path: string[]) => path.map((part) => part.replace(/(^|-)(\w)/g, (_m, _s, c: string) => c.toUpperCase())).join('');
const flatten = (node: Record<string, unknown>, prefix: string[] = []): Map<string, string> =>
  Object.entries(node).reduce((acc, [key, value]) => {
    if (typeof value === 'object' && value !== null) flatten(value as Record<string, unknown>, [...prefix, key]).forEach((v, k) => acc.set(k, v));
    else acc.set([...prefix, key].join('.'), String(value));
    return acc;
  }, new Map<string, string>());

describe('outputs', () => {
  it('css, json and d.ts carry equivalent values, consumed by a TS import and a CSS file', async () => {
    // all three outputs were emitted by THIS build (the directory was empty before it)
    for (const file of ['tokens.css', 'tokens.json', 'tokens.d.ts']) {
      const path = join(out, file);
      expect(existsSync(path), `${file} emitted by this build`).toBe(true);
      expect(statSync(path).mtimeMs, `${file} is fresh`).toBeGreaterThanOrEqual(startedAt - 2000);
    }

    const css = read('dist/tokens.css');
    const dts = read('dist/tokens.d.ts');
    const json = flatten(JSON.parse(read('dist/tokens.json')));

    const cssVars = new Map([...css.matchAll(/^\s*--([\w-]+):\s*([^;]+);/gm)].map((m) => [m[1]!, m[2]!.trim()] as const));
    const dtsConsts = new Map([...dts.matchAll(/^export const (\w+)\s*:\s*"([^"]*)";$/gm)].map((m) => [m[1]!, m[2]!] as const));

    expect(json.size).toBeGreaterThanOrEqual(8);
    expect(cssVars.size).toBe(json.size);
    expect(dtsConsts.size).toBe(json.size);

    // the three outputs agree token by token, computed from the files of this build
    for (const [name, value] of json) {
      const cssValue = cssVars.get(name.replaceAll('.', '-'));
      const dtsValue = dtsConsts.get(pascal(name.split('.')));
      expect(cssValue, `css var for ${name}`).toBeDefined();
      expect(dtsValue, `d.ts const for ${name}`).toBeDefined();
      expect(sameValue(cssValue!, value), `css ${cssValue} vs json ${value} for ${name}`).toBe(true);
      expect(sameValue(dtsValue!, value), `d.ts ${dtsValue} vs json ${value} for ${name}`).toBe(true);
    }

    // the CSS consumer only references variables that exist in the emitted CSS
    const consumerCss = readPackage('consumer/dialog.css');
    const used = [...consumerCss.matchAll(/var\(--([\w-]+)\)/g)].map((m) => m[1]!);
    expect(used).toEqual(['dialog-backdrop-color', 'dialog-padding']);
    for (const name of used) expect(cssVars.has(name), `--${name} emitted`).toBe(true);

    // The TS consumer is copied next to the emitted files (its imports are "../dist/..."), so it reads
    // this build's JSON and declarations and nothing else.
    mkdirSync(join(sandbox, 'consumer'), { recursive: true });
    copyFileSync(join(here, 'consumer/use-tokens.ts'), join(sandbox, 'consumer/use-tokens.ts'));
    writeFileSync(join(sandbox, 'package.json'), '{"type":"module"}\n');
    writeFileSync(
      join(sandbox, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: { target: 'ES2023', module: 'NodeNext', moduleResolution: 'NodeNext', strict: true, noEmit: true, skipLibCheck: true, resolveJsonModule: true, allowImportingTsExtensions: true, types: [] },
        include: ['consumer/*.ts', 'dist/tokens.d.ts'],
      }),
    );
    const { dialogStyle } = await import(/* @vite-ignore */ pathToFileURL(join(sandbox, 'consumer/use-tokens.ts')).href);
    expect(dialogStyle()).toEqual({ background: cssVars.get('dialog-backdrop-color'), padding: cssVars.get('dialog-padding') });

    // and it type-checks against that directory's declarations
    execFileSync(process.execPath, [join(here, '../../node_modules/typescript/bin/tsc'), '--noEmit', '-p', join(sandbox, 'tsconfig.json')], { stdio: 'pipe' });
  });
});

describe('DTCG 2025.10 format (schema) and profile', () => {
  const colorDoc = (value: unknown) => ({ c: { $type: 'color', $value: value } });

  it('color with structured alpha is accepted by the pinned schema/profile', () => {
    for (const file of defaultSource) {
      expect(validateTokenDocument(readJson(file)), `${file} schema`).toEqual([]);
      expect(() => assertProfile(readJson(file), file), `${file} profile`).not.toThrow();
    }

    const alphaColor = readJson('tokens/primitive.json').color.neutral.translucent.$value;
    expect(alphaColor).toEqual({ colorSpace: 'srgb', components: [0.1, 0.1, 0.1], alpha: 0.5 });
    expect(validateTokenDocument(colorDoc(alphaColor))).toEqual([]);

    // malformed colors are rejected
    expect(validateTokenDocument(colorDoc({ colorSpace: 'srgb', components: [1.5, 0, 0] })), 'component out of range').not.toEqual([]);
    expect(validateTokenDocument(colorDoc({ colorSpace: 'cmyk', components: [0, 0, 0] })), 'unknown colorSpace').not.toEqual([]);
    expect(validateTokenDocument(colorDoc({ colorSpace: 'srgb', components: [0, 0, 0], alpha: 1.5 })), 'alpha out of range').not.toEqual([]);
    expect(validateTokenDocument(colorDoc('#1a1a1a')), 'legacy string color').not.toEqual([]);
  });

  it('the schema alone accepts what the profile excludes (so the profile check is needed)', () => {
    const refToken = { a: { $type: 'dimension', $value: { value: 1, unit: 'px' } }, b: { $type: 'dimension', $ref: '#/a/$value' } };
    const extToken = { a: { $type: 'dimension', $value: { value: 1, unit: 'px' }, $extensions: { 'com.example.tool': { x: 1 } } } };
    expect(validateTokenDocument(refToken)).toEqual([]);
    expect(validateTokenDocument(extToken)).toEqual([]);
  });

  it('a $ref token fails before the build, naming the token, and nothing is written', async () => {
    const dir = join(sandbox, 'profile-ref');
    const doc = { a: { $type: 'dimension', $value: { value: 1, unit: 'px' } }, group: { b: { $type: 'dimension', $ref: '#/a/$value' } } };
    await expect(buildTokens({ tokens: doc, outDir: dir })).rejects.toThrow(/profile violation at token "group\.b": uses \$ref/);
    expect(existsSync(dir), 'no output written').toBe(false);
  });

  it('a custom extension fails before the build, naming the token, and nothing is written', async () => {
    const dir = join(sandbox, 'profile-ext');
    const doc = { x: { y: { $type: 'dimension', $value: { value: 1, unit: 'px' }, $extensions: { 'com.example.tool': { x: 1 } } } } };
    await expect(buildTokens({ tokens: doc, outDir: dir })).rejects.toThrow(/profile violation at token "x\.y": custom \$extensions are not allowed \(com\.example\.tool\)/);
    expect(existsSync(dir), 'no output written').toBe(false);
  });

  it('a $ref pointer inside a color value and a Resolver document are rejected too', () => {
    const inner = { c: { $type: 'color', $value: { colorSpace: 'srgb', components: [{ $ref: '#/a' }, 0, 0] } } };
    expect(() => assertProfile(inner)).toThrow(/token "c": uses \$ref/);
    expect(() => assertProfile({ sets: {}, resolutionOrder: [] })).toThrow(/reserved by the profile at the root/);
  });

  const px = { $type: 'dimension', $value: { value: 1, unit: 'px' } };

  it('a custom extension in $root fails, keeping the full path; $ref in $root fails too', async () => {
    const dir = join(sandbox, 'profile-root');
    const ext = { outer: { group: { $root: { ...px, $extensions: { 'com.example.tool': { x: 1 } } } } } };
    expect(validateTokenDocument(ext), 'the schema accepts it').toEqual([]);
    await expect(buildTokens({ tokens: ext, outDir: dir })).rejects.toThrow(/profile violation at token "outer\.group\.\$root": custom \$extensions are not allowed \(com\.example\.tool\)/);
    expect(() => assertProfile({ g: { $root: { $type: 'dimension', $ref: '#/a' } } })).toThrow(/token "g\.\$root": uses \$ref/);
    expect(existsSync(dir), 'no output written').toBe(false);
  });

  it('$extends is barred in every form, at the root and in groups, naming the path', async () => {
    const dir = join(sandbox, 'profile-extends');
    const atRoot = { base: { a: px }, $extends: '#/base' };
    const inGroup = { base: { a: px }, derived: { $extends: '{base}' } };
    expect(validateTokenDocument(atRoot), 'the schema accepts the root form').toEqual([]);
    expect(validateTokenDocument(inGroup), 'the schema accepts the group form').toEqual([]);
    await expect(buildTokens({ tokens: atRoot, outDir: dir })).rejects.toThrow(/token "\(root\)": uses \$extends/);
    await expect(buildTokens({ tokens: inGroup, outDir: dir })).rejects.toThrow(/token "derived": uses \$extends/);
    expect(() => assertProfile({ base: { a: px }, derived: { $extends: '#/base' } })).toThrow(/token "derived": uses \$extends/);
    expect(existsSync(dir), 'no output written').toBe(false);
  });

  it('a string value or a name with a line break or control character fails, naming the token', async () => {
    const dir = join(sandbox, 'profile-control');
    const family = { font: { body: { $type: 'fontFamily', $value: 'Example\nSans' } } };
    expect(validateTokenDocument(family), 'the schema accepts it').toEqual([]);
    await expect(buildTokens({ tokens: family, outDir: dir })).rejects.toThrow(/token "font\.body": a string value contains a backslash, control or separator character/);
    const list = { font: { body: { $type: 'fontFamily', $value: ['Example Sans', 'bad\u0007name'] } } };
    await expect(buildTokens({ tokens: list, outDir: dir })).rejects.toThrow(/token "font\.body": a string value contains a backslash, control or separator character/);
    const name = { 'bad\nname': px };
    await expect(buildTokens({ tokens: name, outDir: dir })).rejects.toThrow(/the name contains a backslash, control or separator character/);
    expect(existsSync(dir), 'no output written').toBe(false);
  });

  it('a backslash, C1 controls and U+2028/U+2029 in a string value fail; a clean list is equal across the outputs', async () => {
    const dir = join(sandbox, 'profile-unsafe');
    const bs = String.fromCharCode(92);
    const cases: Record<string, string[]> = {
      'one-item list ending in a backslash': [`Example${bs}`],
      'backslash followed by n': ['Example Sans', `bad${bs}nname`],
      'U+0085 (NEL)': ['Example Sans', `bad${String.fromCharCode(0x85)}name`],
      'U+009F': ['Example Sans', `bad${String.fromCharCode(0x9f)}name`],
      'U+2028': ['Example Sans', `bad${String.fromCharCode(0x2028)}name`],
      'U+2029': ['Example Sans', `bad${String.fromCharCode(0x2029)}name`],
    };
    for (const [label, list] of Object.entries(cases)) {
      const doc = { font: { body: { $type: 'fontFamily', $value: list } } };
      expect(validateTokenDocument(doc), `${label}: the schema accepts it`).toEqual([]);
      await expect(buildTokens({ tokens: doc, outDir: dir }), label).rejects.toThrow(/token "font\.body": a string value contains a backslash, control or separator character/);
    }
    await expect(buildTokens({ tokens: { [`bad${String.fromCharCode(0x2028)}name`]: px }, outDir: dir })).rejects.toThrow(/the name contains a backslash, control or separator character/);
    expect(existsSync(dir), 'no output written').toBe(false);

    // a clean list passes and reads the same in css, json and d.ts
    await buildTokens({ tokens: { font: { body: { $type: 'fontFamily', $value: ['Example Sans', 'sans-serif'] } } }, outDir: dir });
    const css = readFileSync(join(dir, 'tokens.css'), 'utf8').match(/--font-body:\s*([^;]+);/)?.[1]?.trim();
    const json = JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8')).font.body;
    const dts = readFileSync(join(dir, 'tokens.d.ts'), 'utf8').match(/export const FontBody\s*:\s*(.+);/)?.[1]?.trim();
    expect(css).toBe(json);
    expect(dts).toBe(JSON.stringify(json));
  });

  it('metadata fields are not checked by the gate ($description with a line break passes)', () => {
    const doc = { a: { ...px, $description: 'line one\nline two' } };
    expect(() => assertProfile(doc)).not.toThrow();
  });

  it('valid tokens still pass: $root without extensions, a font list, a duration', () => {
    const ok = { g: { $root: px, size: px }, d: { $type: 'duration', $value: { value: 250, unit: 'ms' } }, f: { $type: 'fontFamily', $value: ['Example Sans', 'sans-serif'] } };
    expect(validateTokenDocument(ok)).toEqual([]);
    expect(() => assertProfile(ok)).not.toThrow();
    expect(() => assertProfile({ g: { $root: { ...px, $extensions: {} } } })).not.toThrow();
  });
});

describe('the three outputs use the same value transforms', () => {
  it('a duration and a font list read the same in css, json and d.ts', async () => {
    const dir = join(sandbox, 'shared');
    const doc = {
      motion: { fast: { $type: 'duration', $value: { value: 250, unit: 'ms' } } },
      font: { body: { $type: 'fontFamily', $value: ['Example Sans', 'sans-serif'] } },
    };
    await buildTokens({ tokens: doc, outDir: dir });
    const css = readFileSync(join(dir, 'tokens.css'), 'utf8');
    const json = JSON.parse(readFileSync(join(dir, 'tokens.json'), 'utf8'));
    const dts = readFileSync(join(dir, 'tokens.d.ts'), 'utf8');
    const cssOf = (name: string) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1]?.trim();
    const dtsOf = (name: string) => dts.match(new RegExp(`export const ${name}\\s*:\\s*(.+);`))?.[1]?.trim();

    expect(typeof json.motion.fast).toBe('string');
    expect(typeof json.font.body).toBe('string');
    expect(json.motion.fast).toBe('0.25s');
    expect(cssOf('motion-fast')).toBe(json.motion.fast);
    expect(cssOf('font-body')).toBe(json.font.body);
    // the declaration carries the same string as a literal type, not an object or a tuple
    expect(dtsOf('MotionFast')).toBe(JSON.stringify(json.motion.fast));
    expect(dtsOf('FontBody')).toBe(JSON.stringify(json.font.body));
  });
});

/** Builds with Style Dictionary directly (no profile gate), for the statements about its behavior. */
async function rawBuild(doc: DesignTokens, platform: { transforms: string[]; format: string }): Promise<string> {
  const dir = mkdtempSync(join(sandbox, 'raw-'));
  const sd = new StyleDictionary({
    usesDtcg: true,
    tokens: doc,
    log: { verbosity: 'silent' },
    platforms: { p: { transforms: platform.transforms, buildPath: `${posix(dir)}/`, files: [{ destination: 'out', format: platform.format }] } },
  });
  await sd.buildAllPlatforms();
  return readFileSync(join(dir, 'out'), 'utf8');
}
const cssTransforms = ['attribute/cti', 'name/kebab', 'color/css'];
const color = (value: unknown) => ({ c: { $type: 'color', $value: value } });

describe('Style Dictionary 5.8.1 behavior stated in the README and the ADR', () => {
  it('color/css writes oklch [0.6, 0.1, 250] as hex when opaque and as rgba() with alpha 0.5', async () => {
    const opaque = await rawBuild(color({ colorSpace: 'oklch', components: [0.6, 0.1, 250] }), { transforms: cssTransforms, format: 'css/variables' });
    expect(opaque).toContain('--c: #4f84ba;');
    const translucent = await rawBuild(color({ colorSpace: 'oklch', components: [0.6, 0.1, 250], alpha: 0.5 }), { transforms: cssTransforms, format: 'css/variables' });
    expect(translucent).toContain('--c: rgba(79, 132, 186, 0.5);');
  });

  it('color/css on an out-of-gamut Display P3 color without a hex fallback gamut-maps it and keeps the alpha', async () => {
    const css = await rawBuild(color({ colorSpace: 'display-p3', components: [1, 0, 0], alpha: 0.5 }), { transforms: cssTransforms, format: 'css/variables' });
    expect(css).toContain('--c: rgba(255, 11, 12, 0.5);');
  });

  it('color/hex (the js group transform) writes the same P3 color as 8-digit hex with the alpha quantized', async () => {
    const hexTransforms = ['attribute/cti', 'name/kebab', 'color/hex'];
    const p3 = await rawBuild(color({ colorSpace: 'display-p3', components: [1, 0, 0], alpha: 0.5 }), { transforms: hexTransforms, format: 'css/variables' });
    expect(p3).toContain('--c: #ff0b0c80;');
    const srgb = await rawBuild(color({ colorSpace: 'srgb', components: [0.1, 0.1, 0.1], alpha: 0.5 }), { transforms: hexTransforms, format: 'css/variables' });
    expect(srgb).toContain('--c: #1a1a1a80;');
  });

  it('color/css uses the hex fallback only when the color is out of the sRGB gamut, and the alpha is lost', async () => {
    const outOfGamut = await rawBuild(color({ colorSpace: 'display-p3', components: [1, 0, 0], alpha: 0.5, hex: '#123456' }), {
      transforms: cssTransforms,
      format: 'css/variables',
    });
    expect(outOfGamut).toContain('--c: #123456;');
    const inGamut = await rawBuild(color({ colorSpace: 'srgb', components: [1, 0, 0], hex: '#123456' }), { transforms: cssTransforms, format: 'css/variables' });
    expect(inGamut).toContain('--c: #ff0000;');
    expect(inGamut).not.toContain('123456');
  });

  it('color/css with a "none" component: [none, 0.5, 0.5] is #000000 in sRGB but #00807f in Display P3', async () => {
    const srgb = await rawBuild(color({ colorSpace: 'srgb', components: ['none', 0.5, 0.5] }), { transforms: cssTransforms, format: 'css/variables' });
    expect(srgb).toContain('--c: #000000;');
    const p3 = await rawBuild(color({ colorSpace: 'display-p3', components: ['none', 0.5, 0.5] }), { transforms: cssTransforms, format: 'css/variables' });
    expect(p3).toContain('--c: #00807f;');
  });

  it('JSON built without a color transform keeps the structured value and the original gamut', async () => {
    const value = { colorSpace: 'display-p3', components: [1, 0, 0], alpha: 0.5 };
    const json = JSON.parse(await rawBuild(color(value), { transforms: ['attribute/cti'], format: 'json/nested' }));
    expect(json.c).toEqual(value);
    // while the same document through color/css is converted
    const css = await rawBuild(color(value), { transforms: cssTransforms, format: 'css/variables' });
    expect(css).not.toContain('display-p3');
  });

  it('a $ref token is dropped from the output without an error', async () => {
    const css = await rawBuild({ a: { $type: 'dimension', $value: { value: 1, unit: 'px' } }, b: { $type: 'dimension', $ref: '#/a/$value' } }, { transforms: ['attribute/cti', 'name/kebab', 'size/rem'], format: 'css/variables' });
    expect(css).toContain('--a:');
    expect(css).not.toContain('--b');
  });

  it('typescript/es6-declarations with outputStringLiterals writes literal types, without it the type is string', async () => {
    const doc = { d: { $type: 'dimension', $value: { value: 4, unit: 'px' } } };
    const transforms = ['attribute/cti', 'name/pascal', 'size/rem'];
    const dir = mkdtempSync(join(sandbox, 'raw-'));
    for (const literal of [true, false]) {
      const sd = new StyleDictionary({
        usesDtcg: true,
        tokens: doc,
        log: { verbosity: 'silent' },
        platforms: { p: { transforms, buildPath: `${posix(dir)}/`, files: [{ destination: `${literal}.d.ts`, format: 'typescript/es6-declarations', options: { outputStringLiterals: literal } }] } },
      });
      await sd.buildAllPlatforms();
    }
    expect(readFileSync(join(dir, 'true.d.ts'), 'utf8')).toMatch(/export const D\s*:\s*"4px";/);
    expect(readFileSync(join(dir, 'false.d.ts'), 'utf8')).toMatch(/export const D\s*:\s*string;/);
  });
});
