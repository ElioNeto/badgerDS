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

  it('applies the theme during the run: a theme-dependent target-size failure appears only under that theme', async () => {
    const style = document.createElement('style');
    style.textContent = '.probe { display: inline-block; width: 48px; height: 48px; padding: 0; margin: 0; border: 0; } [data-theme="small"] .probe { width: 8px; height: 8px; }';
    document.head.append(style);
    try {
      const root = mount('<button type="button" class="probe" aria-label="First"></button><button type="button" class="probe" aria-label="Second"></button>');
      await expectNoViolations(root, { theme: 'ok' });
      await expect(expectNoViolations(root, { theme: 'small' })).rejects.toThrow('target-size');
    } finally {
      style.remove();
    }
  });

  it('fails for a root that is not connected to the document', async () => {
    const detached = document.createElement('button');
    await expect(expectNoViolations(detached, { theme: 'dark' })).rejects.toThrow('not connected');
  });
});
