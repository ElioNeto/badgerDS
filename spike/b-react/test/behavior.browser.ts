import { createElement, useState, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { createPortal } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { userEvent } from 'vitest/browser';
import { afterEach, describe, expect, it } from 'vitest';
import { Dialog, Input, Tooltip, type TouchedInput } from '../src/index';

let root: Root | null = null;
let host: HTMLElement | null = null;
function mount(tree: ReactElement): HTMLElement {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => root?.render(tree));
  return host;
}
afterEach(() => {
  root?.unmount();
  host?.remove();
  root = host = null;
});
const $ = (id: string) => document.getElementById(id) as HTMLElement;
const active = () => document.activeElement?.id ?? null;
const touched = (id: string) => ($(id) as HTMLInputElement & { touched: boolean }).touched;
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

describe('Input touched during mount', () => {
  it('a consumer ref callback already reads touched === false when it receives the element', () => {
    const seen: unknown[] = [];
    mount(createElement(Input, { ref: (el: TouchedInput | null) => void (el && seen.push(el.touched)) }));
    expect(seen).toEqual([false]);
  });
});

describe('Input touched', () => {
  const fixture = () =>
    createElement(
      'div',
      null,
      createElement('form', { id: 'a' }, createElement('button', { id: 'reset-a', type: 'reset' }, 'ra')),
      createElement('form', { id: 'b' }, createElement('button', { id: 'reset-b', type: 'reset' }, 'rb')),
      createElement(Input, { id: 'f', form: 'a', defaultValue: '' }),
    );

  it('follows the current form owner when the form attribute changes', async () => {
    mount(fixture());
    $('f').focus();
    $('f').blur();
    expect(touched('f')).toBe(true);
    $('f').setAttribute('form', 'b'); // owner changes after mount
    $('reset-a').click();
    expect(touched('f')).toBe(true); // the old owner's reset no longer concerns it
    $('reset-b').click();
    expect(touched('f')).toBe(false);
  });

  it('keeps touched when a LATER window listener cancels the reset', async () => {
    mount(fixture());
    await userEvent.type($('f'), 'x');
    $('f').blur();
    const cancel = (e: Event): void => e.preventDefault();
    window.addEventListener('reset', cancel); // runs after every listener on the form and the document
    try {
      $('reset-a').click();
      expect(touched('f')).toBe(true);
      expect(($('f') as HTMLInputElement).value).toBe('x');
    } finally {
      window.removeEventListener('reset', cancel);
    }
  });

  it('a synchronous reset of ANOTHER form inside the first handler does not change the outcome', async () => {
    mount(fixture());
    $('f').focus();
    $('f').blur();
    $('a').addEventListener('reset', () => $('reset-b').click(), { once: true });
    $('reset-a').click();
    expect(touched('f')).toBe(false); // a's own reset was effective; b's nested one is not ours
  });

  it('a nested reset of another form does not clear touched when ours is cancelled', async () => {
    mount(fixture());
    $('f').focus();
    $('f').blur();
    $('a').addEventListener('reset', (e) => {
      $('reset-b').click();
      e.preventDefault();
    }, { once: true });
    $('reset-a').click();
    expect(touched('f')).toBe(true);
  });

  it('keeps touched (and the value) when the reset is cancelled', async () => {
    mount(fixture());
    await userEvent.type($('f'), 'x');
    $('f').blur();
    $('a').addEventListener('reset', (e) => e.preventDefault());
    $('reset-a').click();
    expect(touched('f')).toBe(true);
    expect(($('f') as HTMLInputElement).value).toBe('x');
  });

  it('clears touched on an effective reset and the platform resets the value', async () => {
    mount(fixture());
    await userEvent.type($('f'), 'x');
    $('f').blur();
    $('reset-a').click();
    expect(touched('f')).toBe(false);
    expect(($('f') as HTMLInputElement).value).toBe('');
  });
});

describe('Dialog Tab cycle', () => {
  function DialogApp({ children, extra }: { children: ReactElement; extra?: ReactElement }) {
    const [open, setOpen] = useState(false);
    return createElement(
      'div',
      null,
      createElement('button', { id: 'trigger', type: 'button', onClick: () => setOpen(true) }, 'open'),
      createElement('button', { id: 'outside', type: 'button' }, 'outside'),
      createElement(Dialog, { open, onClose: () => setOpen(false) }, children),
      extra,
    );
  }
  const btn = (id: string, props: Record<string, unknown> = {}) => createElement('button', { id, type: 'button', ...props }, id);

  it('wraps on both effective edges even with a visibility:hidden last button', async () => {
    mount(createElement(DialogApp, null, createElement('div', null, btn('first'), btn('last'), btn('ghost', { style: { visibility: 'hidden' } }))));
    $('trigger').focus();
    await tick(); // React flushes the focus update in a microtask
    await userEvent.keyboard('{Enter}');
    expect(active()).toBe('first');
    await userEvent.keyboard('{Tab}');
    expect(active()).toBe('last');
    await userEvent.keyboard('{Tab}');
    expect(active()).toBe('first');
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(active()).toBe('last');
  });

  it('follows a positive tabindex for the effective edges', async () => {
    mount(createElement(DialogApp, null, createElement('div', null, btn('dom-first'), btn('dom-last', { tabIndex: 1 }))));
    $('trigger').focus();
    await tick(); // React flushes the focus update in a microtask
    await userEvent.keyboard('{Enter}');
    expect(active()).toBe('dom-first');
    // effective order: dom-last (tabindex 1), then dom-first: Tab from the effective last wraps to the effective first
    await userEvent.keyboard('{Tab}');
    expect(active()).toBe('dom-last');
    await userEvent.keyboard('{Shift>}{Tab}{/Shift}');
    expect(active()).toBe('dom-first');
  });

  it('ignores a Tab that bubbled from a React portal', async () => {
    const portalTarget = document.createElement('div');
    document.body.append(portalTarget);
    try {
      mount(
        createElement(
          DialogApp,
          null,
          createElement('div', null, btn('only'), createPortal(createElement('button', { id: 'in-portal', type: 'button' }, 'p'), portalTarget)),
        ),
      );
      $('trigger').focus();
      await userEvent.keyboard('{Enter}');
      // a portal child of an open modal dialog is inert to Tab/click in the platform; the key event comes from outside the dialog DOM
      const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      $('in-portal').dispatchEvent(event);
      await tick();
      expect(event.defaultPrevented).toBe(false);
    } finally {
      portalTarget.remove();
    }
  });
});

