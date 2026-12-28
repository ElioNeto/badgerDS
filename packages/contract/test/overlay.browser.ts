import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../react/src/base.css';
import { Component, createComponent, signal } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { BdsDialog, BdsMenu, BdsTooltip } from '../../angular/test/navigation-components';
import { createElement, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { Dialog } from '../../react/src/dialog';
import { Tooltip } from '../../react/src/tooltip';
import { Menu } from '../../react/src/menu';
import { expectNoViolations } from '../../react/test/axe';

class AngularFixture { readonly outer = signal(false); readonly inner = signal(false); modal = true; }
Component({ selector: 'overlay-test', imports: [BdsDialog, BdsMenu, BdsTooltip], template: `
  <button type="button" data-open (click)="outer.set(true)">Open</button>
  <bds-menu label="Actions" [items]="[{value: 'open', label: 'Open dialog'}]" (selected)="outer.set(true)" />
  <bds-dialog [open]="outer()" [modal]="modal" labelledBy="angular-outer" (closeRequested)="outer.set(false)">
    <h2 id="angular-outer">Outer</h2>
    <bds-tooltip content="Helpful text"><button type="button" data-help>Help</button></bds-tooltip>
    <button type="button" data-nested (click)="inner.set(true)">Nested</button>
    <button type="button" data-last (click)="outer.set(false)">Close</button>
    <bds-dialog [open]="inner()" labelledBy="angular-inner" (closeRequested)="inner.set(false)">
      <h2 id="angular-inner">Inner</h2><button type="button" (click)="inner.set(false)">Close inner</button>
    </bds-dialog>
  </bds-dialog>
` })(AngularFixture);

function ReactFixture({ modal }: Readonly<{ modal: boolean }>) {
  const [outer, setOuter] = useState(false);
  const [inner, setInner] = useState(false);
  return createElement('div', null,
    createElement('button', { type: 'button', 'data-open': true, onClick: () => setOuter(true) }, 'Open'),
    createElement(Menu, { label: 'Actions', items: [{ value: 'open', label: 'Open dialog' }], onSelect: () => setOuter(true) }),
    createElement(Dialog, { open: outer, modal, labelledBy: 'react-outer', onCloseRequested: () => setOuter(false), children: [
      createElement('h2', { id: 'react-outer' }, 'Outer'),
      createElement(Tooltip, { content: 'Helpful text', children: createElement('button', { type: 'button', 'data-help': true, 'aria-describedby': undefined }, 'Help') }),
      createElement('button', { type: 'button', 'data-nested': true, onClick: () => setInner(true) }, 'Nested'),
      createElement('button', { type: 'button', 'data-last': true, onClick: () => setOuter(false) }, 'Close'),
      createElement(Dialog, { open: inner, labelledBy: 'react-inner', onCloseRequested: () => setInner(false), children: [
        createElement('h2', { id: 'react-inner' }, 'Inner'), createElement('button', { type: 'button', onClick: () => setInner(false) }, 'Close inner')] })] }));
}

async function mount(framework: string, modal = true) {
  const host = document.body.appendChild(document.createElement('div'));
  if (framework === 'React') {
    const root = createRoot(host);
    flushSync(() => root.render(createElement(ReactFixture, { modal })));
    onTestFinished(() => { root.unmount(); host.remove(); });
    return { host, settle: async () => {} };
  }
  const app = await createApplication();
  const ref = createComponent(AngularFixture, { hostElement: host, environmentInjector: app.injector });
  ref.instance.modal = modal;
  app.attachView(ref.hostView);
  const settle = async () => { app.tick(); await app.whenStable(); };
  await settle();
  onTestFinished(() => { app.destroy(); host.remove(); });
  return { host, settle };
}

for (const framework of ['React', 'Angular']) {
  it(`${framework}: nested dialogs, scroll locking and tooltip Escape`, async () => {
    const initialOverflow = document.documentElement.style.overflow;
    const { host, settle } = await mount(framework);
    const opener = host.querySelector<HTMLButtonElement>('[data-open]')!;
    await userEvent.click(opener); await settle();
    const dialogs = host.querySelectorAll<HTMLDialogElement>('dialog');
    expect(dialogs[0].matches(':modal')).toBe(true);
    expect(document.documentElement.style.overflow).toBe('hidden');
    const help = host.querySelector<HTMLButtonElement>('[data-help]')!;
    const last = host.querySelector<HTMLButtonElement>('[data-last]')!;
    last.focus(); await userEvent.tab(); await settle();
    expect(document.activeElement).toBe(help);
    await userEvent.tab({ shift: true }); await settle();
    expect(document.activeElement).toBe(last);
    help.focus(); await settle();
    const tooltip = host.querySelector<HTMLElement>('[role=tooltip]')!;
    await expect.element(page.elementLocator(tooltip)).toBeVisible();
    expect(help.getAttribute('aria-describedby')).toContain(tooltip.id);
    await expectNoViolations(dialogs[0], { theme: 'dark' });
    await userEvent.keyboard('{Escape}'); await settle();
    await expect.element(page.elementLocator(tooltip)).not.toBeVisible();
    expect(dialogs[0].open).toBe(true);
    const nested = host.querySelector<HTMLButtonElement>('[data-nested]')!;
    await userEvent.click(nested); await settle();
    expect(dialogs[1].matches(':modal')).toBe(true);
    await userEvent.keyboard('{Escape}'); await settle();
    expect(dialogs[1].open).toBe(false);
    expect(dialogs[0].open).toBe(true);
    expect(document.activeElement).toBe(nested);
    expect(document.documentElement.style.overflow).toBe('hidden');
    await userEvent.keyboard('{Escape}'); await settle();
    expect(dialogs[0].open).toBe(false);
    expect(document.activeElement).toBe(opener);
    expect(document.documentElement.style.overflow).toBe(initialOverflow);
  });

  it(`${framework}: tooltip remains visible while hovered and Escape dismisses it`, async () => {
    const { host, settle } = await mount(framework);
    await userEvent.click(host.querySelector<HTMLButtonElement>('[data-open]')!); await settle();
    const help = host.querySelector<HTMLButtonElement>('[data-help]')!;
    await userEvent.hover(help); await settle();
    const tooltip = host.querySelector<HTMLElement>('[role=tooltip]')!;
    await expect.element(page.elementLocator(tooltip)).toBeVisible();
    await userEvent.hover(tooltip); await settle();
    await expect.element(page.elementLocator(tooltip)).toBeVisible();
    host.querySelector<HTMLButtonElement>('[data-nested]')!.focus();
    await userEvent.keyboard('{Escape}'); await settle();
    await expect.element(page.elementLocator(tooltip)).not.toBeVisible();
    expect(host.querySelector<HTMLDialogElement>('dialog')!.open).toBe(true);
  });

  it(`${framework}: a dialog opened from a menu returns focus to the menu trigger`, async () => {
    const { host, settle } = await mount(framework);
    const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!;
    await userEvent.click(trigger); await settle();
    await new Promise(resolve => requestAnimationFrame(resolve));
    await userEvent.keyboard('{Enter}'); await settle();
    expect(host.querySelector<HTMLDialogElement>('dialog')!.matches(':modal')).toBe(true);
    await userEvent.keyboard('{Escape}'); await settle();
    expect(host.querySelector<HTMLDialogElement>('dialog')!.open).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it(`${framework}: closing through a button restores the previous scroll style`, async () => {
    const original = document.documentElement.style.overflow;
    const { host, settle } = await mount(framework);
    await userEvent.click(host.querySelector<HTMLButtonElement>('[data-open]')!); await settle();
    expect(document.documentElement.style.overflow).toBe('hidden');
    const close = host.querySelector<HTMLButtonElement>('[data-last]')!;
    await userEvent.click(close); await settle();
    expect(document.documentElement.style.overflow).toBe(original);
  });

  it(`${framework}: a nonmodal dialog leaves the background interactive and scrollable`, async () => {
    const original = document.documentElement.style.overflow;
    const { host, settle } = await mount(framework, false);
    const opener = host.querySelector<HTMLButtonElement>('[data-open]')!;
    await userEvent.click(opener); await settle();
    const dialog = host.querySelector<HTMLDialogElement>('dialog')!;
    expect(dialog.open).toBe(true);
    expect(dialog.matches(':modal')).toBe(false);
    expect(document.documentElement.style.overflow).toBe(original);
    opener.focus();
    expect(document.activeElement).toBe(opener);
  });
}
