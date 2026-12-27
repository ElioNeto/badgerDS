// Literal-color lint. Product code takes every color from a token (var(--token)) or from a system
// color; a color literal outside the token sources is a finding.
//
// THREAT MODEL. This lint catches ACCIDENTAL literal colors in product source of a single-maintainer project. It
// is not a defence against deliberate obfuscation.
//
// KNOWN LIMITS (parked on purpose, outside that threat model; the CSS and TS paths real components use are covered):
//   - HTML attribute character references are not decoded (`fill=&#x72;ed`, `color:&#35;abc`), and HTML text
//     elements are not modelled (markup inside a textarea is read as markup).
//   - CSS escapes inside an unquoted url( ... ) (`url(icon\(small.svg) red`) can end the URL early; a hash
//     written with a CSS escape (`#\61bc`) is not read as a hex color.
//   - A free-standing prose string that starts with a lower-case `color: red` is read as a declaration; a
//     free-standing `'#add'` (3 or 4 hex digits) or bare named-color string is not read, because it is ambiguous
//     without a style context.
//   - Colors built at run time (string concatenation, values from variables) are not seen. Template
//     interpolations are read when static (a string or number literal, the branches of a conditional, the
//     literal returns of an arrow function); anything else is an opaque placeholder.
//   - A stylesheet or style element is recognized by CONSTRUCT or TYPE, never by an identifier name, in the SAME FILE
//     only: `const x = new CSSStyleSheet()`, `const e = document.createElement('style')`, `...querySelector('style')`
//     (exactly the `style` type selector), and a parameter or variable ANNOTATED `CSSStyleSheet` or
//     `HTMLStyleElement` (also in a union such as `CSSStyleSheet | null`), resolved in the lexical scope of the use.
//     One that arrives through an import, a reassignment, a property or an un-annotated parameter is not known.
//     `.textContent/.innerHTML/.innerText = ...` is a strict stylesheet only on a known style element; on any other
//     receiver it is read only when the text parses as CSS with a rule and a color declaration (never a parse error
//     for prose). `replace/replaceSync` are read only when the argument can be CSS (it has a `{` or a `:`).
//   - A `CSSStyleSheet | string` parameter narrowed by `typeof` to string still counts as a stylesheet in the narrowed
//     branch (no flow analysis): `s.replace('.css', '.min.css')` is safe (no `{` or `:`), but a string argument that
//     looks like CSS would be read. Workaround: annotate the narrowed variable (`const name: string = s`).
//   - Markup in `html`/`svg` tagged templates is read with the tolerant HTML reader (attribute bindings such as
//     `.fill=${x}` are opaque); a function named html that is called, not used as a tag, is not read.
//   - A native color input is recognized by a static `type` equal to `color` (any ASCII case, no trimming: `" color "`
//     is not) on the intrinsic lowercase `input` element only.
//   - Receivers are resolved in the lexical scope of the use: parameters (also destructured), variables (also
//     destructured), `for (const x of/in/;;)` and `catch (x)` bindings, nearest wins, so a closer binding shadows an
//     outer style element even when its type is unknown. "unparsable css" is a finding only where the construct is
//     definitive: a whole .css file, a `<style>` block, `replaceSync`/`replace` on a resolved CSSStyleSheet and
//     `textContent`/`innerHTML`/`innerText` of a resolved style element. Everywhere else a parse failure is silent,
//     and invalid inline declarations are dropped like a browser.
//   - A directive or helper around a Lit binding value (`ifDefined(url ?? '#abc')`, `when(a, () => 'red', ...)`) is
//     transparent: the literals among its arguments are read in the context of the attribute they are bound to.
//   - Template reconstruction (Lit html/svg, css): static interpolations are spliced into the text, so binding data
//     that looks like markup or CSS syntax (`aria-label=${'Score > target'}` followed by `fill='red'`, or
//     `<code>${'<path fill=...>'}</code>`) can be misread as syntax. Parked: a known limit of the reconstruction.
//   - In templates with Unicode escapes, CRLF line endings are not normalized in the offset map: only the reported
//     line can be off, never the result.
//   - BEST EFFORT: findings are a guard against accidental hard-coded colors, not a proof. The F2 phase must run
//     this lint over the first real components and fix the misses found there.
//
// This is a PARSER-based rule, not a pattern scan. Three real parsers read the sources:
//
//   CSS   postcss builds the stylesheet (rules, at-rules, declarations, comments) and a small CSS value
//         tokenizer in this file reads each declaration value to its syntactic end (across lines), decodes CSS
//         escapes (`\72 ed` is red), and builds the function tree. Property names are case-insensitive.
//   TS/TSX  the TypeScript compiler API (ts.createSourceFile) gives the syntax tree: string, template
//         (no-substitution, with static interpolations, tagged or not) and JSX nodes are analyzed in their
//         syntax context. Comments, JSX text, identifiers and private names are never strings, so they are
//         never read as colors.
//   HTML  a tolerant tag tokenizer (quoted attribute values, so `title="x > y"` does not end the tag) hands
//         `<style>` blocks, style attributes and presentation attributes to the CSS reader and `<script>`
//         blocks to the TypeScript reader. Text content is prose and is not read.
//
// WHAT IS A LITERAL COLOR
//   - a hex color (#rgb, #rgba, #rrggbb, #rrggbbaa) in a declaration value;
//   - a color function with literal channels: rgb(), rgba(), hsl(), hsla(), hwb(), lab(), lch(), oklab(),
//     oklch(), color(<space> ...); the keyword `none` is a literal channel (rgb(none none none));
//   - color-mix() when any of its colors is literal (reported once, for the whole call);
//   - a named color (red, tomato, rebeccapurple...), in any case, written with CSS escapes or not, in the
//     value of a color-bearing property (color, *-color, background*, border*, outline, fill, stroke,
//     box-shadow, text-shadow, text-decoration, column-rule), in ANY custom property (`--x: red`), in
//     `@property ... initial-value`, and inside gradients, light-dark(), drop-shadow() and color-mix().
//   - relative color syntax is read through: the operand of `from` is examined (`rgb(from red r g b)` and
//     `rgb(from var(--c, red) r g b)` are findings; `rgb(from var(--token) r g b)` is not), and so is the
//     fallback of every var(--token, fallback).
// ALLOWED: system colors (Canvas, CanvasText, Highlight, ButtonBorder, ...), currentColor, transparent,
// inherit and the other CSS-wide keywords, var(--token) and color-mix()/relative colors made only of those.
// url() and data: URIs are never read.
//
// WHERE, IN TS/TSX (style context only)
//   - JSX attributes: `style` (object, string or template) and presentation attributes (fill, stroke, color,
//     bgcolor and every *-color / *Color: stop-color, stopColor, floodColor, lightingColor, ...);
//     `<svg {...{ ['fill']: 'red' }} />` (spread of an object literal, static or computed-string keys);
//   - object literal properties whose key (identifier, quoted, or computed string) is a color property;
//   - CSS template literals: tagged css`...`, styled.x`...`, keyframes`...`, createGlobalStyle`...`;
//   - assignments and calls that set style: el.style.color = ..., el.style.cssText = ..., setAttribute('fill', ...),
//     style.setProperty('color', ...);
//   - a free-standing string or template that is declaration-shaped (starts with a lower-case `prop:`, such
//     as `color: ${'red'}`), and a free-standing string that is ENTIRELY a literal color (6 or 8 digit hex, a
//     color function). Static interpolations (`${'red'}`) are expanded; others read as an unknown word.
//   An ordinary prose string ("Color: Red", "Alert color: red") is not a style context and is not read. Known
//   limits, stated on purpose: a free-standing prose string that starts with a lower-case `color: red` is read
//   as a declaration; a free-standing string that is only a 3 or 4 digit hex (`'#add'`, usually an id selector) or only a
//   named color (`'red'`) is not read, since it is ambiguous without a style context.
//
// ALLOWED PATHS (isAllowedPath): exact roots of the tokens package only: `packages/tokens/src/tokens/`, the
// generated `packages/tokens/dist/`, this lint's own `packages/tokens/lint/fixtures/` and the package tests
// `packages/tokens/test/`. Look-alikes in other packages and any path with `..` are not allowed.
// (node_modules is never walked.) lintTree() applies the rule to the .css, .ts, .tsx and .html files of the
// given directories; a CSS file that postcss cannot parse is itself a finding (the lint fails closed).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import postcss from 'postcss';
import ts from 'typescript';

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

