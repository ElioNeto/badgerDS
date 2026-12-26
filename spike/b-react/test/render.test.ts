import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button, Dialog, Input, Tooltip } from '../src/index';
import { css, injectStyles } from '../src/styles';

describe('static markup', () => {
  it('Tooltip: aria-describedby on the trigger points to a real tooltip id in the same scope, hidden at rest', () => {
    const html = renderToStaticMarkup(createElement(Tooltip, { content: 'hint' }, createElement('button', { id: 't' }, 'x')));
    const ref = /aria-describedby="([^"]+)"/.exec(html)?.[1];
    expect(ref).toBeTruthy();
    expect(html).toContain(`id="${ref}"`);
    expect(html).toMatch(/role="tooltip"[^>]*hidden|hidden[^>]*role="tooltip"/);
  });

  it('Tooltip keeps the trigger own aria-describedby', () => {
    const html = renderToStaticMarkup(createElement(Tooltip, { content: 'hint' }, createElement('button', { 'aria-describedby': 'mine' }, 'x')));
    expect(html).toMatch(/aria-describedby="mine [^"]+"/);
  });

  it('Input renders a native input with the form attributes', () => {
    const html = renderToStaticMarkup(createElement(Input, { name: 'n', required: true, disabled: true, defaultValue: 'v' }));
    expect(html).toMatch(/^<input /);
    for (const part of ['name="n"', 'required=""', 'disabled=""', 'value="v"']) expect(html).toContain(part);
  });

  it('Dialog is closed (no open attribute) even when open is requested: showModal opens it, never the attribute', () => {
    const html = renderToStaticMarkup(createElement(Dialog, { open: true }, 'c'));
    expect(html).toMatch(/^<dialog /);
    expect(html).not.toMatch(/\sopen/);
  });

  it('Button is a native button', () => {
    expect(renderToStaticMarkup(createElement(Button, { type: 'reset' }, 'r'))).toMatch(/^<button [^>]*type="reset"/);
  });
});

describe('injectStyles', () => {
  it('injects one style element and is idempotent', () => {
    const appended: unknown[] = [];
    const doc = {
      getElementById: (id: string) => appended.find((s) => (s as { id: string }).id === id) ?? null,
      createElement: () => ({ id: '', textContent: '' }),
      head: { append: (s: unknown) => appended.push(s) },
    } as unknown as Document;
    injectStyles(doc);
    injectStyles(doc);
    expect(appended).toHaveLength(1);
    expect((appended[0] as { textContent: string }).textContent).toBe(css);
  });

  it('uses no hard-coded color value outside system colors and variables', () => {
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
  });
});
