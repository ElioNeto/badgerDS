// Parses the generated spike CSS text and reports every way a value escapes the --bds-* tokens.

const DEFAULTS_BLOCK = /:where\(:root\)\s*\{([^}]*)\}/;
/** Keywords that carry no brand, size or spacing. */
const KEYWORDS = new Set(['inherit', 'initial', 'unset', 'transparent', 'currentcolor', 'none', 'solid', '0']);
const SYSTEM_COLORS = new Set(['canvas', 'canvastext', 'graytext', 'highlight', 'highlighttext', 'buttonface', 'buttontext', 'field', 'fieldtext']);
/** Layout and typography declarations that hold no color, spacing or size token. */
const EXEMPT = new Set(['position', 'display', 'top', 'left', 'z-index', 'white-space', 'font']);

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
  for (const [, name, value] of (block[1] ?? '').matchAll(/(--bds-[\w-]+)\s*:\s*([^;]+);/g)) {
    declared.set(name!, (declared.get(name!) ?? 0) + 1);
    if (!neutralDefault(value!.trim())) problems.push(`${name}: default "${value!.trim()}" is not neutral (system color, color-mix of them, or a plain length)`);
  }
  for (const [name, count] of declared) if (count > 1) problems.push(`${name} declared twice`);

  const rules = css.replace(DEFAULTS_BLOCK, '');
  for (const [, , body] of rules.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    for (const [, prop, value] of (body ?? '').matchAll(/([\w-]+)\s*:\s*([^;]+);?/g)) {
      if (EXEMPT.has(prop!)) continue;
      for (const token of splitTop(value!)) {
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