describe('Dialog onClose', () => {
  it('fires for a user Esc but not when the open prop becomes false', async () => {
    const closes: number[] = [];
    const view = (open: boolean) => createElement(Dialog, { open, onClose: () => closes.push(1) }, createElement('button', { id: 'in', type: 'button' }, 'in'));
    mount(view(true));
    await tick();
    expect(document.querySelector('dialog')?.open).toBe(true);
    flushSync(() => root?.render(view(false)));
    await new Promise<void>((r) => setTimeout(r, 100)); // the platform queues the close event
    expect(document.querySelector('dialog')?.open).toBe(false);
    expect(closes).toEqual([]);

    flushSync(() => root?.render(view(true)));
    await tick();
    expect(document.querySelector('dialog')?.open).toBe(true);
    await userEvent.keyboard('{Escape}');
    await tick();
    expect(document.querySelector('dialog')?.open).toBe(false);
    expect(closes).toEqual([1]);
  });
});

describe('Dialog onClose with quick prop sequences', () => {
  it('true/false/true/false before the browser delivers any close event: zero onClose, then one for Esc', async () => {
    const closes: number[] = [];
    const view = (open: boolean) => createElement(Dialog, { open, onClose: () => closes.push(1) }, createElement('button', { id: 'in', type: 'button' }, 'in'));
    mount(view(true));
    flushSync(() => root?.render(view(false)));
    flushSync(() => root?.render(view(true)));
    flushSync(() => root?.render(view(false)));
    expect(document.querySelector('dialog')?.open).toBe(false);
    await new Promise<void>((r) => setTimeout(r, 100)); // both queued close events are delivered here
    expect(closes).toEqual([]);

    flushSync(() => root?.render(view(true)));
    await tick();
    await userEvent.keyboard('{Escape}');
    await tick();
    expect(closes).toEqual([1]);
  });
});

describe('Tooltip', () => {
  const tip = (props: Record<string, unknown> = {}) =>
    createElement(
      'div',
      null,
      createElement('button', { id: 'before', type: 'button' }, 'before'),
      createElement(Tooltip, { content: 'hint', ...props, children: createElement('button', { id: 'trigger', type: 'button' }, 'trigger') as ReactElement<{ 'aria-describedby'?: string }> }),
      createElement('button', { id: 'after', type: 'button' }, 'after'),
    );
  const visible = () => {
    const el = document.querySelector<HTMLElement>('[role=tooltip]');
    return !!el && !el.hidden;
  };

  it('stays while focus holds after the pointer leaves, and while hover holds after blur', async () => {
    mount(tip());
    $('trigger').focus();
    await tick(); // React flushes the focus update in a microtask
    await userEvent.hover($('trigger'));
    await userEvent.unhover($('trigger'));
    expect(visible()).toBe(true); // focus still on the trigger
    await userEvent.hover($('trigger'));
    $('trigger').blur();
    await tick();
    await tick();
    expect(visible()).toBe(true); // hover still active
    await userEvent.unhover($('trigger'));
    expect(visible()).toBe(false);
  });

  it('Esc is only taken when the key comes from the trigger context', async () => {
    let outsideEscape = false;
    mount(tip());
    document.addEventListener('keydown', () => (outsideEscape = true), { once: true });
    await userEvent.hover($('trigger')); // hover only, focus elsewhere
    $('after').focus();
    await tick();
    expect(visible()).toBe(true);
    await userEvent.keyboard('{Escape}');
    expect(outsideEscape).toBe(true); // not stopped
    expect(visible()).toBe(true); // not dismissed by a key from elsewhere
    await userEvent.unhover($('trigger'));
    $('trigger').focus();
    await tick(); // React flushes the focus update in a microtask
    expect(visible()).toBe(true);
    await userEvent.keyboard('{Escape}');
    expect(visible()).toBe(false);
  });

  it('composes the consumer handlers with the internal ones', async () => {
    const calls: string[] = [];
    mount(tip({ onFocus: () => calls.push('focus'), onBlur: () => calls.push('blur'), onMouseEnter: () => calls.push('enter'), onMouseLeave: () => calls.push('leave') }));
    $('trigger').focus();
    await tick(); // React flushes the focus update in a microtask
    expect(visible()).toBe(true);
    $('trigger').blur();
    await tick();
    await userEvent.hover($('trigger'));
    expect(visible()).toBe(true);
    await userEvent.unhover($('trigger'));
    expect(visible()).toBe(false);
    expect(calls).toEqual(['focus', 'blur', 'enter', 'leave']);
  });
});
