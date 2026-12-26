import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildTokens, defaultSource } from './build.ts';
import { validateTokenDocument } from './validate.ts';

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(join(here, file), 'utf8');
const readJson = (file: string) => JSON.parse(read(file));

type Flat = Awaited<ReturnType<typeof buildTokens>>;
let tokens: Flat;
const byName = (name: string) => {
  const token = tokens.find((t) => t.path.join('.') === name);
  if (!token) throw new Error(`token ${name} not found`);
  return token;
};

beforeAll(async () => {
  tokens = await buildTokens({ outDir: 'dist' });
});

describe('alias resolution', () => {
  it('alias chain resolves primitive to semantic to component', () => {
    const component = byName('dialog.backdrop.color');
    const semantic = byName('color.overlay.scrim');
    const primitive = byName('color.neutral-alpha.50');

    // each layer comes from its own file and points to the next one by alias
    expect(component.filePath).toMatch(/tokens\/component\.json$/);
    expect(component.original.$value).toBe('{color.overlay.scrim}');
    expect(semantic.filePath).toMatch(/tokens\/semantic\.json$/);
    expect(semantic.original.$value).toBe('{color.neutral-alpha.50}');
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
    await expect(buildTokens({ tokens: circular, outDir: 'dist-fail' })).rejects.toThrow(
      /Circular definition cycle for \{a\} => \{a\}, \{b\}, \{c\}, \{a\}/,
    );
  });

  it('missing alias target fails naming the token', async () => {
    const missing = { a: { $type: 'dimension', $value: '{nope.target}' } };
    await expect(buildTokens({ tokens: missing, outDir: 'dist-fail' })).rejects.toThrow(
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
    const css = read('dist/tokens.css');
    const dts = read('dist/tokens.d.ts');
    const json = flatten(readJson('dist/tokens.json'));

    const cssVars = new Map([...css.matchAll(/^\s*--([\w-]+):\s*([^;]+);/gm)].map((m) => [m[1]!, m[2]!.trim()] as const));
    const dtsConsts = new Map([...dts.matchAll(/^export declare const (\w+): "([^"]*)";$/gm)].map((m) => [m[1]!, m[2]!] as const));

    expect(json.size).toBeGreaterThanOrEqual(8);
    expect(cssVars.size).toBe(json.size);
    expect(dtsConsts.size).toBe(json.size);

    // the three outputs agree token by token, computed from the files on disk
    for (const [name, value] of json) {
      const cssValue = cssVars.get(name.replaceAll('.', '-'));
      const dtsValue = dtsConsts.get(pascal(name.split('.')));
      expect(cssValue, `css var for ${name}`).toBeDefined();
      expect(dtsValue, `d.ts const for ${name}`).toBeDefined();
      expect(sameValue(cssValue!, value), `css ${cssValue} vs json ${value} for ${name}`).toBe(true);
      expect(sameValue(dtsValue!, value), `d.ts ${dtsValue} vs json ${value} for ${name}`).toBe(true);
    }

    // the CSS consumer only references variables that exist in the emitted CSS
    const consumerCss = read('consumer/dialog.css');
    const used = [...consumerCss.matchAll(/var\(--([\w-]+)\)/g)].map((m) => m[1]!);
    expect(used).toEqual(['dialog-backdrop-color', 'dialog-padding']);
    for (const name of used) expect(cssVars.has(name), `--${name} emitted`).toBe(true);

    // the TS consumer imports the emitted JSON and gets the same values as the CSS variables
    const { dialogStyle } = await import('./consumer/use-tokens.ts');
    expect(dialogStyle()).toEqual({ background: cssVars.get('dialog-backdrop-color'), padding: cssVars.get('dialog-padding') });

    // and it type-checks against the emitted declarations
    execFileSync(process.execPath, [join(here, '../../node_modules/typescript/bin/tsc'), '--noEmit', '-p', join(here, 'tsconfig.json')], {
      stdio: 'pipe',
    });
  });
});

describe('DTCG 2025.10 profile', () => {
  const colorDoc = (value: unknown) => ({ c: { $type: 'color', $value: value } });

  it('color with structured alpha is accepted by the pinned schema/profile', () => {
    for (const file of defaultSource) expect(validateTokenDocument(readJson(file)), file).toEqual([]);

    const alphaColor = readJson('tokens/primitive.json').color['neutral-alpha']['50'].$value;
    expect(alphaColor).toEqual({ colorSpace: 'srgb', components: [0.1, 0.1, 0.1], alpha: 0.5 });
    expect(validateTokenDocument(colorDoc(alphaColor))).toEqual([]);

    // malformed colors are rejected
    expect(validateTokenDocument(colorDoc({ colorSpace: 'srgb', components: [1.5, 0, 0] })), 'component out of range').not.toEqual([]);
    expect(validateTokenDocument(colorDoc({ colorSpace: 'cmyk', components: [0, 0, 0] })), 'unknown colorSpace').not.toEqual([]);
    expect(validateTokenDocument(colorDoc({ colorSpace: 'srgb', components: [0, 0, 0], alpha: 1.5 })), 'alpha out of range').not.toEqual([]);
    expect(validateTokenDocument(colorDoc('#1a1a1a')), 'legacy string color').not.toEqual([]);
  });
});
