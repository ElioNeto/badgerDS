import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { buildTokens } from '../scripts/build.mjs';
import { findLiteralColors, isAllowedPath, lintTree } from '../lint/no-literal-color.mjs';
import { cleanup, realSrcDir, tempDir } from './fixtures';

const here = dirname(fileURLToPath(import.meta.url));
const kindOf = (name: string) => (name.endsWith('.css') ? 'css' : name.endsWith('.html') ? 'html' : 'tsx') as 'css' | 'html' | 'tsx';
const fixture = (name: string): string => readFileSync(join(here, '..', 'lint', 'fixtures', name), 'utf8');
const lines = (source: string): number[] => findLiteralColors(source).map((f) => f.line);

afterAll(cleanup);

describe('literal-color lint', () => {
  it('flags hex, rgb, rgba, hsl, color-mix with literals and named colors outside tokens', () => {
    // flagged.css: one literal per line, lines 1 to 16 (line 7 and 12 are color-mix with literals)
    expect(lines(fixture('flagged.css'))).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    const matches = findLiteralColors(fixture('flagged.css'), kindOf('flagged.css')).map((f) => f.match);
    expect(matches[0]).toBe('#fff');
    expect(matches[2]).toBe('rgb(0 0 0)');
    expect(matches[3]).toBe('rgba(255, 255, 255, 0.1)');
    expect(matches[4]).toBe('hsl(120 40% 50%)');
    expect(matches[5]).toBe('hsla(120, 40%, 50%, 0.5)');
    expect(matches[6]).toBe('color-mix(in srgb, #fff 50%, #000)');
    expect(matches[7]).toBe('red');
    expect(matches[8]).toBe('tomato');
    expect(matches[9]).toBe('blue');
    expect(matches[10]).toBe('rgb(0 0 0 / var(--alpha))');
    expect(matches[11]).toBe('color-mix(in srgb, var(--a), red)');
    expect(matches[12]).toBe('RebeccaPurple');
    expect(matches[13]).toBe('#ffffff80');
    expect(matches[14]).toBe('oklch(0.7 0.1 250)');
    expect(matches[15]).toBe('#abc');
    // the same in TSX and HTML
    expect(lines(fixture('flagged.tsx'))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(lines(fixture('flagged.html'))).toEqual([1, 2, 3, 3, 4]);
  });

  it('flags case-insensitive names, multi-line values, TSX expressions, quoted keys, var() fallbacks and none channels', () => {
    const css = findLiteralColors(fixture('flagged-syntax.css'), kindOf('flagged-syntax.css'));
    expect(css.map((f) => f.line)).toEqual([1, 3, 4, 5, 6, 7]);
    expect(css.map((f) => f.match)).toEqual(['RED', 'RED', 'RED', 'rgb(none none none)', 'Rgb(0 0 0)', 'color-mix(in srgb, var(--a, #fff), var(--b))']);
    const tsx = findLiteralColors(fixture('flagged-syntax.tsx'), kindOf('flagged-syntax.tsx'));
    expect(tsx.map((f) => f.line)).toEqual([1, 2, 3, 4, 5]);
    expect(tsx.map((f) => f.match)).toEqual(['RED', 'red', 'Tomato', 'navy', 'RED']);
  });

  it('does not flag URLs (url() and bare http(s) strings) or UI strings that mention a color property', () => {
    expect(findLiteralColors(fixture('allowed-syntax.css'), kindOf('allowed-syntax.css'))).toEqual([]);
    expect(findLiteralColors(fixture('allowed-syntax.tsx'), kindOf('allowed-syntax.tsx'))).toEqual([]);
  });

  it('allows system colors, currentColor and color-mix of only tokens', () => {
    for (const name of ['allowed.css', 'allowed.tsx', 'allowed.html']) {
      expect(findLiteralColors(fixture(name)), name).toEqual([]);
    }
  });

  it('does not take a word, a comment or a non-color string for a color', () => {
    expect(findLiteralColors('const red = 1; // red, #fff\nconst s = "blue and red";')).toEqual([]);
    expect(findLiteralColors('/* color: red */ .red { top: 0 }')).toEqual([]);
    expect(findLiteralColors('<p class="tomato">Tomato soup is red</p>')).toEqual([]);
    expect(findLiteralColors('.a { content: "red"; font-family: Tan; }')).toEqual([]);
    // the same literal, once where a color is set, is flagged
    expect(findLiteralColors('.a { color: red }').map((f) => f.match)).toEqual(['red']);
  });

  it('keeps the line numbers across comments and multi-line comments', () => {
    const source = '/* one\n   two */\n.a {\n  /* x */ color: #fff;\n}\n';
    expect(findLiteralColors(source)).toEqual([{ line: 4, match: '#fff' }]);
  });

  it('parsers, not patterns: every evasion reproduced in review is flagged, with its line', () => {
    const css = findLiteralColors(fixture('flagged-parsed.css'), 'css');
    expect(css.map((f) => f.line)).toEqual([1, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(css.map((f) => f.match)).toEqual(['rEd', 'red', 'red', '\\72 ed', 'red', 'red', 'color-mix(in srgb, hsl(from navy h s l), var(--x))', 'red', 'Tomato', '#FFF']);
    const tsx = findLiteralColors(fixture('flagged-parsed.tsx'), 'tsx');
    expect(tsx.map((f) => f.line)).toEqual([1, 2, 3, 4, 5, 6, 6, 7, 7]);
    expect(tsx.map((f) => f.match)).toEqual(['red', 'red', 'red', 'red', 'red', 'red', '#fff', 'red', 'tomato']);
  });

  it('parsers, not patterns: prose, data URIs, selectors, url() and token operands are not findings', () => {
    expect(findLiteralColors(fixture('allowed-parsed.css'), 'css')).toEqual([]);
    expect(findLiteralColors(fixture('allowed-parsed.tsx'), 'tsx')).toEqual([]);
  });

  it('an unparsable stylesheet is itself a finding (fail closed)', () => {
    expect(findLiteralColors('.a { color: red;', 'css')[0]?.match).toMatch(/^unparsable css/);
  });

  // Deterministic property-style test (fixed seed): known-good constructs never flag; a literal color put into
  // any style context always flags.
  describe('generative (seed 20261227)', () => {
    const rng = (seed: number) => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const lines = (name: string, pattern: RegExp): string[] => fixture(name).split('\n').filter((l) => pattern.test(l));
    const goodCss = [...lines('allowed.css', /^[.#@].*\}$/), ...lines('allowed-syntax.css', /^[.#@].*\}$/), ...lines('allowed-parsed.css', /^[.#@].*\}$/)].filter((l) => !l.startsWith('.red {'));
    const goodTsx = [...lines('allowed-syntax.tsx', /^export/), ...lines('allowed-parsed.tsx', /^export/)];
    const literals = ['red', 'RED', 'rEd', '#fff', '#FFFFFF', '#00000080', 'rgb(0 0 0)', 'RGB(1, 2, 3)', 'rgba(0,0,0,.5)', 'hsl(0 0% 0%)', 'oklch(0.5 0.1 20)', 'rgb(none none none)', 'color-mix(in srgb, red, var(--x))', 'rgb(from red r g b)', 'rgb(from var(--c, navy) r g b)', 'tomato', 'rebeccapurple'];
    const cssContexts = [(c: string) => `.x { color: ${c}; }`, (c: string) => `.x { background: linear-gradient(to right, ${c}, var(--y)); }`, (c: string) => `.x { --y: ${c}; }`, (c: string) => `.x { BORDER-COLOR: ${c} !important; }`, (c: string) => `.x { box-shadow: 0 0 1px\n  ${c}; }`, (c: string) => `@media (min-width:1px) { .x { outline: 2px solid ${c}; } }`];
    const tsxContexts = [(c: string) => `export const v = { color: '${c}' };`, (c: string) => `export const v = <svg fill="${c}" />;`, (c: string) => `export const v = <svg fill={'${c}'} />;`, (c: string) => `export const v = <p style={{ backgroundColor: "${c}" }} />;`, (c: string) => `export const v = <svg {...{ ['stroke']: '${c}' }} />;`, (c: string) => `export const v = css\`color: ${c};\`;`, (c: string) => `export const v = \`color: \${'${c}'}\`;`, (c: string) => `export const v = <stop stopColor="${c}" />;`];
    const htmlContexts = [(c: string) => `<p style="color: ${c}">x</p>`, (c: string) => `<rect fill="${c}" />`, (c: string) => `<style>.x { color: ${c}; }</style>`];

    it('random mixes of allowed constructs are never flagged', () => {
      const next = rng(20261227);
      for (let round = 0; round < 60; round += 1) {
        const pick = <T>(list: T[]): T[] => Array.from({ length: 1 + Math.floor(next() * 8) }, () => list[Math.floor(next() * list.length)]!);
        expect(findLiteralColors(pick(goodCss).join('\n'), 'css'), `css round ${round}`).toEqual([]);
        expect(findLiteralColors(pick(goodTsx).join('\n'), 'tsx'), `tsx round ${round}`).toEqual([]);
      }
    });

    it('a literal color inserted in any style context among allowed constructs is always flagged', () => {
      const next = rng(7);
      const at = <T>(list: T[]): T => list[Math.floor(next() * list.length)]!;
      for (let round = 0; round < 120; round += 1) {
        const color = at(literals);
        const css = [at(goodCss), cssContexts[round % cssContexts.length]!(color), at(goodCss)].join('\n');
        expect(findLiteralColors(css, 'css').length, `css: ${css}`).toBeGreaterThan(0);
        const tsx = [at(goodTsx), tsxContexts[round % tsxContexts.length]!(color), at(goodTsx)].join('\n');
        expect(findLiteralColors(tsx, 'tsx').length, `tsx: ${tsx}`).toBeGreaterThan(0);
        const html = htmlContexts[round % htmlContexts.length]!(color);
        expect(findLiteralColors(html, 'html').length, `html: ${html}`).toBeGreaterThan(0);
      }
    });
  });

  it('a color-mix of only tokens, system colors and keywords is allowed; one literal makes it a finding', () => {
    expect(findLiteralColors('.a { color: color-mix(in srgb, var(--a) 30%, var(--b)); }')).toEqual([]);
    expect(findLiteralColors('.a { color: color-mix(in oklab, currentColor, transparent); }')).toEqual([]);
    expect(findLiteralColors('.a { color: color-mix(in srgb, CanvasText 10%, Canvas); }')).toEqual([]);
    expect(findLiteralColors('.a { color: color-mix(in srgb, var(--a), #000); }')).toHaveLength(1);
    expect(findLiteralColors('.a { color: color-mix(in srgb, var(--a), rgb(0 0 0)); }')).toHaveLength(1);
    expect(findLiteralColors('.a { color: color-mix(in srgb, var(--a), navy); }')).toHaveLength(1);
    // relative color syntax over a token is a token
    expect(findLiteralColors('.a { color: color-mix(in srgb, rgb(from var(--a) r g b / 50%), var(--b)); }')).toEqual([]);
  });

  it('allows literals inside src/tokens, the generated files and the other allowed paths', async () => {
    expect(isAllowedPath('packages/tokens/src/tokens/primitive.json')).toBe(true);
    expect(isAllowedPath('packages/tokens/dist/tokens.css')).toBe(true);
    expect(isAllowedPath('packages/tokens/lint/fixtures/flagged.css')).toBe(true);
    expect(isAllowedPath('packages/tokens/test/lint.test.ts')).toBe(true);
    expect(isAllowedPath('packages/tokens/src/contrast.ts')).toBe(false);
    expect(isAllowedPath('packages/tokens/src/css/a11y.css')).toBe(false);
    expect(isAllowedPath('packages/ui/src/button.css')).toBe(false);
  });

  it('allowed paths are exact roots of the tokens package: look-alikes, other packages and .. are rejected', () => {
    for (const path of ['packages/ui/src/dist/Button.css', 'packages/ui/src/test/Button.tsx', 'packages/ui/src/tokens/Button.tsx', 'packages/x/src/tokens/colors.css', 'packages/x/dist/out.css', 'packages/tokens/src/tokens/../../../ui/src/Button.css', 'packages/tokens/dist/../src/css/a11y.css', 'packages/tokens/src/tokens-extra/x.css', 'packages/tokens/distribution/x.css', 'packages/tokens/testing/x.css', 'packages/tokens/lint/fixtures-extra/x.css', 'packages/tokens/browser-fixture/x.css', '/packages/tokens/dist/x.css', 'C:/packages/tokens/dist/x.css', 'packages//tokens/dist/x.css']) {
      expect(isAllowedPath(path), path).toBe(false);
    }
    for (const path of ['./packages/tokens/dist/tokens.css', 'packages\\tokens\\src\\tokens\\x.json', 'packages/tokens/test/forced-colors.test.ts']) expect(isAllowedPath(path), path).toBe(true);
  });

  it('the generated css is full of literals, which is why dist is allowed', async () => {    // and the generated css is full of literals, which is why it is allowed
    const out = join(tempDir(), 'dist');
    await buildTokens({ srcDir: realSrcDir, outDir: out });
    expect(findLiteralColors(readFileSync(join(out, 'tokens.css'), 'utf8')).length).toBeGreaterThan(10);
  });

  it('lints a tree: finds a literal outside the allowed paths, skips the allowed ones, ignores other extensions', () => {
    const root = tempDir('lint-tree-');
    const write = (path: string, content: string): void => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    };
    write('packages/tokens/src/tokens/colors.css', '.a { color: #fff; }\n');
    write('packages/tokens/dist/out.css', '.a { color: #fff; }\n');
    write('packages/x/dist/out.css', '.a { color: #000; }\n');
    write('packages/x/src/bad.css', '.a {\n  color: #fff;\n}\n');
    write('packages/x/src/bad.tsx', 'export const a = { fill: "red" };\n');
    write('packages/x/src/ok.css', '.a { color: var(--c); }\n');
    write('packages/x/src/readme.md', 'color: #fff\n');
    write('packages/x/node_modules/y/index.css', '.a { color: #fff; }\n');
    expect(lintTree(root, ['packages'])).toEqual([
      { file: 'packages/x/dist/out.css', line: 1, match: '#000' },
      { file: 'packages/x/src/bad.css', line: 2, match: '#fff' },
      { file: 'packages/x/src/bad.tsx', line: 1, match: 'red' },
    ]);
    expect(lintTree(root, ['missing-dir'])).toEqual([]);
  });

  it('is wired into pnpm lint (scripts/lint.mjs), which the existing CI lint job runs', () => {
    const repo = join(here, '..', '..', '..');
    const lint = readFileSync(join(repo, 'scripts', 'lint.mjs'), 'utf8');
    expect(lint).toContain("from '../packages/tokens/lint/no-literal-color.mjs'");
    expect(lint).toMatch(/lintTree\(root, \['packages'\]\)[\s\S]*failed = true/);
    expect(readFileSync(join(repo, '.github', 'workflows', 'ci.yml'), 'utf8')).toMatch(/\n {2}lint:\n[\s\S]*?- run: pnpm lint\n/);
  });

  it('the project sources outside the allowed paths are clean', () => {
    const repo = join(here, '..', '..', '..');
    expect(lintTree(repo, ['packages'])).toEqual([]);
  });
});
