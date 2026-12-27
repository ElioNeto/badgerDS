// A browser-free model of the CSS cascade for the emitted tokens.css, enough to prove how custom properties
// resolve across theme scopes. It models: blocks in source order, selector lists, `:root` matching only the
// root element, `[data-theme="x"]` matching an element that carries that theme, later blocks winning on equal
// specificity (all selectors here have the same specificity), inheritance of computed custom properties, and
// var() resolved on the element that declares the property.

type Block = { selectors: string[]; declarations: [string, string][] };

/** The blocks of the emitted CSS in source order. */
export function parseBlocks(css: string): Block[] {
  const blocks: Block[] = [];
  for (const part of css.split('\n\n')) {
    const match = /^(.+) \{\n([\s\S]*)\n\}$/.exec(part.trim());
    if (!match) continue;
    const declarations: [string, string][] = [];
    for (const line of match[2]!.split('\n')) {
      const declaration = /^ {2}(--[\w-]+): (.+);$/.exec(line);
      if (declaration) declarations.push([declaration[1]!, declaration[2]!]);
    }
    blocks.push({ selectors: match[1]!.split(', '), declarations });
  }
  return blocks;
}

/**
 * The computed value of custom property `name` on the last element of `chain`. `chain[0]` is the root
 * element (the theme it carries, or null for none); every further entry is a descendant carrying that theme.
 */
export function computed(css: string, chain: (string | null)[], name: string): string {
  const blocks = parseBlocks(css);
  let inherited: Record<string, string> = {};
  chain.forEach((theme, index) => {
    const own: Record<string, string> = {};
    for (const block of blocks) {
      const matches = block.selectors.some((selector) => (selector === ':root' ? index === 0 : theme !== null && selector === `[data-theme="${theme}"]`));
      if (matches) for (const [key, value] of block.declarations) own[key] = value;
    }
    const visible = { ...inherited, ...own };
    const resolved: Record<string, string> = {};
    for (const [key, value] of Object.entries(own)) {
      let current = value;
      for (const seen = new Set<string>(); current.startsWith('var(') && !seen.has(current); ) {
        seen.add(current);
        current = visible[current.slice(4, -1)] ?? '(unset)';
      }
      resolved[key] = current;
    }
    inherited = { ...inherited, ...resolved };
  });
  return inherited[name] ?? '(unset)';
}

/** The text of the block whose selector list is exactly `selector`, or an empty string. */
export function scope(css: string, selector: string): string {
  return css.split('\n\n').find((part) => part.startsWith(`${selector} {\n`)) ?? '';
}
