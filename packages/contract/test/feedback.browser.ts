import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../react/src/base.css';
import { createComponent, type Type } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { BdsBanner, BdsSkeleton, BdsToastRegion } from '../../angular/test/navigation-components';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished, vi } from 'vitest';
import { commands, userEvent } from 'vitest/browser';
import { Banner } from '../../react/src/banner';
import { Skeleton } from '../../react/src/skeleton';
import { ToastRegion } from '../../react/src/toast';
import { expectNoViolations } from '../../react/test/axe';

type Kind = 'toast' | 'banner' | 'skeleton';
async function mount(framework: string, kind: Kind, initial: Record<string, unknown>) {
  const host = document.body.appendChild(document.createElement('div'));
  const events: string[] = [];
  let update: (props: Record<string, unknown>) => void;
  let settle: () => void;
  if (framework === 'React') {
    const root = createRoot(host);
    let current: Record<string, unknown> = {};
    update = props => flushSync(() => {
      current = { ...current, ...props };
      if (kind === 'toast') root.render(createElement(ToastRegion, { toasts: [], ...current, onDismiss: id => events.push(`dismiss:${id}`), onAction: id => events.push(`action:${id}`) }));
      else if (kind === 'banner') root.render(createElement(Banner, { message: 'Message', ...current, onDismiss: () => events.push('dismiss') }));
      else root.render(createElement(Skeleton, { label: 'Loading', ...current }));
    });
    settle = () => flushSync(() => {});
    onTestFinished(() => { root.unmount(); host.remove(); });
  } else {
    const app = await createApplication();
    const components: Record<Kind, Type<BdsBanner | BdsSkeleton | BdsToastRegion>> = { toast: BdsToastRegion, banner: BdsBanner, skeleton: BdsSkeleton };
    const component = components[kind];
    const ref = createComponent(component, { hostElement: host, environmentInjector: app.injector });
    if (ref.instance instanceof BdsToastRegion) {
      ref.instance.dismissed.subscribe(id => events.push(`dismiss:${id}`));
      ref.instance.actionTriggered.subscribe(id => events.push(`action:${id}`));
    } else if (ref.instance instanceof BdsBanner) ref.instance.dismissed.subscribe(() => events.push('dismiss'));
    app.attachView(ref.hostView);
    update = props => { for (const [name, value] of Object.entries(props)) { ref.setInput(name, value); } app.tick(); };
    settle = () => app.tick();
    onTestFinished(() => { app.destroy(); host.remove(); });
  }
  update(initial);
  return { host, events, update, settle };
}

for (const framework of ['React', 'Angular']) {
  it(`${framework}: one live region contains each newly added toast once`, async () => {
    const { host, events, update } = await mount(framework, 'toast', { toasts: [] });
    const region = host.querySelector('[aria-live]')!;
    expect(region.getAttribute('aria-live')).toBe('polite');
    update({ toasts: [{ id: 'a', message: 'Saved', actionLabel: 'Undo' }, { id: 'b', message: 'Updated' }] });
    expect(host.querySelectorAll('[aria-live]')).toHaveLength(1);
    expect(region.querySelectorAll('.bds-toast')).toHaveLength(2);
    expect(region.textContent?.match(/Saved/g)).toHaveLength(1);
    expect(region.textContent?.match(/Updated/g)).toHaveLength(1);
    await expectNoViolations(host, { theme: 'dark' });
    await userEvent.click(region.querySelector('button')!);
    expect(events).toEqual(['action:a']);
  });

  it(`${framework}: automatic toast dismissal waits at least five seconds and pauses for focus`, async () => {
    const { host, events, update, settle } = await mount(framework, 'toast', { toasts: [], autoDismiss: true });
    vi.useFakeTimers();
    onTestFinished(() => { vi.useRealTimers(); });
    update({ toasts: [{ id: 'a', message: 'Saved', actionLabel: 'Undo', durationMs: 1 }] });
    const button = host.querySelector<HTMLButtonElement>('button')!;
    flushSync(() => button.focus()); settle();
    vi.advanceTimersByTime(10000); settle();
    expect(events).toEqual([]);
    flushSync(() => button.blur()); settle();
    vi.advanceTimersByTime(4999); settle();
    expect(events).toEqual([]);
    vi.advanceTimersByTime(1); settle();
    expect(events).toEqual(['dismiss:a']);
  });

  it(`${framework}: hovering pauses dismissal and a persistent toast does not expire`, async () => {
    const { host, events, update, settle } = await mount(framework, 'toast', { toasts: [], autoDismiss: true });
    vi.useFakeTimers();
    onTestFinished(() => { vi.useRealTimers(); });
    update({ toasts: [{ id: 'a', message: 'Saved', durationMs: 1 }, { id: 'b', message: 'Keep', durationMs: null }] });
    const item = host.querySelector<HTMLElement>('.bds-toast')!;
    await userEvent.hover(item); settle();
    vi.advanceTimersByTime(10000); settle();
    expect(events).toEqual([]);
    await userEvent.unhover(item); settle();
    vi.advanceTimersByTime(5000); settle();
    expect(events).toEqual(['dismiss:a']);
  });

  it(`${framework}: replacing equivalent toast objects preserves the running timer`, async () => {
    const { events, update, settle } = await mount(framework, 'toast', { toasts: [], autoDismiss: true });
    vi.useFakeTimers();
    onTestFinished(() => { vi.useRealTimers(); });
    update({ toasts: [{ id: 'a', message: 'Saved' }] });
    vi.advanceTimersByTime(4000); settle();
    update({ toasts: [{ id: 'a', message: 'Saved' }] });
    vi.advanceTimersByTime(999); settle();
    expect(events).toEqual([]);
    vi.advanceTimersByTime(1); settle();
    expect(events).toEqual(['dismiss:a']);
  });

  it(`${framework}: banner maps error to alert and dismisses on request`, async () => {
    const { host, events } = await mount(framework, 'banner', { message: 'Problem', tone: 'error', dismissible: true, dismissLabel: 'Dismiss' });
    expect(host.querySelector('[role=alert]')?.textContent).toBe('Problem');
    await expectNoViolations(host, { theme: 'dark' });
    await userEvent.click(host.querySelector('button')!);
    expect(events).toEqual(['dismiss']);
  });

  it(`${framework}: an informational banner is a status`, async () => {
    const { host } = await mount(framework, 'banner', { message: 'Ready', tone: 'info' });
    expect(host.querySelector('[role=status]')?.textContent).toBe('Ready');
    expect(host.querySelector('[role=alert]')).toBeNull();
  });

  it(`${framework}: skeleton exposes busy and disables animation for reduced motion`, async () => {
    const { host } = await mount(framework, 'skeleton', { label: 'Loading', shape: 'circle' });
    const group = host.querySelector('[aria-busy=true]')!;
    expect(group.getAttribute('aria-label')).toBe('Loading');
    const shape = host.querySelector<HTMLElement>('.bds-skeleton__shape')!;
    expect(shape.getAttribute('aria-hidden')).toBe('true');
    await commands.emulateReducedMotion('reduce');
    try { expect(getComputedStyle(shape).animationName).toBe('none'); }
    finally { await commands.emulateReducedMotion('no-preference'); }
    await expectNoViolations(host, { theme: 'dark' });
  });
}
