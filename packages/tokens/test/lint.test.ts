import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { buildTokens } from '../scripts/build.mjs';
import { findLiteralColors, isAllowedPath, lintTree, stripComments } from '../lint/no-literal-color.mjs';
import { cleanup, realSrcDir, tempDir } from './fixtures';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name: string): string => readFileSync(join(here, '..', 'lint', 'fixtures', name), 'utf8');
const lines = (source: string): number[] => findLiteralColors(source).map((f) => f.line);

afterAll(cleanup);

describe('literal-color lint', () => {
  it('flags hex, rgb, rgba, hsl, color-mix with literals and named colors outside tokens', () => {
    // flagged.css: one literal per line, lines 1 to 16 (line 7 and 12 are color-mix with literals)
    expect(lines(fixture('flagged.css'))).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    const matches = findLiteralColors(fixture('flagged.css')).map((f) => f.match);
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
    const css = findLiteralColors(fixture('flagged-syntax.css'));
    expect(css.map((f) => f.line)).toEqual([1, 3, 4, 5, 6, 7]);
    expect(css.map((f) => f.match)).toEqual(['RED', 'RED', 'RED', 'rgb(none none none)', 'Rgb(0 0 0)', 'color-mix(in srgb, var(--a, #fff), var(--b))']);
    const tsx = findLiteralColors(fixture('flagged-syntax.tsx'));
    expect(tsx.map((f) => f.line)).toEqual([1, 2, 3, 4, 5]);
    expect(tsx.map((f) => f.match)).toEqual(['RED', 'red', 'Tomato', 'navy', 'RED']);
  });

  it('does not flag URLs (url() and bare http(s) strings) or UI strings that mention a color property', () => {
    expect(findLiteralColors(fixture('allowed-syntax.css'))).toEqual([]);
    expect(findLiteralColors(fixture('allowed-syntax.tsx'))).toEqual([]);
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
    expect(stripComments(source)).toHaveLength(source.length);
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
