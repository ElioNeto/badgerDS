import { afterEach, describe, expect, it } from 'vitest';
import { expectNoViolations } from './axe';

let host: HTMLElement | null = null;
function mount(html: string): HTMLElement {
  host = document.createElement('div');
  host.innerHTML = html;
  document.body.append(host);
  return host;
}
afterEach(() => {
  host?.remove();
  host = null;
  document.documentElement.removeAttribute('data-theme');
});

describe('expectNoViolations', () => {
  it('passes for a button with an accessible name', async () => {
    await expectNoViolations(mount('<button type="button">Save</button>'), { theme: 'dark' });
  });

  it('fails for a button without an accessible name, listing the rule and the node', async () => {
    const root = mount('<button type="button" id="unnamed"></button>');
    const error = await expectNoViolations(root, { theme: 'dark' }).then(
      () => null,
      (e: unknown) => e as Error,
    );
    expect(error).not.toBeNull();
    expect(error?.message).toContain('button-name');
    expect(error?.message).toContain('id="unnamed"');
  });

  it('restores the theme the document had before the run', async () => {
    document.documentElement.setAttribute('data-theme', 'before');
    await expectNoViolations(mount('<button type="button">Save</button>'), { theme: 'dark' });
    expect(document.documentElement.getAttribute('data-theme')).toBe('before');
  });
});
