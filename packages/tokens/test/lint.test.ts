import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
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

  describe('round 3: ordinary code', () => {
    const found = (source: string, kind?: 'css' | 'html' | 'tsx') => findLiteralColors(source, kind).map((f) => `${f.line}:${f.match}`);

    it('inline CSS recovers like a browser: a bad declaration does not hide the valid ones', () => {
      expect(found('<p style="color:red; bogus; padding:0">x</p>', 'html')).toEqual(['1:red']);
      expect(found('export const a = <p style="color:red; bogus; padding:0" />;', 'tsx')).toEqual(['1:red']);
      expect(found("el.style.cssText = 'padding:0; bogus; background: #fff';", 'tsx')).toEqual(['1:#fff']);
      expect(found('<p style="bogus; color: tomato">x</p>', 'html')).toEqual(['1:tomato']);
    });

    it('template literals: static branches, mixin interpolations, untagged stylesheets and multiline source lines', () => {
      expect(found("export const a = css`color: ${ok ? 'red' : 'blue'};`;", 'tsx')).toEqual(['1:red', '1:blue']);
      expect(found('export const a = css`\n  ${mixin}\n  color: red;\n`;', 'tsx')).toEqual(['3:red']);
      expect(found("styleEl.textContent = '.a { color: red; }';", 'tsx')).toEqual(['1:red']);
      expect(found("const sheet = new CSSStyleSheet();\nsheet.replaceSync('.a { COLOR: #fff }');", 'tsx')).toEqual(['2:#fff']);
      expect(found("style.innerHTML = `.a { background: rgb(0 0 0); }`;", 'tsx')).toEqual(['1:rgb(0 0 0)']);
      expect(found("export const a = css`\n  ${[\n    'x',\n    'y',\n  ].join('')}\n  color: red;\n`;", 'tsx')).toEqual(['6:red']);
    });

    it('custom properties and CSSOM: --x in style objects, setProperty, cssText in any case', () => {
      expect(found("export const a = { '--accent': 'red' };", 'tsx')).toEqual(['1:red']);
      expect(found("export const a = <p style={{ ['--accent']: '#fff' }} />;", 'tsx')).toEqual(['1:#fff']);
      expect(found("el.style.setProperty('--accent', 'red');", 'tsx')).toEqual(['1:red']);
      expect(found("el.style.cssText = 'COLOR: RED';", 'tsx')).toEqual(['1:RED']);
      expect(found("el.style['css-text'] = 'color: red';", 'tsx')).toEqual(['1:red']);
      expect(found("el.style.CSSTEXT = 'color: red';", 'tsx')).toEqual(['1:red']);
      expect(found("export const a = { '--gap': '4px', '--accent': 'var(--x)' };", 'tsx')).toEqual([]);
    });

    it('known non-color contexts are not read: href/src/srcSet/action/poster, selectors, ids, URLs and data URIs', () => {
      const source = [
        'export const a = <a href="#abcdef" />;',
        'export const b = <img src="#abcdef" srcSet="color: red" poster="#abcdef" />;',
        'export const c = <form action="#abcdef" />;',
        "export const d = [document.querySelector('#abcdef'), document.querySelectorAll('#abcdef'), el.matches('#abcdef'), el.closest('#abcdef'), document.getElementById('#abcdef')];",
        "export const e = new URL('#abcdef', base);",
        "export const f = 'data:image/svg+xml;utf8,<svg fill=\"red\" stroke=\"#abcdef\"/>';",
        "export const g = 'see data:image/png;base64,AAA=#abcdef';",
        'export const h = <a href={`#abcdef`} />;',
      ].join('\n');
      expect(found(source, 'tsx')).toEqual([]);
    });

    it('relative color with ONLY literal output channels paints a fixed color; reference channels are fine', () => {
      for (const fn of ['rgb(from var(--brand) 255 0 0)', 'hsl(from var(--b) 10 20% 30%)', 'hwb(from var(--b) 10 20% 30%)', 'lab(from var(--b) 50 10 10)', 'lch(from var(--b) 50 10 10)', 'oklab(from var(--b) 0.5 0.1 0.1)', 'oklch(from var(--b) 0.5 0.1 20)', 'color(from var(--b) srgb 1 0 0)', 'rgb(from var(--brand) none none none)']) {
        expect(found(`.a { color: ${fn}; }`, 'css'), fn).toEqual([`1:${fn}`]);
      }
      for (const fn of ['rgb(from var(--brand) r g b)', 'rgb(from var(--brand) r g 0)', 'hsl(from var(--b) h s calc(l * 0.5))', 'color(from var(--b) srgb r g b)', 'rgb(from var(--brand) r g b / 50%)', 'lab(from var(--b) l a b)']) {
        expect(found(`.a { color: ${fn}; }`, 'css'), fn).toEqual([]);
      }
    });

    it('one-argument API: a JSX snippet is TSX, plain markup and <style> stay HTML', () => {
      expect(found("<svg fill={'red'} />")).toEqual(['1:red']);
      expect(found("<p style={{ color: '#fff' }}>x</p>")).toEqual(['1:#fff']);
      expect(found('<p style="color:#fff">x</p>')).toEqual(['1:#fff']);
      expect(found('<style>.a { color: red }</style>')).toEqual(['1:red']);
      expect(found('<div>\n  <svg fill={cond ? "red" : "blue"} />\n</div>')).toEqual(['2:red', '2:blue']);
      expect(found('<p>Alert color: red {x}</p>')).toEqual([]);
    });

    it('paths are compared as path components, not as a rewritten string', () => {
      // on POSIX a backslash is an ordinary character of a file name
      expect(isAllowedPath('packages/tokens/src/tokens\\button.css', { windows: false })).toBe(false);
      expect(isAllowedPath(['packages', 'tokens', 'src', 'tokens\\button.css'])).toBe(false);
      expect(isAllowedPath(['packages', 'tokens', 'src', 'tokens', 'x.css'])).toBe(true);
      // on Windows it is a separator
      expect(isAllowedPath('packages\\tokens\\src\\tokens\\x.css', { windows: true })).toBe(true);
      expect(isAllowedPath('packages\\tokens\\src\\tokens\\..\\..\\..\\ui\\x.css', { windows: true })).toBe(false);
      expect(isAllowedPath('packages/tokens/dist/x.css', { windows: false })).toBe(true);
      // the walker passes segments, so a real file named `tokens\\button.css` (POSIX) is linted on every platform
      const root = tempDir('lint-paths-');
      mkdirSync(join(root, 'packages', 'tokens', 'src'), { recursive: true });
      if (process.platform === 'win32') return; // Windows cannot create a file name with a backslash
      writeFileSync(join(root, 'packages', 'tokens', 'src', 'tokens\\button.css'), '.a { color: red; }\n');
      expect(lintTree(root, ['packages']).map((f) => f.match)).toEqual(['red']);
    });
  });

  describe('round 4: real-component code', () => {
    const found = (source: string, kind: 'css' | 'html' | 'tsx' = 'tsx') => findLiteralColors(source, kind).map((f) => `${f.line}:${f.match}`);

    it('a stylesheet is decided by the construct, not by a name: bound CSSStyleSheet / style element, or a parseable stylesheet with a color declaration', () => {
      // not stylesheets, whatever the identifier says
      expect(found("export const a = stylesheetUrl.replace('.css', '.min.css');")).toEqual([]);
      expect(found("styleLabel.textContent = 'Compact mode';")).toEqual([]);
      expect(found("const sheet = 'x'; sheet.replace('a', 'b'); const css = 'y'; css.replace('.css', '');")).toEqual([]);
      expect(found("label.textContent = '.a { margin: 0 }';")).toEqual([]);
      expect(found("label.textContent = 'Color: Red is great';")).toEqual([]);
      // stylesheets by construct
      expect(found("const theme = new CSSStyleSheet();\ntheme.replaceSync('.card { color: red }');")).toEqual(['2:red']);
      expect(found("new CSSStyleSheet().replaceSync('.card { color: red }');")).toEqual(['1:red']);
      expect(found("let t = new CSSStyleSheet({ media: 'print' });\nt.replace('.card { background: #fff }');")).toEqual(['2:#fff']);
      expect(found("const el = document.createElement('style');\nel.textContent = '.a { color: #fff }';")).toEqual(['2:#fff']);
      expect(found("document.head.querySelector('style').textContent = '.a { color: red }';")).toEqual(['1:red']);
      expect(found("const el = document.createElement('style');\nel.textContent = 'not css {';")[0]).toMatch(/^1:unparsable css|^2:unparsable css/);
      // a parseable stylesheet with a color declaration is read even when the receiver is unknown
      expect(found("label.textContent = '.a { color: red }';")).toEqual(['1:red']);
      expect(found("sheet.innerHTML = `.a { background: rgb(0 0 0); }`;")).toEqual(['1:rgb(0 0 0)']);
    });

    it('a data URI is masked only as the url() value: the rest of the declarations is still read', () => {
      expect(found("const s = 'background: url(data:image/png;base64,AAAA); color: red';")).toEqual(['1:red']);
      expect(found("const s = 'background: url(data:image/png;base64,AA==#abc); color: tomato';")).toEqual(['1:tomato']);
      expect(found("const s = 'data:image/svg+xml;utf8,<svg fill=\"red\"/>';")).toEqual([]);
      expect(found("const s = 'see data:image/png;base64,AAA=#abcdef';")).toEqual([]);
    });

    it('a native color input is checked: value and defaultValue when type is the static string color', () => {
      expect(found('export const a = <input type="color" value="#ff0000" />;')).toEqual(['1:#ff0000']);
      expect(found('export const a = <input type="color" defaultValue="#00ff00" />;')).toEqual(['1:#00ff00']);
      expect(found("export const a = <input type={'color'} value={'#ff0000'} />;")).toEqual(['1:#ff0000']);
      expect(found('<input type="color" value="#ff0000">', 'html')).toEqual(['1:#ff0000']);
      expect(found('export const a = <input type="text" value="#ff0000" />;')).toEqual([]);
      expect(found('export const a = <input value="#ff0000" />;')).toEqual([]);
      expect(found('export const a = <input type="color" value={c} />;')).toEqual([]);
      expect(found('<input type="text" value="#ff0000">', 'html')).toEqual([]);
      expect(found('export const a = <a href="#abcdef" src="#abcdef" srcSet="#abcdef" action="#abcdef" poster="#abcdef" />;')).toEqual([]);
    });

    it('template interpolations: literal returns of arrow functions, static numbers and strings; opaque otherwise', () => {
      expect(found("export const B = styled.button`\n  color: ${(p) => (p.active ? 'red' : 'blue')};\n`;")).toEqual(['2:red', '2:blue']);
      expect(found("export const B = styled.button`\n  color: ${(p) => { if (p.a) return 'tomato'; return 'navy'; }};\n`;")).toEqual(['2:tomato', '2:navy']);
      expect(found('export const c = css`color: rgb(${255} ${0} ${0});`;')).toEqual(['1:rgb(255 0 0)']);
      expect(found('export const c = css`color: rgb(${r} ${g} ${b});`;')).toEqual([]);
      expect(found('export const c = css`color: ${(p) => p.color};`;')).toEqual([]);
    });

    it('Lit html and svg tagged templates are read as markup, with static interpolations; other functions called html are not', () => {
      expect(found("export const t = html`<svg><path fill='red' /></svg>`;")).toEqual(['1:red']);
      expect(found('export const t = svg`<path stroke="#fff" stop-color="tomato" flood-color="navy" />`;')).toEqual(['1:#fff', '1:tomato', '1:navy']);
      expect(found('export const t = html`<p style="color:red">x</p><style>.a { color: #fff }</style>`;')).toEqual(['1:red', '1:#fff']);
      expect(found("export const t = html`<input type='color' value='#ff0000'>`;")).toEqual(['1:#ff0000']);
      expect(found("export const t = html`<path fill=${'red'} />`;")).toEqual(['1:red']);
      expect(found('export const t = html`<path fill=${c} />`;')).toEqual([]);
      expect(found("export const t = html`<path fill='currentColor' title='fill: red' />`;")).toEqual([]);
      expect(found('export const t = html`<p>Alert color: red</p>`;')).toEqual([]);
      expect(found("export const t = html('<path fill=\"red\" />');")).toEqual([]);
    });

    it('the source line is right when literal text has Unicode escapes (offsets are raw source offsets)', () => {
      expect(found("export const a = css`content: '\\u00e9\\u00e8\\u00e9';\n  color: red;\n`;")).toEqual(['2:red']);
      expect(found("export const a = css`content: '\\u{1F600}\\x41';\n  color: red;\n`;")).toEqual(['2:red']);
      expect(found("export const a = css`content: ${'x'}\\u00e9\\u00e8\\u00e9;\n  color: red;\n`;")).toEqual(['2:red']);
    });
  });

  describe('final review: scopes, selectors, intrinsic input, Lit bindings', () => {
    const found = (source: string, kind: 'css' | 'html' | 'tsx' = 'tsx') => findLiteralColors(source, kind).map((f) => `${f.line}:${f.match}`);

    it('a parameter or variable typed CSSStyleSheet is a stylesheet receiver in its scope', () => {
      expect(found("function paint(sheet: CSSStyleSheet) { sheet.replaceSync('.badge { color: red }'); }")).toEqual(['1:red']);
      expect(found("function paint(sheet: CSSStyleSheet | null) { sheet?.replaceSync('.badge { color: #fff }'); }")).toEqual(['1:#fff']);
      expect(found("let s: CSSStyleSheet | undefined;\ns?.replace('.a { background: tomato }');")).toEqual(['2:tomato']);
      expect(found("function f(sheet: string) { return sheet.replace('.css', '.min.css'); }")).toEqual([]);
      expect(found("function f(sheet: CSSStyleSheet) { sheet.replaceSync('not css {'); }")[0]).toMatch(/unparsable css/);
    });

    it('bindings are resolved in the lexical scope of the use: a parameter or inner declaration shadows', () => {
      const source = [
        "function a() { const el = document.createElement('style'); el.textContent = '.a { color: red }'; }",
        "function b(el: HTMLElement) { el.textContent = 'Compact mode'; }",
        "function c() { const el = document.createElement('style'); { const el = other(); el.textContent = 'Compact mode'; } }",
        "function d() { const sheet = new CSSStyleSheet(); } function e(sheet: Foo) { sheet.replaceSync('not css {'); }",
      ].join('\n');
      expect(found(source)).toEqual(['1:red']);
    });

    it('only the exact style type selector (with attribute, class or id parts) names a style element', () => {
      for (const selector of ["style-picker", "style + button", "style > b", "style button", "styles", "my-style"]) {
        expect(found(`const el = document.querySelector('${selector}');\nel.textContent = 'Compact mode';`), selector).toEqual([]);
        expect(found(`const el = document.querySelector('${selector}');\nel.textContent = 'not css {';`), selector).toEqual([]);
      }
      for (const selector of ['style', 'style#theme', 'style.a', 'style[data-x]', "STYLE"]) {
        expect(found(`const el = document.querySelector('${selector}');\nel.textContent = 'not css {';`)[0], selector).toMatch(/unparsable css/);
      }
    });

    it('"unparsable css" is a finding only where the construct is definitive', () => {
      expect(found("unknown.textContent = 'not css {';")).toEqual([]);
      expect(found("function f(el) { el.textContent = 'a { b'; }")).toEqual([]);
      expect(found("const t = css`a { b`;")).toEqual([]);
      expect(found("export const a = <p style='color: ; {' />;")).toEqual([]);
      expect(found("const e = document.createElement('style'); e.innerHTML = 'a { b';")[0]).toMatch(/unparsable css/);
      expect(found('<style>.a { color: red;</style>', 'html')[0]).toMatch(/unparsable css/);
      expect(found('.a { color: red;', 'css')[0]).toMatch(/unparsable css/);
    });

    it('the native color input rule applies only to the intrinsic lowercase input element', () => {
      expect(found("export const a = <FacetOption type='color' value='#ff0000' />;")).toEqual([]);
      expect(found("export const a = <Input type='color' defaultValue='#ff0000' />;")).toEqual([]);
      expect(found("export const a = <input type='color' value='#ff0000' />;")).toEqual(['1:#ff0000']);
      expect(found("export const t = html`<facet-option type='color' value='#ff0000'></facet-option>`;")).toEqual([]);
      expect(found("export const t = html`<input type='color' value='#ff0000'>`;")).toEqual(['1:#ff0000']);
      expect(found('<facet-option type="color" value="#ff0000"></facet-option>', 'html')).toEqual([]);
    });

    it('a Lit attribute binding keeps its attribute context: href/src/srcset/action/poster values are not colors; fill and friends are', () => {
      expect(found("export const t = html`<a href=${'#abcdef'}>Go</a>`;")).toEqual([]);
      expect(found("export const t = html`<img src=${'#abcdef'} srcset=${'#abcdef'} poster=${'#abcdef'} />`;")).toEqual([]);
      expect(found("export const t = html`<form action=${'#abcdef'}></form>`;")).toEqual([]);
      expect(found("export const t = html`<a href='#abcdef'>Go</a>`;")).toEqual([]);
      expect(found("export const t = html`<path fill=${'#abcdef'} />`;")).toEqual(['1:#abcdef']);
      expect(found("export const t = svg`<stop stop-color=${'tomato'} />`;")).toEqual(['1:tomato']);
      expect(found("export const t = html`<p style=${'color: red'}>x</p>`;")).toEqual(['1:red']);
    });
  });

  describe('integration review: every binding pattern shadows, directives keep the attribute context, exact type value', () => {
    const found = (source: string, kind: 'css' | 'html' | 'tsx' = 'tsx') => findLiteralColors(source, kind).map((f) => `${f.line}:${f.match}`);
    const outer = "const el = document.createElement('style');\n";

    it('for-of, for-in, destructured parameters, variable patterns and catch clauses shadow an outer style element', () => {
      const shadowed = [
        'for (const el of items) { el.textContent = "Compact mode"; }',
        'for (const el in items) { el.textContent = "Compact mode"; }',
        'function f({ el }) { el.textContent = "Compact mode"; }',
        'function f({ a: { el } }: Props) { el.textContent = "Compact mode"; }',
        'const g = ([first, el]) => { el.textContent = "Compact mode"; };',
        'function f(props) { const { el } = props; el.textContent = "Compact mode"; }',
        'function f(props) { const [el] = props; el.textContent = "Compact mode"; }',
        'try { run(); } catch (el) { el.textContent = "Compact mode"; }',
        'function f({ el = fallback }) { el.textContent = "Compact mode"; }',
      ];
      for (const body of shadowed) expect(found(`${outer}${body}`), body).toEqual([]);
      // the outer real style element still errors on invalid CSS, and an unrelated pattern does not hide it
      expect(found(`${outer}function f({ other }) { other.textContent = 'x'; }\nel.textContent = 'a { b';`)[0]).toMatch(/^3:unparsable css/);
      expect(found(`${outer}for (const item of items) { el.textContent = 'a { b'; }`)[0]).toMatch(/^2:unparsable css/);
    });

    it('a replace/replaceSync argument that cannot be CSS (no { and no :) is never a finding, even on a union with string', () => {
      expect(found("function f(s: CSSStyleSheet | string) { return s.replace('.css', '.min.css'); }")).toEqual([]);
      expect(found("function f(s: CSSStyleSheet | string) { s.replace('.a { color: red }'); }")).toEqual(['1:red']);
      expect(found("function f(s: CSSStyleSheet) { s.replaceSync('not css {'); }")[0]).toMatch(/unparsable css/);
    });

    it('a directive call around a binding value inherits the attribute context', () => {
      expect(found("export const t = html`<a href=${ifDefined(url ?? '#abcdef')}>Go</a>`;")).toEqual([]);
      expect(found("export const t = html`<img src=${ifDefined('#abcdef')} srcset=${live('#abcdef')} />`;")).toEqual([]);
      expect(found("export const t = html`<form action=${guard([a], () => '#abcdef')}></form>`;")).toEqual([]);
      expect(found("export const t = html`<path fill=${ifDefined(c ?? '#abcdef')} />`;")).toEqual(['1:#abcdef']);
      expect(found("export const t = html`<path fill=${when(a, () => 'red', () => 'blue')} />`;")).toEqual(['1:red', '1:blue']);
      expect(found("export const t = html`<path fill=${ifDefined(c)} />`;")).toEqual([]);
    });

    it('the type value is not trimmed: only color (any ASCII case) makes a native color input', () => {
      expect(found('export const a = <input type=" color " value="#ff0000" />;')).toEqual([]);
      expect(found('export const a = <input type="COLOR" value="#ff0000" />;')).toEqual(['1:#ff0000']);
      expect(found('<input type=" color " value="#ff0000">', 'html')).toEqual([]);
      expect(found('<input type="Color" value="#ff0000">', 'html')).toEqual(['1:#ff0000']);
    });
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

    // what the lint reports for each inserted literal (a relative color reports its literal operand)
    const reported = (literal: string): string => (literal === 'rgb(from red r g b)' ? 'red' : literal === 'rgb(from var(--c, navy) r g b)' ? 'navy' : literal);

    it('a literal color inserted in any style context among allowed constructs is flagged, as that literal, on its line', () => {
      const next = rng(20261227);
      const at = <T>(list: T[]): T => list[Math.floor(next() * list.length)]!;
      const check = (kind: 'css' | 'tsx' | 'html', parts: string[], contextIndex: number, color: string) => {
        const source = parts.join('\n');
        const before = parts.slice(0, contextIndex).join('\n').length + (contextIndex > 0 ? 1 : 0);
        const line = source.slice(0, before + parts[contextIndex]!.indexOf(color)).split('\n').length;
        const hits = findLiteralColors(source, kind);
        expect(hits.some((f) => f.line === line && f.match === reported(color)), `${kind} line ${line} ${color}: ${JSON.stringify(hits)}\n${source}`).toBe(true);
      };
      for (let round = 0; round < 120; round += 1) {
        const color = at(literals);
        check('css', [at(goodCss), cssContexts[round % cssContexts.length]!(color), at(goodCss)], 1, color);
        check('tsx', [at(goodTsx), tsxContexts[round % tsxContexts.length]!(color), at(goodTsx)], 1, color);
        check('html', [htmlContexts[round % htmlContexts.length]!(color)], 0, color);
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
    for (const path of ['./packages/tokens/dist/tokens.css', 'packages/tokens/test/forced-colors.test.ts']) expect(isAllowedPath(path), path).toBe(true);
    // a backslash is a separator only in the Windows reading (explicit here), never in the POSIX one
    expect(isAllowedPath('packages\\tokens\\src\\tokens\\x.json', { windows: true })).toBe(true);
    expect(isAllowedPath('packages\\tokens\\src\\tokens\\x.json', { windows: false })).toBe(false);
    // and the default follows the platform
    expect(isAllowedPath('packages\\tokens\\src\\tokens\\x.json')).toBe(sep === '\\');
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
