import axe from 'axe-core';

// Rules of WCAG 2.0 to 2.2 A and AA only: best-practice rules (such as `region`) judge a whole page, not a component.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Runs axe on a `root` attached to the document, with `opts.theme` set on the document and fails listing each violated rule and its nodes. A partial check, not proof of conformance. */
export async function expectNoViolations(root: Element, opts: { theme: string }): Promise<void> {
  if (!root.isConnected) throw new Error('expectNoViolations: root is not connected to the document, so axe would check nothing');
  const html = document.documentElement;
  const previous = html.getAttribute('data-theme');
  html.setAttribute('data-theme', opts.theme);
  try {
    const { violations } = await axe.run(root, { runOnly: { type: 'tag', values: TAGS } });
    if (violations.length === 0) return;
    const lines = violations.map((v) => `${v.id}: ${v.help}\n${v.nodes.map((n) => `  ${n.target.join(' ')}  ${n.html}`).join('\n')}`);
    throw new Error(`axe found ${violations.length} violation(s) in theme "${opts.theme}":\n${lines.join('\n')}`);
  } finally {
    if (previous === null) html.removeAttribute('data-theme');
    else html.setAttribute('data-theme', previous);
  }
}
