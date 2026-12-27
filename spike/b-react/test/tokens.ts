// Parses the generated spike CSS text and reports every way a value escapes the --bds-* tokens.

const DEFAULTS_BLOCK = /:where\(:root\)\s*\{([^}]*)\}/;
/** Keywords that carry no brand, size or spacing. */
const KEYWORDS = new Set(['inherit', 'initial', 'unset', 'transparent', 'currentcolor', 'none', 'solid', '0']);
const SYSTEM_COLORS = new Set(['canvas', 'canvastext', 'graytext', 'highlight', 'highlighttext', 'buttonface', 'buttontext', 'field', 'fieldtext']);
/** Layout and typography declarations that hold no color, spacing or size token. */
const EXEMPT = new Set(['position', 'display', 'z-index', 'white-space', 'font']);
/** top/left carry no token either, but only the exact structural offsets the package uses are allowed. */
const STRUCTURAL: Record<string, string> = { top: '100%', left: '0' };

type Declaration = { prop: string; value: string };

/** Declarations of a rule body in source order: the last one has no `;`, names are lower-cased, `!important` is dropped. */
function declarations(body: string): Declaration[] {
  const out: Declaration[] = [];
  let depth = 0;
  let cur = '';
  const flush = (): void => {
    const at = cur.indexOf(':');
    if (at > 0) out.push({ prop: cur.slice(0, at).trim().toLowerCase(), value: cur.slice(at + 1).replace(/!\s*important\s*$/i, '').trim() });
    cur = '';
  };
  for (const ch of body.replace(/\/\*[\s\S]*?\*\//g, '')) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ';' && depth === 0) flush();
    else cur += ch;
  }
  flush();
  return out;
}

function splitTop(value: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of value.trim()) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (cur) out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

function neutralDefault(value: string): boolean {
  const colorMix = /^color-mix\(in srgb,\s*(\w+)\s+\d+%,\s*(\w+)\)$/i.exec(value);
  if (colorMix) return [colorMix[1], colorMix[2]].every((c) => SYSTEM_COLORS.has(c!.toLowerCase()) || c!.toLowerCase() === 'transparent');
  return splitTop(value).every((t) => SYSTEM_COLORS.has(t.toLowerCase()) || /^\d*\.?\d+(px|rem|em)?$/.test(t));
}

/** Problems found in the CSS text; empty when every value comes from a declared variable or an allowed keyword. */
export function checkTokens(css: string): string[] {
  const problems: string[] = [];
  const block = DEFAULTS_BLOCK.exec(css);
  if (!block) return ['no :where(:root) defaults block'];
  const declared = new Map<string, number>();
  for (const { prop, value } of declarations(block[1] ?? '')) {
    if (!prop.startsWith('--bds-')) {
      problems.push(`${prop}: only --bds-* defaults belong in the defaults block`);
      continue;
    }
    declared.set(prop, (declared.get(prop) ?? 0) + 1);
    if (!neutralDefault(value)) problems.push(`${prop}: default "${value}" is not neutral (system color, color-mix of them, or a plain length)`);
  }
  for (const [name, count] of declared) if (count > 1) problems.push(`${name} declared twice`);

  const rules = css.replace(DEFAULTS_BLOCK, '');
  for (const [, , body] of rules.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    // every declaration is checked, so the last one (which wins) is always covered, with or without `;`
    for (const { prop, value } of declarations(body ?? '')) {
      if (EXEMPT.has(prop)) continue;
      if (prop in STRUCTURAL && value.toLowerCase() === STRUCTURAL[prop]) continue;
      for (const token of splitTop(value)) {
        const ref = /^var\((--[\w-]+)(.*)\)$/.exec(token);
        if (ref) {
          if (ref[2]) problems.push(`${prop}: fallback in ${token}`);
          if (!declared.has(ref[1]!)) problems.push(`${prop}: undeclared variable ${ref[1]}`);
        } else if (!KEYWORDS.has(token.toLowerCase())) problems.push(`${prop}: literal "${token}" is not a var(--bds-*) or allowed keyword`);
      }
    }
  }
  return problems;
}
