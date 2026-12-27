// Literal-color lint. Product code takes every color from a token (var(--token)) or from a system
// color; a color literal outside the token sources is a finding.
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
import { join, posix } from 'node:path';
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
      // relative color: the color comes from the operand, which is examined (named colors count there)
      if (args[1]) scanNodes([args[1]], true, out);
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
 * Reads a stylesheet, or (wrapped) a list of declarations such as a style attribute, with postcss.
 * `base` is the offset of `css` in the original source.
 * @param {string} css
 * @param {number} base
 * @param {boolean} wrapped
 * @returns {Found[]}
 */
function analyzeCss(css, base, wrapped) {
  const prefix = wrapped ? 'a{' : '';
  const source = `${prefix}${css}${wrapped ? '\n}' : ''}`;
  /** @type {postcss.Root} */
  let root;
  try {
    root = postcss.parse(source);
  } catch (error) {
    return wrapped ? [] : [{ index: base, match: `unparsable css: ${/** @type {{ reason?: string }} */ (error).reason ?? 'syntax error'}` }];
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

/**
 * Static text of an expression and where it starts: string and template literals (static interpolations are
 * expanded, other interpolations read as an unknown word), through conditionals, parentheses, assertions and
 * `||`, `??`, `&&`.
 * @param {ts.Node | undefined} expression
 * @returns {{ text: string; start: number }[]}
 */
function staticTexts(expression) {
  /** @type {{ text: string; start: number }[]} */
  const out = [];
  /** @param {ts.Node | undefined} node */
  const visit = (node) => {
    if (!node) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) out.push({ text: node.text, start: node.getStart() + 1 });
    else if (ts.isTemplateExpression(node)) {
      let text = node.head.text;
      for (const span of node.templateSpans) {
        const inner = staticTexts(span.expression);
        text += (inner.length === 1 ? inner[0]?.text : ts.isNumericLiteral(span.expression) ? span.expression.text : '__v__') + span.literal.text;
      }
      out.push({ text, start: node.getStart() + 1 });
    } else if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node) || ts.isTypeAssertionExpression(node) || ts.isJsxExpression(node)) visit(node.expression);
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
  /** A color value (the value of a color property or presentation attribute). */
  const colorValue = (/** @type {string} */ value, /** @type {number} */ start, /** @type {boolean} */ named) => {
    for (const hit of scanValue(value, named)) found.push({ index: base + start + hit.start, match: value.slice(hit.start, hit.end) });
  };
  const declarations = (/** @type {string} */ value, /** @type {number} */ start) => {
    for (const hit of analyzeCss(value, base + start, true)) found.push(hit);
  };
  const forProperty = (/** @type {string} */ property, /** @type {ts.Node | undefined} */ value) => {
    if (property === 'style' || property === 'csstext') for (const { text: t, start } of staticTexts(value)) declarations(t, start);
    else if (isColorProperty(property) || isPresentationAttribute(property)) for (const { text: t, start } of staticTexts(value)) colorValue(t, start, true);
  };
  /** @param {ts.Node} node */
  const visit = (node) => {
    if (ts.isJsxAttribute(node)) {
      forProperty(jsProperty(ts.isIdentifier(node.name) ? node.name.text : node.name.getText()), node.initializer);
    } else if (ts.isPropertyAssignment(node)) {
      const key = keyName(node.name);
      if (key !== null) forProperty(jsProperty(key), node.initializer);
    } else if (ts.isTaggedTemplateExpression(node)) {
      if (isCssTag(node.tag.getText())) for (const { text: t, start } of staticTexts(node.template)) declarations(t, start);
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const left = node.left;
      if ((ts.isPropertyAccessExpression(left) || ts.isElementAccessExpression(left)) && /\bstyle\b/.test(left.expression.getText())) {
        const key = ts.isPropertyAccessExpression(left) ? left.name.text : keyName(left.argumentExpression);
        if (key !== null) forProperty(jsProperty(key), node.right);
      }
    } else if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && ['setAttribute', 'setProperty'].includes(node.expression.name.text)) {
      const [nameArg, valueArg] = node.arguments;
      const key = nameArg ? keyName(nameArg) : null;
      if (key !== null) forProperty(jsProperty(key), valueArg);
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node)) {
      const parent = node.parent;
      const tagged = parent && ts.isTaggedTemplateExpression(parent);
      if (!tagged) {
        for (const { text: t, start } of staticTexts(node)) {
          if (looksLikeDeclarations(t)) declarations(t, start);
          else {
            // a string that is ENTIRELY a literal color: 6 or 8 digit hex, or a color function
            const nodes = parseValue(t);
            const only = nodes.length === 1 ? nodes[0] : undefined;
            if (only && ((only.type === 'hash' && /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(only.text)) || (only.type === 'func' && (colorFunctions.has(only.name ?? '') || only.name === 'color-mix')))) colorValue(t, start, true);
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
        const value = html.slice(valueStart, valueEnd);
        const property = jsProperty(name);
        if (name === 'style') found.push(...analyzeCss(value, valueStart, true));
        else if (isPresentationAttribute(property)) for (const hit of scanValue(value, true)) found.push({ index: valueStart + hit.start, match: value.slice(hit.start, hit.end) });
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
  if (/^\s*</.test(source)) return 'html';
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
 * Whether a path (posix or windows separators, relative to the repository root) is under an allowed root.
 * The match is on whole normalized segments: look-alikes (`packages/ui/src/dist/`, `src/tokens-extra/`), other
 * packages, absolute paths and any `..`, `.` or empty segment are rejected.
 * @param {string} path
 */
export function isAllowedPath(path) {
  const p = path.replace(/\\/g, '/').replace(/^\.\//, '');
  if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) return false;
  if (p.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')) return false;
  return allowedRoots.some((root) => p === root || p.startsWith(`${root}/`));
}

/** @type {Record<string, Kind>} */
export const lintedExtensions = { '.css': 'css', '.ts': 'ts', '.tsx': 'tsx', '.html': 'html' };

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
        continue;
      }
      const extension = Object.keys(lintedExtensions).find((ext) => entry.name.endsWith(ext));
      if (!extension || entry.name.endsWith('.d.ts') || isAllowedPath(child)) continue;
      const kind = /** @type {Kind} */ (lintedExtensions[extension]);
      for (const { line, match } of findLiteralColors(readFileSync(join(root, child), 'utf8'), kind)) findings.push({ file: child, line, match });
    }
  };
  for (const dir of dirs) walk(dir);
  return findings;
}
