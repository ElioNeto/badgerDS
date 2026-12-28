import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../react/src/base.css';
import { createComponent, type Type } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { BdsMenu, BdsTabs } from '../../angular/test/navigation-components';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished } from 'vitest';
import { userEvent } from 'vitest/browser';
import { Menu } from '../../react/src/menu';
import { Tabs } from '../../react/src/tabs';
import { expectNoViolations } from '../../react/test/axe';

const tabs = [{ value: 'one', label: 'First', content: 'One' }, { value: 'two', label: 'Second', content: 'Two' }, { value: 'three', label: 'Third', content: 'Three' }];
const items = [{ value: 'edit', label: 'Edit' }, { value: 'copy', label: 'Copy', disabled: true }, { value: 'archive', label: 'Archive' }];

async function mount(framework: string, kind: 'tabs' | 'menu', inputs: Record<string, unknown>) {
  const host = document.body.appendChild(document.createElement('div'));
  const events: string[] = [];
  if (framework === 'React') {
    const root = createRoot(host);
    const callback = (value: string) => events.push(value);
    flushSync(() => root.render(kind === 'tabs'
      ? createElement(Tabs, { label: 'Sections', tabs, onChanged: callback, ...inputs })
      : createElement(Menu, { label: 'Actions', items, onSelect: callback, ...inputs })));
    onTestFinished(() => { root.unmount(); host.remove(); });
    return { host, events, settle: async () => {} };
  }
  const app = await createApplication();
  const component = (kind === 'tabs' ? BdsTabs : BdsMenu) as Type<BdsTabs | BdsMenu>;
  const ref = createComponent(component, { hostElement: host, environmentInjector: app.injector });
  const initial = kind === 'tabs' ? { label: 'Sections', tabs, ...inputs } : { label: 'Actions', items, ...inputs };
  for (const [name, value] of Object.entries(initial)) ref.setInput(name, value);
  if (ref.instance instanceof BdsTabs) ref.instance.changed.subscribe(value => events.push(value));
  else ref.instance.selected.subscribe(value => events.push(value));
  app.attachView(ref.hostView);
  const settle = async () => { app.tick(); await app.whenStable(); };
  await settle();
  onTestFinished(() => { app.destroy(); host.remove(); });
  return { host, events, settle };
}

for (const framework of ['React', 'Angular']) {
  it(`${framework}: tabs automatic and manual keyboard navigation`, async () => {
    for (const activation of ['automatic', 'manual']) {
      const { host, events, settle } = await mount(framework, 'tabs', { activation });
      const buttons = host.querySelectorAll<HTMLButtonElement>('[role=tab]');
      buttons[0].focus();
      await userEvent.keyboard('{ArrowRight}'); await settle();
      expect(document.activeElement).toBe(buttons[1]);
      expect(buttons[1].getAttribute('aria-selected')).toBe(String(activation === 'automatic'));
      if (activation === 'manual') { await userEvent.keyboard('{Enter}'); await settle(); }
      expect(buttons[1].getAttribute('aria-selected')).toBe('true');
      const panel = host.querySelector<HTMLElement>(`#${CSS.escape(buttons[1].getAttribute('aria-controls')!)}`)!;
      expect(panel.hidden).toBe(false);
      expect(panel.getAttribute('aria-labelledby')).toBe(buttons[1].id);
      await expectNoViolations(host, { theme: 'dark' });
      expect(events).toEqual(['two']);
      await userEvent.keyboard('{End}'); await settle();
      expect(document.activeElement).toBe(buttons[2]);
      await userEvent.keyboard('{Home}'); await settle();
      expect(document.activeElement).toBe(buttons[0]);
      host.remove();
    }
  });

  it(`${framework}: menu navigation includes disabled items and Escape restores focus`, async () => {
    const { host, events, settle } = await mount(framework, 'menu', {});
    const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!;
    trigger.focus(); await userEvent.keyboard('{ArrowDown}'); await settle();
    await new Promise(resolve => requestAnimationFrame(resolve));
    const choices = host.querySelectorAll<HTMLButtonElement>('[role=menuitem]');
    expect(document.activeElement).toBe(choices[0]);
    await userEvent.keyboard('{ArrowDown}'); await settle();
    await new Promise(resolve => requestAnimationFrame(resolve));
    expect(document.activeElement).toBe(choices[1]);
    expect(choices[1].getAttribute('aria-disabled')).toBe('true');
    await expectNoViolations(host, { theme: 'dark' });
    await userEvent.keyboard('{Enter}'); await settle();
    expect(events).toEqual([]);
    await userEvent.keyboard('a'); await settle();
    await new Promise(resolve => requestAnimationFrame(resolve));
    expect(document.activeElement).toBe(choices[2]);
    await userEvent.keyboard('{Escape}'); await settle();
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it(`${framework}: a controlled tab emits the requested change while the owner retains its value`, async () => {
    const { host, events, settle } = await mount(framework, 'tabs', { value: 'one', activation: 'manual' });
    const buttons = host.querySelectorAll<HTMLButtonElement>('[role=tab]');
    buttons[0].focus(); await userEvent.keyboard('{ArrowRight}{Enter}'); await settle();
    expect(events).toEqual(['two']);
    expect(buttons[0].getAttribute('aria-selected')).toBe('true');
    expect(buttons[1].getAttribute('aria-selected')).toBe('false');
  });

  it(`${framework}: activating an enabled menu item emits its value and restores focus`, async () => {
    const { host, events, settle } = await mount(framework, 'menu', {});
    const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!;
    trigger.focus(); await userEvent.keyboard('{ArrowUp}'); await settle();
    await new Promise(resolve => requestAnimationFrame(resolve));
    await userEvent.keyboard('{Enter}'); await settle();
    expect(events).toEqual(['archive']);
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it(`${framework}: Tab leaves the menu for the next control`, async () => {
    const { host, settle } = await mount(framework, 'menu', {});
    const next = document.body.appendChild(document.createElement('button'));
    onTestFinished(() => next.remove());
    const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!;
    trigger.focus(); await userEvent.keyboard('{ArrowDown}'); await settle();
    await new Promise(resolve => requestAnimationFrame(resolve));
    await userEvent.tab(); await settle();
    expect(document.activeElement).toBe(next);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it(`${framework}: Shift+Tab leaves the menu for its preceding trigger`, async () => {
    const previous = document.body.appendChild(document.createElement('button'));
    onTestFinished(() => previous.remove());
    const { host, settle } = await mount(framework, 'menu', {});
    const trigger = host.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!;
    trigger.focus(); await userEvent.keyboard('{ArrowDown}'); await settle();
    await new Promise(resolve => requestAnimationFrame(resolve));
    await userEvent.tab({ shift: true }); await settle();
    expect(document.activeElement).toBe(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });
}