const colorSpaceNames = new Set(['srgb', 'srgb-linear', 'display-p3', 'a98-rgb', 'prophoto-rgb', 'rec2020', 'xyz', 'xyz-d50', 'xyz-d65']);
const colorFunctions = new Set(['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch', 'color']);
/** Functions whose arguments are colors wherever they are written. */
const colorArgumentFunctions = /gradient$|^(?:light-dark|drop-shadow|color-contrast)$/;
const colorPropertyNames = new Set(['background', 'background-image', 'outline', 'fill', 'stroke', 'box-shadow', 'text-shadow', 'text-decoration', 'text-emphasis', 'column-rule', 'border', 'override-colors']);

/** CSS property name, as the stylesheet reads it: escapes decoded, lower case (custom properties keep their case). @param {string} name */
function cssProperty(name) {
  const decoded = decodeCss(name);
  return decoded.startsWith('--') ? decoded : decoded.toLowerCase();
}

/** JS style key (camelCase, kebab, or quoted) to a CSS property name. @param {string} name */
function jsProperty(name) {
  if (name.startsWith('--')) return name;
  return (/[a-z]/.test(name) ? name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`) : name).toLowerCase();
}

/** Whether a (normalized) property takes a color as its value. @param {string} property */
function isColorProperty(property) {
  return /(^|-)color$/.test(property) || colorPropertyNames.has(property) || /^border-(top|right|bottom|left|block|inline)(-(start|end))?$/.test(property);
}

/** Presentation attributes (HTML/SVG/JSX) that take a color; `property` is normalized. @param {string} property */
function isPresentationAttribute(property) {
  return /(^|-)color$/.test(property) || property === 'fill' || property === 'stroke' || property === 'bgcolor';
}

/** @param {string} text */
export function decodeCss(text) {
  return text.replace(/\\([0-9a-fA-F]{1,6})[ \t\n\r\f]?|\\([^\n])/g, (_, hex, char) => {
    if (char !== undefined) return char;
    const code = parseInt(hex, 16);
    return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? '�' : String.fromCodePoint(code);
  });
}

// ---------------------------------------------------------------------------------------------------------
// CSS value reader

/** @typedef {{ type: string; text: string; start: number; end: number; name?: string; args?: Node[] }} Node */

/**
 * Tokenizes a declaration value and builds its function tree. Comments are skipped, url() is consumed whole
 * (and ignored), strings are leaves, escapes are decoded in names. Offsets are into `raw`.
 * @param {string} raw
 * @returns {Node[]}
 */
function parseValue(raw) {
  const n = raw.length;
  /** @type {Node} */
  const root = { type: 'root', text: '', start: 0, end: n, args: [] };
  /** @type {Node[]} */
  const stack = [root];
  const top = () => /** @type {Node[]} */ (stack[stack.length - 1]?.args);
  const skipEscape = (/** @type {number} */ at) => {
    let j = at + 1;
    if (j < n && /[0-9a-fA-F]/.test(raw[j] ?? '')) {
      let digits = 0;
      while (j < n && digits < 6 && /[0-9a-fA-F]/.test(raw[j] ?? '')) {
        j += 1;
        digits += 1;
      }
      if (j < n && /\s/.test(raw[j] ?? '')) j += 1;
      return j;
    }
    return Math.min(j + 1, n);
  };
  const readName = (/** @type {number} */ from) => {
    let j = from;
    while (j < n) {
      const c = raw[j] ?? '';
      if (c === '\\') j = skipEscape(j);
      else if (/[\w\u0080-￿-]/.test(c)) j += 1;
      else break;
    }
    return j;
  };
  const skipString = (/** @type {number} */ from) => {
    const quote = raw[from];
    let j = from + 1;
    while (j < n && raw[j] !== quote) j += raw[j] === '\\' ? 2 : 1;
    return Math.min(j + 1, n);
  };
  let i = 0;
  while (i < n) {
    const c = raw[i] ?? '';
    if (/\s/.test(c)) {
      i += 1;
    } else if (c === '/' && raw[i + 1] === '*') {
      const end = raw.indexOf('*/', i + 2);
      i = end < 0 ? n : end + 2;
    } else if (c === '"' || c === "'") {
      const end = skipString(i);
      top().push({ type: 'str', text: raw.slice(i, end), start: i, end });
      i = end;
    } else if (c === '(') {
      stack.push({ type: 'func', name: '', text: '', start: i, end: n, args: [] });
      i += 1;
    } else if (c === ')') {
      if (stack.length > 1) {
        const node = /** @type {Node} */ (stack.pop());
        node.end = i + 1;
        node.text = raw.slice(node.start, node.end);
        top().push(node);
      }
      i += 1;
    } else if (c === ',') {
      top().push({ type: 'comma', text: ',', start: i, end: i + 1 });
      i += 1;
    } else if (c === '/') {
      top().push({ type: 'slash', text: '/', start: i, end: i + 1 });
      i += 1;
    } else if (c === '#') {
      const end = readName(i + 1);
      top().push({ type: 'hash', text: raw.slice(i, end), start: i, end });
      i = end;
    } else if (/\d/.test(c) || (c === '.' && /\d/.test(raw[i + 1] ?? '')) || ((c === '-' || c === '+') && (/\d/.test(raw[i + 1] ?? '') || (raw[i + 1] === '.' && /\d/.test(raw[i + 2] ?? ''))))) {
      let j = i + 1;
      while (j < n && /[\d.]/.test(raw[j] ?? '')) j += 1;
      if (/[eE]/.test(raw[j] ?? '') && /[\d+-]/.test(raw[j + 1] ?? '')) {
        j += 2;
        while (j < n && /\d/.test(raw[j] ?? '')) j += 1;
      }
      j = raw[j] === '%' ? j + 1 : readName(j);
      top().push({ type: 'num', text: raw.slice(i, j), start: i, end: j });
      i = j;
    } else if (c === '\\' || /[A-Za-z_\u0080-￿]/.test(c) || (c === '-' && (/[A-Za-z_\\-]/.test(raw[i + 1] ?? '') || /[\u0080-￿]/.test(raw[i + 1] ?? '')))) {
      const end = readName(i);
      const name = decodeCss(raw.slice(i, end)).toLowerCase();
      if (raw[end] === '(') {
        if (name === 'url' || name === 'src') {
          // consumed whole and ignored: a URL is never a color
          let depth = 0;
          let j = end;
          while (j < n) {
            const d = raw[j];
            if (d === '"' || d === "'") j = skipString(j) - 1;
            else if (d === '(') depth += 1;
            else if (d === ')' && --depth === 0) break;
            j += 1;
          }
          const stop = Math.min(j + 1, n);
          top().push({ type: 'url', text: raw.slice(i, stop), start: i, end: stop });
          i = stop;
        } else {
          stack.push({ type: 'func', name, text: '', start: i, end: n, args: [] });
          i = end + 1;
        }
      } else {
        top().push({ type: 'ident', text: raw.slice(i, end), name, start: i, end });
        i = end;
      }
    } else {
      top().push({ type: 'delim', text: c, start: i, end: i + 1 });
      i += 1;
    }
  }
  while (stack.length > 1) {
    const node = /** @type {Node} */ (stack.pop());
    node.text = raw.slice(node.start, n);
    top().push(node);
  }
  return /** @type {Node[]} */ (root.args);
}

/** @param {Node[]} nodes @param {string} type @returns {Node[][]} */
function splitOn(nodes, type) {
  /** @type {Node[][]} */
  const groups = [[]];
  for (const node of nodes) {
    if (node.type === type) groups.push([]);
    else /** @type {Node[]} */ (groups[groups.length - 1]).push(node);
  }
  return groups;
}

/** @param {Node} node */
const isHexColor = (node) => node.type === 'hash' && /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(node.text);

/**
 * Whether the color channels of a non-relative color function are literal: a number, a percentage, `none` or a
 * hash outside var(); numbers in a var() fallback count, a var() reference alone does not.
 * @param {Node[]} args
 * @returns {boolean}
 */
function channelsAreLiteral(args) {
  const first = /** @type {Node[]} */ (splitOn(args, 'slash')[0]);
  const parts = first.some((node) => node.type === 'comma') ? splitOn(first, 'comma').slice(0, 3).flat() : first;
  /** @param {Node[]} nodes @returns {boolean} */
  const literal = (nodes) =>
    nodes.some((node) => {
      if (node.type === 'num' || node.type === 'hash') return true;
      if (node.type === 'ident') return node.name === 'none';
      if (node.type === 'func') {
        if (node.name === 'var') return literal(splitOn(/** @type {Node[]} */ (node.args), 'comma').slice(1).flat());
        return literal(/** @type {Node[]} */ (node.args));
      }
      return false;
    });
  return literal(parts);
}

/**
 * Reports the literal colors in `nodes`. `named`: a bare identifier that is a named color counts (the value of
 * a color-bearing property or a custom property, or inside a color function).
 * @param {Node[]} nodes
 * @param {boolean} named
 * @param {{ start: number; end: number }[]} out
 */
function scanNodes(nodes, named, out) {
  for (const node of nodes) {
    if (isHexColor(node)) out.push(node);
    else if (node.type === 'ident') {
      if (named && namedColors.has(node.name ?? '')) out.push(node);
    } else if (node.type === 'func') scanFunction(node, named, out);
  }
}

/** @param {Node} fn @param {boolean} named @param {{ start: number; end: number }[]} out */
function scanFunction(fn, named, out) {
  const name = fn.name ?? '';
  const args = fn.args ?? [];
  if (name === 'var') {
    // the token reference is fine; the fallback is read
    scanNodes(splitOn(args, 'comma').slice(1).flat(), named, out);
  } else if (colorFunctions.has(name)) {
    const first = args[0];
    if (first?.type === 'ident' && first.name === 'from') {
      // Relative color. Rule: if every OUTPUT channel (before the alpha) is a non-reference number or `none`, the
      // color is a fixed literal whatever the origin is (rgb(from var(--brand) 255 0 0)); otherwise the color comes
      // from the origin (channel keywords r g b / h s l / ..., or calc() over them), so only the origin is
      // examined (named colors count there).
      const outputs = (splitOn(args.slice(2), 'slash')[0] ?? []).filter((node) => !(node.type === 'ident' && colorSpaceNames.has(node.name ?? '')));
      if (outputs.length > 0 && outputs.every((node) => node.type === 'num' || (node.type === 'ident' && node.name === 'none'))) out.push(fn);
      else if (args[1]) scanNodes([args[1]], true, out);
    } else if (channelsAreLiteral(args)) out.push(fn);
  } else if (name === 'color-mix') {
    /** @type {{ start: number; end: number }[]} */
    const inside = [];
    const parts = splitOn(args, 'comma');
    const firstIsSpace = parts[0]?.[0]?.type === 'ident' && parts[0][0].name === 'in';
    for (const part of firstIsSpace ? parts.slice(1) : parts) scanNodes(part, true, inside);
    if (inside.length > 0) out.push(fn);
  } else if (colorArgumentFunctions.test(name)) scanNodes(args, true, out);
  else scanNodes(args, named, out);
}

/**
 * Literal colors of a declaration value; offsets are into `raw`.
 * @param {string} raw
 * @param {boolean} named
 */
function scanValue(raw, named) {
  /** @type {{ start: number; end: number }[]} */
  const out = [];
  scanNodes(parseValue(raw), named, out);
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// CSS (postcss)

/** @typedef {{ index: number; match: string }} Found */

/**
 * Splits a declaration list on top-level `;` (outside strings, parentheses and comments).
 * @param {string} text
 * @returns {{ start: number; text: string }[]}
 */
function splitStatements(text) {
  /** @type {{ start: number; text: string }[]} */
  const parts = [];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '"' || c === "'") {
      i += 1;
      while (i < text.length && text[i] !== c) i += text[i] === '\\' ? 2 : 1;
    } else if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end < 0 ? text.length : end + 1;
    } else if (c === '(') depth += 1;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === ';' && depth === 0) {
      parts.push({ start, text: text.slice(start, i) });
      start = i + 1;
    }
  }
  parts.push({ start, text: text.slice(start) });
  return parts;
}

/**
 * Reads a stylesheet, or (wrapped) a list of declarations such as a style attribute, with postcss.
 * `base` is the offset of `css` in the original source. A stylesheet that does not parse is a finding. A
 * declaration list that does not parse is read declaration by declaration, like a browser recovers: the
 * valid declarations are kept and the invalid ones are dropped.
 * @param {string} css
 * @param {number} base
 * @param {boolean} wrapped
 * @param {boolean} [recover]
 * @returns {Found[]}
 */
function analyzeCss(css, base, wrapped, recover = true) {
  const prefix = wrapped ? 'a{' : '';
  const source = `${prefix}${css}${wrapped ? '\n}' : ''}`;
  /** @type {postcss.Root} */
  let root;
  try {
    root = postcss.parse(source);
  } catch (error) {
    if (!wrapped) return [{ index: base, match: `unparsable css: ${/** @type {{ reason?: string }} */ (error).reason ?? 'syntax error'}` }];
    return recover ? splitStatements(css).flatMap((part) => analyzeCss(part.text, base + part.start, true, false)) : [];
  }
  const lineStarts = [0];
  for (let i = 0; i < source.length; i += 1) if (source[i] === '\n') lineStarts.push(i + 1);
  /** @type {Found[]} */
  const found = [];
  root.walkDecls((decl) => {
    const property = cssProperty(decl.prop);
    const parent = decl.parent;
    const inProperty = parent?.type === 'atrule' && /** @type {postcss.AtRule} */ (parent).name.toLowerCase() === 'property';
    const named = property.startsWith('--') || isColorProperty(property) || (inProperty && property === 'initial-value');
    const raw = decl.raws.value?.raw ?? decl.value;
    const start = decl.source?.start;
    if (!start) return;
    const valueStart = (lineStarts[start.line - 1] ?? 0) + start.column - 1 + decl.prop.length + (decl.raws.between ?? ':').length;
    for (const hit of scanValue(raw, named)) found.push({ index: base + valueStart + hit.start - prefix.length, match: raw.slice(hit.start, hit.end) });
  });
  return found;
}

// ---------------------------------------------------------------------------------------------------------
// TS / TSX (TypeScript compiler API)

/** @param {string} text @returns {boolean} a declaration-shaped string: starts with a lower-case `prop:` */
const looksLikeDeclarations = (text) => /^\s*(?:--[\w-]+|[a-z][a-z-]*)\s*:/.test(text);

/** The tag of a template literal is a CSS tag. @param {string} tag */
const isCssTag = (tag) => /^(?:css|keyframes|createGlobalStyle|injectGlobal|styled\b[\s\S]*|[\s\S]*\.(?:attrs|withConfig)\([\s\S]*\))$/.test(tag);

/** Calls whose string argument is a selector, an id or a URL, never a color. */
const nonColorCalls = new Set(['querySelector', 'querySelectorAll', 'matches', 'closest', 'getElementById', 'getElementsByClassName', 'getElementsByName']);

/** @typedef {{ text: string; map: (index: number) => number }} StaticText text and a map from an index in `text` to an offset in the source */

/** The raw (source) text of a template literal piece. @param {ts.Node} node @returns {string} */
const rawTextOf = (node) => /** @type {{ rawText?: string; text: string }} */ (/** @type {unknown} */ (node)).rawText ?? /** @type {{ text: string }} */ (/** @type {unknown} */ (node)).text;

/**
 * Maps an index of a cooked (decoded) text to a source offset, through the raw text: escapes (`\u00e9`,
 * `\u{1F600}`, `\x41`, octal, line continuations) are longer in the source than in the cooked text. If the two
 * cannot be aligned, a plain offset is used.
 * @param {string} cooked
 * @param {string} raw
 * @param {number} start source offset of the raw text
 * @returns {(index: number) => number}
 */
function rawMapper(cooked, raw, start) {
  /** @type {number[]} */
  const offsets = [];
  const escape = /\\(?:u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|\r?\n|[0-7]{1,3}|[\s\S])/y;
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === '\\') {
      escape.lastIndex = i;
      const match = escape.exec(raw);
      const length = match ? match[0].length : 1;
      const body = match?.[0] ?? '\\';
      const units = /^\\\r?\n$/.test(body) ? 0 : /^\\u\{/.test(body) && parseInt(body.slice(3, -1), 16) > 0xffff ? 2 : 1;
      for (let k = 0; k < units; k += 1) offsets.push(i);
      i += length;
    } else {
      offsets.push(i);
      i += 1;
    }
  }
  if (offsets.length !== cooked.length) return (index) => start + index;
  return (index) => start + (offsets[index] ?? raw.length);
}

/**
 * Static texts of an expression: string and template literals (a template gives one variant per static
 * branch of its interpolations, so `${ok ? 'red' : 'blue'}` reads both; a non-static interpolation reads as a
 * placeholder), through conditionals, parentheses, assertions and `||`, `??`, `&&`. Each text carries a map
 * from its indexes back to source offsets (so the reported line is right after multiline substitutions).
 * @param {ts.Node | undefined} expression
 * @returns {StaticText[]}
 */
function staticTexts(expression) {
  /** @type {StaticText[]} */
  const out = [];
  /** @param {ts.Node | undefined} node */
  const visit = (node) => {
    if (!node) return;
    if (ts.isStringLiteral(node)) out.push({ text: node.text, map: rawMapper(node.text, node.getText().slice(1, -1), node.getStart() + 1) });
    else if (ts.isNoSubstitutionTemplateLiteral(node)) out.push({ text: node.text, map: rawMapper(node.text, rawTextOf(node), node.getStart() + 1) });
    else if (ts.isNumericLiteral(node)) {
      const start = node.getStart();
      out.push({ text: node.text, map: (i) => start + i });
    } else if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) {
      // the literal values the function returns: a concise body, or the `return` statements of a block body
      if (ts.isBlock(node.body)) {
        /** @param {ts.Node} child */
        const returns = (child) => {
          if (ts.isReturnStatement(child)) visit(child.expression);
          else if (!ts.isFunctionLike(child)) ts.forEachChild(child, returns);
        };
        ts.forEachChild(node.body, returns);
      } else visit(node.body);
    } else if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      // a directive or helper around a value (ifDefined(x ?? '#abc'), when(a, () => 'red', ...)): the literal values
      // among its arguments are the options, and the context (attribute, property) is the enclosing one
      for (const argument of node.arguments) visit(argument);
    } else if (ts.isTemplateExpression(node)) out.push(...templateVariants(node));
    else if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node) || ts.isTypeAssertionExpression(node) || ts.isJsxExpression(node)) visit(node.expression);
    else if (ts.isConditionalExpression(node)) {
      visit(node.whenTrue);
      visit(node.whenFalse);
    } else if (ts.isBinaryExpression(node) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.AmpersandAmpersandToken].includes(node.operatorToken.kind)) {
      visit(node.left);
      visit(node.right);
    }
  };
  visit(expression);
  return out;
}

/**
 * The variants of a template with interpolations: one with the first static option of every interpolation, and
 * one more for each further static option of an interpolation. A non-static interpolation becomes a comment
 * where a statement can start (a mixin) and an unknown word inside a value.
 * quoteAttributes (markup templates): a static value bound right after = is quoted, as the attribute value it is.
 * @param {ts.TemplateExpression} node
 * @param {boolean} [quoteAttributes]
 * @returns {StaticText[]}
 */
function templateVariants(node, quoteAttributes = false) {
  const spans = node.templateSpans;
  const options = spans.map((span) => {
    const found = staticTexts(span.expression);
    return found.length > 0 ? found : null;
  });
  /** @type {number[][]} */
  const specs = [spans.map(() => 0)];
  options.forEach((choices, i) => {
    for (let k = 1; k < (choices?.length ?? 0) && specs.length < 16; k += 1) {
      const spec = spans.map(() => 0);
      spec[i] = k;
      specs.push(spec);
    }
  });
  return specs.map((spec) => {
    /** @type {{ from: number; length: number; map: (index: number) => number }[]} */
    const segments = [];
    let text = '';
    const add = (/** @type {string} */ piece, /** @type {(index: number) => number} */ map) => {
      segments.push({ from: text.length, length: piece.length, map });
      text += piece;
    };
    add(node.head.text, rawMapper(node.head.text, rawTextOf(node.head), node.head.getStart() + 1));
    spans.forEach((span, j) => {
      const choice = options[j]?.[spec[j] ?? 0];
      if (choice && quoteAttributes && /=\s*$/.test(text)) {
        const quote = choice.text.includes('"') ? "'" : '"';
        add(`${quote}${choice.text}${quote}`, (i) => choice.map(Math.max(i - 1, 0)));
      } else if (choice) add(choice.text, choice.map);
      else {
        const statement = /(?:^|[;{}])\s*$/.test(text);
        const at = span.expression.getStart();
        add(statement ? '/*x*/' : '__v__', () => at);
      }
      add(span.literal.text, rawMapper(span.literal.text, rawTextOf(span.literal), span.literal.getStart() + 1));
    });
    return {
      text,
      map: (index) => {
        const segment = [...segments].reverse().find((s) => s.from <= index) ?? segments[0];
        return segment ? segment.map(Math.min(Math.max(index - segment.from, 0), segment.length)) : 0;
      },
    };
  });
}

/** A static property key: identifier, string, number, or a computed key that is a string literal. @param {ts.Node} name @returns {string | null} */
function keyName(name) {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  if (ts.isComputedPropertyName(name)) {
    const inner = name.expression;
    if (ts.isStringLiteral(inner) || ts.isNoSubstitutionTemplateLiteral(inner)) return inner.text;
  }
  return null;
}

/**
 * Whether a string is read for the style it may hold when it stands alone. Strings that are selectors, ids,
 * URLs, data URIs or the values of non-style JSX attributes (href, src, srcSet, action, poster, ...) are not.
 * @param {ts.Node} node
 * @param {string} text
 */
function isStandaloneStyleCandidate(node, text) {
  // a string that IS a URI (data:image/png;base64,..., https://...) is not style; a data: URL INSIDE declarations is
  // only masked as the url() value, by the value reader
  if (/^\s*(?:data|https?|file|blob|mailto|tel|javascript):/i.test(text)) return false;
  // anywhere inside a value bound in a tagged template, also inside a directive call or a function
  for (let up = node.parent; up; up = up.parent) {
    if (ts.isTemplateSpan(up) && ts.isTemplateExpression(up.parent) && ts.isTaggedTemplateExpression(up.parent.parent)) return false;
  }
  /** @type {ts.Node} */
  let current = node;
  for (let parent = node.parent; parent; current = parent, parent = parent.parent) {
    if (ts.isJsxAttribute(parent)) return false;
    // a value bound anywhere in a tagged template (Lit html`<a href=${ifDefined(url ?? '#abc')}>`, also inside a
    // directive call or a function) keeps its attribute context: it is read, if at all, through the template's own
    // markup or CSS reader, never as a free-standing string
    if (ts.isTemplateSpan(parent) && ts.isTemplateExpression(parent.parent) && ts.isTaggedTemplateExpression(parent.parent.parent)) return false;
    if (ts.isCallExpression(parent) && parent.arguments.includes(/** @type {ts.Expression} */ (current))) {
      const callee = parent.expression;
      const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : '';
      return !nonColorCalls.has(name);
    }
    if (ts.isNewExpression(parent) && parent.arguments?.includes(/** @type {ts.Expression} */ (current))) return !(ts.isIdentifier(parent.expression) && parent.expression.text === 'URL');
    if (!(ts.isParenthesizedExpression(parent) || ts.isJsxExpression(parent) || ts.isConditionalExpression(parent) || ts.isAsExpression(parent) || ts.isBinaryExpression(parent) || ts.isTemplateSpan(parent) || ts.isTemplateExpression(parent))) break;
  }
  return true;
}

/**
 * A stylesheet read leniently (a `.textContent` assignment whose receiver is not known to be a style element):
 * it must parse, contain a rule (a selector block or an at-rule) AND have a color-bearing declaration; plain prose\n * never raises a parse error, and a bare color: red sentence is not a stylesheet.
 * @param {string} text
 * @returns {Found[]}
 */
function analyzeLenientSheet(text) {
  /** @type {postcss.Root} */
  let root;
  try {
    root = postcss.parse(text);
  } catch {
    return [];
  }
  let rules = 0;
  root.walk((node) => {
    if (node.type === 'rule' || node.type === 'atrule') rules += 1;
  });
  let colorDeclaration = false;
  root.walkDecls((decl) => {
    if (isColorProperty(cssProperty(decl.prop)) || decl.prop.startsWith('--')) colorDeclaration = true;
  });
  return rules > 0 && colorDeclaration ? analyzeCss(text, 0, false) : [];
}

/**
 * Reads a TS or TSX source. `base` is the offset of `text` in the original source.
 * @param {string} text
 * @param {number} base
 * @param {boolean} jsx
 * @returns {Found[]}
 */
function analyzeScript(text, base, jsx) {
  const file = ts.createSourceFile(jsx ? 'x.tsx' : 'x.ts', text, ts.ScriptTarget.Latest, true, jsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  /** @type {Found[]} */
  const found = [];
  // Receivers are recognized by CONSTRUCT or TYPE, never by an identifier name, and resolved in the LEXICAL SCOPE of
  // the use (parameters and declarations of the enclosing functions, blocks and the file; the nearest one wins, so a
  // parameter or an inner declaration shadows an outer binding). Same file only.
  /** @param {ts.Node | undefined} node @returns {ts.Node | undefined} */
  const unwrap = (node) => {
    let current = node;
    while (current && (ts.isParenthesizedExpression(current) || ts.isAsExpression(current) || ts.isNonNullExpression(current) || ts.isSatisfiesExpression(current))) current = current.expression;
    return current;
  };
  /** @param {ts.Node | undefined} node */
  const isNewSheet = (node) => !!node && ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'CSSStyleSheet';
  /** `document.createElement('style')` or querySelector of exactly the `style` type selector (no combinator, no custom element). @param {ts.Node | undefined} node */
  const isStyleElementExpression = (node) => {
    if (!node || !ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return false;
    const argument = node.arguments[0];
    const text = argument && (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument)) ? argument.text.trim() : '';
    return (node.expression.name.text === 'createElement' && text.toLowerCase() === 'style') || (node.expression.name.text === 'querySelector' && /^style(?:\[[^\]]*\]|\.[\w-]+|#[\w-]+)*$/i.test(text));
  };
  /** @param {ts.Node | undefined} type @param {string} name @returns {boolean} */
  const typeIs = (type, name) => (!type ? false : ts.isTypeReferenceNode(type) ? ts.isIdentifier(type.typeName) && type.typeName.text === name : ts.isUnionTypeNode(type) ? type.types.some((member) => typeIs(member, name)) : ts.isParenthesizedTypeNode(type) ? typeIs(type.type, name) : false);
  /** Whether a binding name (an identifier, or an object/array pattern, nested) binds `wanted`. @param {ts.BindingName} name @param {string} wanted @returns {boolean} */
  const bindsName = (name, wanted) => (ts.isIdentifier(name) ? name.text === wanted : name.elements.some((element) => !ts.isOmittedExpression(element) && bindsName(element.name, wanted)));
  /**
   * The declaration of `name` visible from `from`, nearest scope first. Every binding pattern counts, so that a
   * closer binding shadows an outer one: parameters (also destructured), `const`/`let`/`var` (also destructured),
   * `for (const x of/in/;;)` initializers, and `catch (x)`.
   * @param {ts.Node} from @param {string} name @returns {ts.ParameterDeclaration | ts.VariableDeclaration | undefined}
   */
  const findDeclaration = (from, name) => {
    /** @param {readonly ts.VariableDeclaration[]} declarations */
    const among = (declarations) => declarations.find((d) => bindsName(d.name, name));
    for (let scope = from.parent; scope; scope = scope.parent) {
      if (ts.isFunctionLike(scope)) {
        const parameter = scope.parameters.find((p) => bindsName(p.name, name));
        if (parameter) return parameter;
      }
      if (ts.isBlock(scope) || ts.isSourceFile(scope) || ts.isModuleBlock(scope) || ts.isCaseClause(scope) || ts.isDefaultClause(scope)) {
        for (const statement of scope.statements) {
          const declaration = ts.isVariableStatement(statement) ? among(statement.declarationList.declarations) : undefined;
          if (declaration) return declaration;
        }
      }
      if ((ts.isForOfStatement(scope) || ts.isForInStatement(scope) || ts.isForStatement(scope)) && scope.initializer && ts.isVariableDeclarationList(scope.initializer)) {
        const declaration = among(scope.initializer.declarations);
        if (declaration) return declaration;
      }
      if (ts.isCatchClause(scope) && scope.variableDeclaration && bindsName(scope.variableDeclaration.name, name)) return scope.variableDeclaration;
    }
    return undefined;
  };
  /** @param {ts.Node} node @returns {'sheet' | 'style' | undefined} what the receiver is, if it is known */
  const receiverKind = (node) => {
    const value = unwrap(node);
    if (isNewSheet(value)) return 'sheet';
    if (isStyleElementExpression(value)) return 'style';
    if (!value || !ts.isIdentifier(value)) return undefined;
    const declaration = findDeclaration(value, value.text);
    // a destructured, for-of or catch binding shadows but has no known type
    if (!declaration || !ts.isIdentifier(declaration.name)) return undefined;
    if (typeIs(declaration.type, 'CSSStyleSheet')) return 'sheet';
    if (typeIs(declaration.type, 'HTMLStyleElement')) return 'style';
    const initializer = ts.isVariableDeclaration(declaration) ? unwrap(declaration.initializer) : undefined;
    if (isNewSheet(initializer)) return 'sheet';
    if (isStyleElementExpression(initializer)) return 'style';
    return undefined;
  };  /** A color value (the value of a color property or presentation attribute). */
  const colorValue = (/** @type {StaticText} */ value) => {
    for (const hit of scanValue(value.text, true)) found.push({ index: base + value.map(hit.start), match: value.text.slice(hit.start, hit.end) });
  };
  /** A style attribute, cssText or a CSS template: a list of declarations, read with error recovery. */
  const declarations = (/** @type {StaticText} */ value) => {
    for (const hit of analyzeCss(value.text, 0, true)) found.push({ index: base + value.map(hit.index), match: hit.match });
  };
  /** A stylesheet read leniently: no parse errors for text that is not CSS. */
  const lenientSheet = (/** @type {StaticText} */ value) => {
    for (const hit of analyzeLenientSheet(value.text)) found.push({ index: base + value.map(hit.index), match: hit.match });
  };
  /** A complete stylesheet (style.textContent, CSSStyleSheet.replaceSync). */
  const sheet = (/** @type {StaticText} */ value) => {
    for (const hit of analyzeCss(value.text, 0, false)) found.push({ index: base + value.map(hit.index), match: hit.match });
  };
  const forProperty = (/** @type {string} */ property, /** @type {ts.Node | undefined} */ value) => {
    const flat = property.replace(/-/g, '');
    if (property === 'style' || flat === 'csstext') for (const item of staticTexts(value)) declarations(item);
    else if (property.startsWith('--') || isColorProperty(property) || isPresentationAttribute(property)) for (const item of staticTexts(value)) colorValue(item);
  };
  /** @param {ts.Node} node */
  const visit = (node) => {
    if (ts.isJsxAttribute(node)) {
      const attribute = jsProperty(ts.isIdentifier(node.name) ? node.name.text : node.name.getText());
      forProperty(attribute, node.initializer);
      if (attribute === 'value' || attribute === 'default-value') {
        // a native color input: <input type="color" value="#ff0000" /> (type is a static string)
        const element = ts.isJsxAttributes(node.parent) ? node.parent.parent : undefined;
        const isColorInput = !!element && (ts.isJsxOpeningElement(element) || ts.isJsxSelfClosingElement(element)) && ts.isIdentifier(element.tagName) && element.tagName.text === 'input' && ts.isJsxAttributes(node.parent) && node.parent.properties.some((p) => ts.isJsxAttribute(p) && ts.isIdentifier(p.name) && p.name.text === 'type' && staticTexts(p.initializer).some((t) => /^color$/i.test(t.text)));
        if (isColorInput) for (const item of staticTexts(node.initializer)) colorValue(item);
      }
    } else if (ts.isPropertyAssignment(node)) {
      const key = keyName(node.name);
      if (key !== null) forProperty(jsProperty(key), node.initializer);
    } else if (ts.isTaggedTemplateExpression(node)) {
      const tag = node.tag;
      const tagName = ts.isIdentifier(tag) ? tag.text : ts.isPropertyAccessExpression(tag) ? tag.name.text : '';
      if (isCssTag(tag.getText())) for (const item of staticTexts(node.template)) declarations(item);
      else if (tagName === 'html' || tagName === 'svg') {
        // Lit (and lit-html) templates: the markup reader, with static interpolations; only when TAGGED
        for (const item of ts.isTemplateExpression(node.template) ? templateVariants(node.template, true) : staticTexts(node.template)) for (const hit of analyzeHtml(item.text)) found.push({ index: base + item.map(hit.index), match: hit.match });
      }
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const left = node.left;
      if (ts.isPropertyAccessExpression(left) && /^(?:textContent|innerHTML|innerText)$/.test(left.name.text)) {
        // a style element: a stylesheet (a parse error is a finding); any other receiver: only a parseable
        // stylesheet that has a color-bearing declaration is read ('Compact mode' is never an error)
        const known = receiverKind(left.expression) === 'style';
        for (const item of staticTexts(node.right)) (known ? sheet : lenientSheet)(item);
      } else if ((ts.isPropertyAccessExpression(left) || ts.isElementAccessExpression(left)) && /\bstyle\b/.test(left.expression.getText())) {
        const key = ts.isPropertyAccessExpression(left) ? left.name.text : keyName(left.argumentExpression);
        if (key !== null) forProperty(jsProperty(key), node.right);
      }
    } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      const [first, second] = node.arguments;
      if (method === 'setAttribute' || method === 'setProperty') {
        const key = first ? keyName(first) : null;
        if (key !== null) forProperty(jsProperty(key), second);
      } else if ((method === 'replaceSync' || method === 'replace') && receiverKind(node.expression.expression) === 'sheet') {
        // an argument that cannot be CSS (no { and no :) is a file name or a plain string, never a stylesheet
        for (const item of staticTexts(first)) if (/[{:]/.test(item.text)) sheet(item);
      }
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) {
      const tagged = node.parent && ts.isTaggedTemplateExpression(node.parent);
      if (!tagged) {
        for (const item of staticTexts(node)) {
          if (!isStandaloneStyleCandidate(node, item.text)) continue;
          if (looksLikeDeclarations(item.text)) declarations(item);
          else {
            // a string that is ENTIRELY a literal color: 6 or 8 digit hex, or a color function
            const nodes = parseValue(item.text);
            const only = nodes.length === 1 ? nodes[0] : undefined;
            if (only && ((only.type === 'hash' && /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(only.text)) || (only.type === 'func' && (colorFunctions.has(only.name ?? '') || only.name === 'color-mix')))) colorValue(item);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

// ---------------------------------------------------------------------------------------------------------
// HTML

/**
 * A tolerant HTML reader: comments are skipped, attribute values are read with their quotes (so `>` inside a
 * quoted value does not end the tag), `<style>` and `<script>` are raw text, text content is prose.
 * @param {string} html
 * @returns {Found[]}
 */
function analyzeHtml(html) {
  /** @type {Found[]} */
  const found = [];
  let i = 0;
  const n = html.length;
  while (i < n) {
    if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i + 4);
      i = end < 0 ? n : end + 3;
    } else if (html[i] === '<' && /[A-Za-z]/.test(html[i + 1] ?? '')) {
      let j = i + 1;
      while (j < n && !/[\s/>]/.test(html[j] ?? '')) j += 1;
      const tag = html.slice(i + 1, j).toLowerCase();
      /** @type {{ name: string; value: string; valueStart: number }[]} */
      const attributes = [];
      for (;;) {
        while (j < n && /[\s/]/.test(html[j] ?? '')) j += 1;
        if (j >= n || html[j] === '>') break;
        const nameStart = j;
        while (j < n && !/[\s=/>]/.test(html[j] ?? '')) j += 1;
        const name = html.slice(nameStart, j).toLowerCase();
        while (j < n && /\s/.test(html[j] ?? '')) j += 1;
        if (html[j] !== '=') continue;
        j += 1;
        while (j < n && /\s/.test(html[j] ?? '')) j += 1;
        const quote = html[j];
        let valueStart = j;
        let valueEnd;
        if (quote === '"' || quote === "'") {
          valueStart = j + 1;
          valueEnd = html.indexOf(quote, valueStart);
          if (valueEnd < 0) valueEnd = n;
          j = Math.min(valueEnd + 1, n);
        } else {
          while (j < n && !/[\s>]/.test(html[j] ?? '')) j += 1;
          valueEnd = j;
        }
        attributes.push({ name, value: html.slice(valueStart, valueEnd), valueStart });
      }
      // a native color input: <input type="color" value="#ff0000">
      const colorInput = tag === 'input' && attributes.some((a) => a.name === 'type' && /^color$/i.test(a.value));
      for (const { name, value, valueStart } of attributes) {
        const property = jsProperty(name);
        if (name === 'style') found.push(...analyzeCss(value, valueStart, true));
        else if (isPresentationAttribute(property) || (colorInput && (name === 'value' || name === 'defaultvalue'))) for (const hit of scanValue(value, true)) found.push({ index: valueStart + hit.start, match: value.slice(hit.start, hit.end) });
      }
      i = Math.min(j + 1, n);
      if (tag === 'style' || tag === 'script') {
        const close = html.toLowerCase().indexOf(`</${tag}`, i);
        const end = close < 0 ? n : close;
        const content = html.slice(i, end);
        found.push(...(tag === 'style' ? analyzeCss(content, i, false) : analyzeScript(content, i, false)));
        i = end;
      }
    } else i += 1;
  }
  return found;
}

// ---------------------------------------------------------------------------------------------------------

/** @typedef {'css' | 'html' | 'ts' | 'tsx'} Kind */

/** Guesses the kind of an inline source (tests and snippets); files get theirs from the extension. @param {string} source @returns {Kind} */
function detectKind(source) {
  if (/^\s*</.test(source)) {
    // a snippet with an expression container ({...}) that parses as JSX is TSX; plain markup and <style> stay HTML
    if (source.includes('{')) {
      const file = ts.createSourceFile('x.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      let container = false;
      /** @param {ts.Node} node */
      const walk = (node) => {
        if (ts.isJsxExpression(node)) container = true;
        ts.forEachChild(node, walk);
      };
      walk(file);
      const diagnostics = /** @type {{ parseDiagnostics?: unknown[] }} */ (/** @type {unknown} */ (file)).parseDiagnostics ?? [];
      if (container && diagnostics.length === 0) return 'tsx';
    }
    return 'html';
  }
  if (/(?:^|[;\n])\s*(?:export|import|const|let|function|class)\s|=>/.test(source)) return 'tsx';
  return 'css';
}

/**
 * Finds literal colors in a CSS, HTML, TS or TSX source. See the rule at the top of this file.
 * @param {string} source
 * @param {Kind} [kind] by default guessed from the text; lintTree passes it from the file extension
 * @returns {{ line: number; match: string }[]} one finding per literal, in source order
 */
export function findLiteralColors(source, kind = detectKind(source)) {
  const found = kind === 'css' ? analyzeCss(source, 0, false) : kind === 'html' ? analyzeHtml(source) : analyzeScript(source, 0, kind === 'tsx');
  const lineStarts = [0];
  for (let i = 0; i < source.length; i += 1) if (source[i] === '\n') lineStarts.push(i + 1);
  const lineOf = (/** @type {number} */ index) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((lineStarts[mid] ?? 0) <= index) lo = mid;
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

/** The only places where literal colors are allowed: exact roots of the tokens package (posix, from the repository root). */
const allowedRoots = ['packages/tokens/src/tokens', 'packages/tokens/dist', 'packages/tokens/lint/fixtures', 'packages/tokens/test'];

/**
 * Whether a path is under an allowed root, compared by path COMPONENTS, never by a rewritten string. The path is
 * an array of segments (what the walker passes, the same on every platform) or a string, split on `/` and, on
 * Windows only (`windows`, by default the platform), on `\` too: on POSIX a backslash is an ordinary character of
 * a file name, so `packages/tokens/src/tokens\button.css` is a file in `src/`, not in `src/tokens/`.
 * Look-alikes (`packages/ui/src/dist/`, `src/tokens-extra/`), other packages, absolute paths and any `..`, `.`
 * or empty segment are rejected.
 * @param {string | string[]} path
 * @param {{ windows?: boolean }} [options]
 */
export function isAllowedPath(path, { windows = sep === '\\' } = {}) {
  /** @type {string[]} */
  let segments;
  if (typeof path === 'string') {
    const p = windows ? path.replace(/\\/g, '/') : path;
    if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) return false;
    segments = p.replace(/^\.\//, '').split('/');
  } else segments = path;
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) return false;
  return allowedRoots.some((root) => {
    const parts = root.split('/');
    return segments.length >= parts.length && parts.every((part, i) => segments[i] === part);
  });
}

/** @type {Record<string, Kind>} */
export const lintedExtensions = { '.css': 'css', '.ts': 'ts', '.tsx': 'tsx', '.html': 'html' };

/**
 * Lints every CSS, TS, TSX and HTML file under `dirs` (relative to `root`), skipping the allowed paths.
 * The walker keeps each path as an array of segments (the entry names exactly as the file system returns them).
 * @param {string} root
 * @param {string[]} dirs
 * @returns {{ file: string; line: number; match: string }[]} findings, sorted by file (posix, relative to root) and line
 */
export function lintTree(root, dirs) {
  /** @type {{ file: string; line: number; match: string }[]} */
  const findings = [];
  /** @param {string[]} relative */
  const walk = (relative) => {
    const full = join(root, ...relative);
    if (!existsSync(full)) return;
    for (const entry of readdirSync(full, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const child = [...relative, entry.name];
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules' && entry.name !== '.git') walk(child);
        continue;
      }
      const extension = Object.keys(lintedExtensions).find((ext) => entry.name.endsWith(ext));
      if (!extension || entry.name.endsWith('.d.ts') || isAllowedPath(child)) continue;
      const kind = /** @type {Kind} */ (lintedExtensions[extension]);
      const file = child.join('/');
      for (const { line, match } of findLiteralColors(readFileSync(join(root, ...child), 'utf8'), kind)) findings.push({ file, line, match });
    }
  };
  for (const dir of dirs) walk(dir.split('/').filter((segment) => segment !== ''));
  return findings;
}
