// Literal-color lint. Product code takes every color from a token (var(--token)) or from a system
// color; a color literal outside the token sources is a finding.
//
// RULE (documented, and exercised by test/lint.test.ts and lint/fixtures/):
//
// Comments are removed first (CSS and JS block comments, JS line comments, HTML comments), keeping the
// line numbers. Then three scans run over the rest:
//
//   1. Hex colors: #rgb, #rgba, #rrggbb, #rrggbbaa, anywhere in code or in a string. A hex-like token is
//      NOT a color when it is an id selector (#add { ... }), an anchor or url() fragment (href="#fee",
//      url(#bad)), a JS private member (this.#add, #add = 1, #add()), an HTML entity (&#123;), a
//      querySelector argument, or glued to a word. Known limit: a hex-like token in a prose string
//      ("see #123") is flagged; there is no way to tell it from a color without a parser.
//   2. Color functions: rgb(), rgba(), hsl(), hsla(), hwb(), lab(), lch(), oklab(), oklch() and color(<space>
//      ...) are literal unless the color channels are var() references or the relative form
//      `from var(--token) ...` (the alpha channel after `/` may be a literal). color-mix() is literal when
//      any of its colors is a literal (hex, color function or named color); a color-mix() made only of
//      var(--token), system colors, currentColor and transparent is allowed.
//   3. Named colors (red, tomato, rebeccapurple, ...). A bare word is ambiguous ("red" in an identifier, a
//      class name or a message is not a color), so a named color counts only where a color is being set:
//      in the value of a color-bearing property (color, *-color, background, background-image, border*,
//      outline, fill, stroke, box-shadow, text-shadow, text-decoration, column-rule, and custom properties),
//      written in CSS (`color: red`), in a style object (`{ fill: 'red' }`), or as an attribute
//      (`fill="red"`); and as an argument of color-mix(). Words inside var(...), url(...) and quoted
//      strings of a CSS value are ignored.
//
// ALLOWED: system colors (Canvas, CanvasText, Highlight, ButtonBorder, ...), currentColor, transparent,
// inherit and the other CSS-wide keywords, var(--token), and color-mix() of only those.
//
// lintTree() applies the rule to the CSS, TS, TSX and HTML files of the given directories.
//
// ALLOWED PATHS (isAllowedPath): the token sources (`src/tokens/`), the generated files (`dist/`), the
// fixtures of this lint (`lint/fixtures/`), tests (`test/`, `*.test.*`) which assert color values, and
// dependencies (`node_modules/`).

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';

/** Named colors of CSS Color 4 (lower case). `transparent` and `currentcolor` are keywords, not in the list. */
const namedColors = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood ' +
    'cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray ' +
    'darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
    'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue ' +
    'firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew ' +
    'hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
    'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray ' +
    'lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue ' +
    'mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred ' +
    'midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid ' +
    'palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple ' +
    'rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue ' +
    'slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white ' +
    'whitesmoke yellow yellowgreen'
  ).split(' '),
);

/** Properties whose value is a color or contains one. Names are compared in kebab case, lower case. */
const colorPropertyNames = new Set(['background', 'background-image', 'outline', 'fill', 'stroke', 'box-shadow', 'text-shadow', 'text-decoration', 'column-rule', 'border']);

/** @param {string} name kebab or camel case, as written */
function isColorProperty(name) {
  if (name.startsWith('--')) return true;
  const kebab = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).toLowerCase();
  return /(^|-)color$/.test(kebab) || colorPropertyNames.has(kebab) || /^border-(top|right|bottom|left|block|inline)(-(start|end))?$/.test(kebab);
}

/**
 * Replaces comments with spaces (newlines kept) so that offsets and line numbers do not change. Strings are
 * skipped, so a comment marker inside a string is not a comment. `//` right after `:` is a URL, not a comment.
 * @param {string} source
 */
export function stripComments(source) {
  let out = '';
  let i = 0;
  const blank = (/** @type {string} */ piece) => piece.replace(/[^\n]/g, ' ');
  while (i < source.length) {
    const c = source[i];
    const two = source.slice(i, i + 2);
    if (two === '/*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end < 0 ? source.length : end + 2;
      out += blank(source.slice(i, stop));
      i = stop;
    } else if (source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4);
      const stop = end < 0 ? source.length : end + 3;
      out += blank(source.slice(i, stop));
      i = stop;
    } else if (two === '//' && source[i - 1] !== ':') {
      const end = source.indexOf('\n', i);
      const stop = end < 0 ? source.length : end;
      out += blank(source.slice(i, stop));
      i = stop;
    } else if (c === '"' || c === "'" || c === '`') {
      // a string; ' and " end at the line break too (an unmatched apostrophe in HTML text must not swallow the file)
      let j = i + 1;
      while (j < source.length && source[j] !== c && (c === '`' || source[j] !== '\n')) j += source[j] === '\\' ? 2 : 1;
      const stop = Math.min(j + 1, source.length);
      out += source.slice(i, stop);
      i = stop;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

/** Index of the parenthesis that closes the one opened at `open`, or -1. @param {string} text @param {number} open */
function closing(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')' && --depth === 0) return i;
  }
  return -1;
}

