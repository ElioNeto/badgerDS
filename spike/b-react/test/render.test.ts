import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button, Dialog, Input, Tooltip } from '../src/index';
import { css, injectStyles } from '../src/styles';
import { checkTokens } from './tokens';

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
});

describe('spike CSS tokens', () => {
  it('declares each variable once with a neutral default and reads every value from them', () => {
    expect(checkTokens(css)).toEqual([]);
  });

  it('rejects a literal spacing mixed with a variable', () => {
    const bad = css.replace('padding: var(--bds-space);', 'padding: 3px var(--bds-space);');
    expect(bad).not.toBe(css);
    expect(checkTokens(bad).join(' ')).toMatch(/padding.*3px/);
  });

  it('rejects a literal border width and color', () => {
    const bad = css.replace('.bds-button, .bds-input { font: inherit; }', '.bds-button, .bds-input { font: inherit; border: 1px solid red; }');
    expect(bad).not.toBe(css);
    const found = checkTokens(bad).join(' ');
    expect(found).toMatch(/border.*1px/);
    expect(found).toMatch(/border.*red/);
  });

  it('rejects a fallback inside var(), an undeclared variable and a duplicate declaration', () => {
    expect(checkTokens(css.replace('var(--bds-radius)', 'var(--bds-radius, 4px)')).join(' ')).toMatch(/fallback/);
    expect(checkTokens(css.replace('var(--bds-radius)', 'var(--bds-nope)')).join(' ')).toMatch(/undeclared/);
    expect(checkTokens(css.replace('--bds-radius: 4px;', '--bds-radius: 4px; --bds-radius: 5px;')).join(' ')).toMatch(/declared twice/);
  });

  it('rejects a non-neutral default (brand color)', () => {
    expect(checkTokens(css.replace('--bds-color-focus: Highlight;', '--bds-color-focus: #0a7cff;')).join(' ')).toMatch(/neutral/);
  });
});