/** `text` without its var(...) and url(...) calls. @param {string} text */
function withoutVarAndUrl(text) {
  let out = text;
  for (;;) {
    const match = /(?<![\w-])(?:var|url)\(/i.exec(out);
    if (!match) return out;
    const open = match.index + match[0].length - 1;
    const end = closing(out, open);
    out = out.slice(0, match.index) + ' ' + (end < 0 ? '' : out.slice(end + 1));
  }
}

const hexColor = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/;
const colorSpaces = 'srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020|xyz|xyz-d50|xyz-d65';
const colorFunctionSource = `(?<![\\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color(?=\\(\\s*(?:${colorSpaces})\\b))\\(`;

/** Whether `text` holds a literal color: hex, a color function with literal channels, or a named color. @param {string} text */
function hasLiteralColor(text) {
  // color functions first: one over a token (relative color) is not literal, and its words are not colors
  let rest = text;
  for (;;) {
    const match = new RegExp(colorFunctionSource, 'i').exec(rest);
    if (!match) break;
    const open = match.index + match[0].length - 1;
    const end = closing(rest, open);
    if (channelsAreLiteral(rest.slice(open + 1, end < 0 ? rest.length : end))) return true;
    rest = rest.slice(0, match.index) + ' '.repeat((end < 0 ? rest.length : end + 1) - match.index) + rest.slice(end < 0 ? rest.length : end + 1);
  }
  rest = withoutVarAndUrl(rest);
  if (hexColor.test(rest)) return true;
  for (const word of rest.matchAll(/(?<![\w.#-])[A-Za-z][A-Za-z-]*(?![\w-])/g)) if (namedColors.has(word[0].toLowerCase())) return true;
  return false;
}

/**
 * Whether the arguments of rgb()/hsl()-like function make a literal color: any numeric channel outside the
 * alpha (after `/`) and outside var(). `from var(--c) r g b` and var()-only channels are tokens.
 * @param {string} args
 */
function channelsAreLiteral(args) {
  const main = withoutVarAndUrl(args).split('/')[0] ?? '';
  // comma syntax: the fourth value is the alpha
  const parts = main.includes(',') ? main.split(',').slice(0, 3).join(',') : main;
  return /[#\d]/.test(parts.replace(/(?<![\w-])(?:from|r|g|b|h|s|l|w|a|c|alpha)(?![\w-])/gi, ''));
}

/**
 * Finds literal colors in a CSS, HTML, TS or TSX source. See the rule at the top of this file.
 * @param {string} source
 * @returns {{ line: number; match: string }[]} one finding per literal, in source order
 */
export function findLiteralColors(source) {
  const text = stripComments(source);
  /** @type {{ index: number; match: string }[]} */
  const found = [];
  /** @type {[number, number][]} ranges already reported or allowed as a whole (a function call, a value scanned) */
  const consumed = [];
  const inside = (/** @type {number} */ index) => consumed.some(([from, to]) => index >= from && index < to);

  // 1. color-mix(): literal when any color argument is literal; allowed otherwise. The whole call is consumed.
  for (const m of text.matchAll(/(?<![\w-])color-mix\(/gi)) {
    const open = m.index + m[0].length - 1;
    const end = closing(text, open);
    if (end < 0 || inside(m.index)) continue;
    consumed.push([m.index, end + 1]);
    const args = text.slice(open + 1, end).replace(/^\s*in\s+[\w-]+(\s+(?:shorter|longer|increasing|decreasing)\s+hue)?\s*,/i, '');
    if (hasLiteralColor(args)) found.push({ index: m.index, match: text.slice(m.index, end + 1) });
  }

  // 2. color functions: literal unless the color channels are tokens.
  for (const m of text.matchAll(new RegExp(colorFunctionSource, 'gi'))) {
    if (inside(m.index)) continue;
    const open = m.index + m[0].length - 1;
    const end = closing(text, open);
    if (end < 0) continue;
    consumed.push([m.index, end + 1]);
    if (channelsAreLiteral(text.slice(open + 1, end))) found.push({ index: m.index, match: text.slice(m.index, end + 1) });
  }

  // 3. hex colors.
  for (const m of text.matchAll(new RegExp(hexColor.source, 'g'))) {
    const index = m.index;
    if (inside(index)) continue;
    const before = text.slice(0, index);
    const after = text.slice(index + m[0].length);
    if (/[\w&.]$/.test(before)) continue; // glued to a word, an entity (&#123;) or a member access (this.#add)
    if (/(?:href\s*=\s*|url\(\s*)["']?$/i.test(before)) continue; // anchor or url() fragment
    if (/(?:querySelector(?:All)?|closest|matches)\(\s*["'`]$/.test(before)) continue; // an id selector in a string
    const quoted = /["'`]$/.test(before);
    if (!quoted && /^\s*(?:=(?![=>])|\()/.test(after)) continue; // JS private member: #add = 1, #add()
    if (!quoted) {
      const stop = /[{;}]/.exec(after);
      if (stop?.[0] === '{' && /^[\w\s.,:>+~[\]="'*#()-]*$/.test(after.slice(0, stop.index))) continue; // id selector
    }
    found.push({ index, match: m[0] });
  }

  // 4. named colors, only where a color is set: the value of a color-bearing property.
  for (const m of text.matchAll(/(?<![\w-])(--[\w-]+|[A-Za-z][\w-]*)\s*[:=](?![=>:])\s*/g)) {
    if (!isColorProperty(m[1] ?? '')) continue;
    const start = m.index + m[0].length;
    if (inside(m.index)) continue;
    let value;
    let valueStart = start;
    const quote = text[start];
    if (quote === '"' || quote === "'" || quote === '`') {
      const end = text.indexOf(quote, start + 1);
      valueStart = start + 1;
      value = text.slice(valueStart, end < 0 ? text.length : end);
    } else {
      const end = /[;}\n]/.exec(text.slice(start));
      value = text.slice(start, end ? start + end.index : text.length);
      // quoted strings of a CSS value are not colors (content, font names, urls)
      value = value.replace(/(["'`]).*?\1/g, (s) => ' '.repeat(s.length));
    }
    const clean = withoutVarAndUrlKeepingLength(value);
    for (const word of clean.matchAll(/(?<![\w.#-])[A-Za-z][A-Za-z-]*(?![\w(-])/g)) {
      const index = valueStart + word.index;
      if (namedColors.has(word[0].toLowerCase()) && !inside(index)) found.push({ index, match: word[0] });
    }
  }

  const lineStarts = [0];
  for (let i = 0; i < text.length; i += 1) if (text[i] === '\n') lineStarts.push(i + 1);
  const lineOf = (/** @type {number} */ index) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  const seen = new Set();
  return found
    .sort((a, b) => a.index - b.index)
    .filter((f) => !seen.has(f.index) && seen.add(f.index))
    .map((f) => ({ line: lineOf(f.index), match: f.match }));
}

/** Same as withoutVarAndUrl but replaces the calls with spaces so offsets stay valid. @param {string} text */
function withoutVarAndUrlKeepingLength(text) {
  let out = text;
  for (;;) {
    const match = /(?<![\w-])(?:var|url)\(/i.exec(out);
    if (!match) return out;
    const open = match.index + match[0].length - 1;
    const end = closing(out, open);
    const stop = end < 0 ? out.length : end + 1;
    out = out.slice(0, match.index) + ' '.repeat(stop - match.index) + out.slice(stop);
  }
}

/** Paths where literal colors are allowed (posix, relative to the repository root). @param {string} path */
export function isAllowedPath(path) {
  const p = path.replace(/\\/g, '/').replace(/^\.\//, '');
  return /(^|\/)node_modules\//.test(p) || /(^|\/)dist\//.test(p) || /(^|\/)src\/tokens\//.test(p) || /(^|\/)lint\/fixtures\//.test(p) || /(^|\/)test\//.test(p) || /\.test\.[cm]?[jt]sx?$/.test(p);
}

export const lintedExtensions = ['.css', '.ts', '.tsx', '.html'];

/**
 * Lints every CSS, TS, TSX and HTML file under `dirs` (relative to `root`), skipping the allowed paths.
 * @param {string} root
 * @param {string[]} dirs
 * @returns {{ file: string; line: number; match: string }[]} findings, sorted by file (posix, relative to root) and line
 */
export function lintTree(root, dirs) {
  /** @type {{ file: string; line: number; match: string }[]} */
  const findings = [];
  /** @param {string} relative */
  const walk = (relative) => {
    const full = join(root, relative);
    if (!existsSync(full)) return;
    for (const entry of readdirSync(full, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const child = posix.join(relative.replace(/\\/g, '/'), entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== '.git') walk(child);
      } else if (lintedExtensions.some((ext) => entry.name.endsWith(ext)) && !entry.name.endsWith('.d.ts') && !isAllowedPath(child)) {
        for (const { line, match } of findLiteralColors(readFileSync(join(root, child), 'utf8'))) findings.push({ file: child, line, match });
      }
    }
  };
  for (const dir of dirs) walk(dir);
  return findings;
}
