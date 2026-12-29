import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../react/src/base.css';
import { createComponent, type ComponentRef } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { BdsSessionList, BdsStateIndicator } from '../../angular/test/session-list-state-indicator-components';
import { SessionList, type SessionListProps } from '../../react/src/session-list';
import { StateIndicator, type StateIndicatorProps } from '../../react/src/state-indicator';
import { expectNoViolations } from '../../react/test/axe';
import { contract as sessions } from '../src/components/session-list.contract';
import { contract as indicator } from '../src/components/state-indicator.contract';
import { focusRing, focusedPart, performDomStep, readAria } from '../src/dom';
import { runParity } from '../src/parity';
import type { Adapter, ComponentContract, EmittedEvent, JsonValue } from '../src/types';

type Framework = 'React' | 'Angular';

function fixture(framework: Framework, contract: ComponentContract, container: HTMLElement | ShadowRoot = document.body) {
  const isList = contract === sessions;
  let host: HTMLElement;
  let update: (props: Record<string, JsonValue>) => void;
  const events: EmittedEvent[] = [];
  function locate(part: string) {
    const selectors: Record<string, string> = {
      root: isList ? 'section' : '.bds-state-indicator', message: 'output, [role="status"]',
      first: 'li:first-child button', second: 'li:nth-child(2) button',
      status: 'output, [role="status"]', action: 'button',
    };
    return host.querySelector<HTMLElement>(selectors[part]);
  }
  const record = (detail: { id: string }) => { events.push({ name: isList ? 'sessionSelect' : 'action', detail }); };
  const adapter: Adapter = {
    async mount(initial) {
      host = container.appendChild(container.ownerDocument.createElement('div'));
      events.length = 0;
      let destroy: () => void;
      if (framework === 'React') {
        const root = createRoot(host);
        let current = initial;
        update = next => {
          current = { ...current, ...next };
          flushSync(() => root.render(isList
            ? createElement(SessionList, { ...(current as unknown as SessionListProps), onSessionSelect: record })
            : createElement(StateIndicator, { ...(current as unknown as StateIndicatorProps), onAction: record })));
        };
        destroy = () => root.unmount();
      } else {
        const app = await createApplication();
        const options = { environmentInjector: app.injector, hostElement: host };
        let ref: ComponentRef<BdsSessionList> | ComponentRef<BdsStateIndicator>;
        if (isList) {
          ref = createComponent(BdsSessionList, options);
          ref.instance.sessionSelect.subscribe(record);
        } else {
          ref = createComponent(BdsStateIndicator, options);
          ref.instance.action.subscribe(record);
        }
        app.attachView(ref.hostView);
        update = next => {
          for (const [key, value] of Object.entries(next)) ref.setInput(key, value);
          app.tick();
        };
        destroy = () => app.destroy();
      }
      update(initial);
      return { unmount() { destroy(); host.remove(); } };
    },
    async act(step) {
      if (step.kind === 'setProps') update(step.props);
      else await performDomStep(step, locate);
    },
    observe() {
      const status = locate('status')!;
      const value: JsonValue = isList
        ? { rows: [...host.querySelectorAll('.bds-session-list__summary > :first-child')].map(row => row.textContent!), message: status.textContent! }
        : { name: status.firstElementChild!.textContent!, label: status.lastElementChild!.textContent!, badge: status.querySelector<HTMLElement>('[data-state]')?.dataset.state ?? null };
      return { value, focus: focusedPart(contract, locate), aria: readAria(contract, locate, host), events };
    },
  };
  return { adapter, locate, host: () => host, update: (props: Record<string, JsonValue>) => update(props), events };
}

for (const contract of [sessions, indicator]) {
  it(`${contract.name} meets its contract in both frameworks`, async () => {
    expect(await runParity(contract, { React: fixture('React', contract).adapter, Angular: fixture('Angular', contract).adapter })).toEqual([]);
  });
}

const untrusted = '<b>literal</b> javascript:example \u001b]2;title\u0007';
for (const framework of ['React', 'Angular'] as const) {
  it.each(['document', 'shadow root', 'adopted shadow root'] as const)(
    `${framework} restores row focus in an iframe %s`, async tree => {
      const frame = document.body.appendChild(document.createElement('iframe'));
      onTestFinished(() => { frame.remove(); window.focus(); });
      const doc = frame.contentDocument!;
      const hostDocument = tree === 'adopted shadow root' ? document : doc;
      const host = hostDocument.createElement('div');
      const shadow = tree === 'document' ? null : host.attachShadow({ mode: 'open' });
      doc.body.appendChild(host);
      const scope = shadow ?? doc;
      const view = fixture(framework, sessions, shadow ?? host);
      const rows = [{ id: 'a', label: 'First' }, { id: 'b', label: 'Next' }];
      const handle = await view.adapter.mount({ sessions: rows, label: 'Sessions', emptyLabel: 'None' });
      onTestFinished(() => handle.unmount());
      const [first, next] = view.host().querySelectorAll('button');
      first.focus();
      expect(document.activeElement).toBe(frame);
      expect(scope.activeElement).toBe(first);
      view.update({ sessions: [rows[1]] });
      expect(scope.activeElement).toBe(next);
    },
  );

  it.each(['parent document', 'same shadow root'] as const)(
    `${framework} preserves focus sent to the %s by a removed row's blur handler`, async destination => {
      const frame = document.body.appendChild(document.createElement('iframe'));
      onTestFinished(() => { frame.remove(); window.focus(); });
      const doc = frame.contentDocument!;
      // With body as host, document.activeElement alone cannot distinguish the two buttons.
      const shadow = doc.body.attachShadow({ mode: 'open' });
      const outside = destination === 'parent document'
        ? document.body.appendChild(document.createElement('button'))
        : shadow.appendChild(doc.createElement('button'));
      onTestFinished(() => outside.remove());
      const view = fixture(framework, sessions, shadow);
      const rows = [{ id: 'a', label: 'First' }, { id: 'b', label: 'Next' }];
      const handle = await view.adapter.mount({ sessions: rows, label: 'Sessions', emptyLabel: 'None' });
      onTestFinished(() => handle.unmount());
      const first = view.host().querySelector('button')!;
      first.focus();
      expect(shadow.activeElement).toBe(first);
      expect(doc.activeElement).toBe(doc.body);
      first.addEventListener('blur', () => outside.focus(), { once: true });
      view.update({ sessions: [rows[1]] });
      const scope = destination === 'parent document' ? document : shadow;
      expect(scope.activeElement).toBe(outside);
    },
  );
  it.each(['redirected', 'released'] as const)(
    `${framework} handles %s focus during loading inside nested shadow roots`, async focus => {
      const frame = document.body.appendChild(document.createElement('iframe'));
      onTestFinished(() => { frame.remove(); window.focus(); });
      const doc = frame.contentDocument!;
      const outer = doc.body.attachShadow({ mode: 'closed' });
      const outside = outer.appendChild(doc.createElement('button'));
      const middle = outer.appendChild(doc.createElement('div')).attachShadow({ mode: 'closed' });
      const inner = middle.appendChild(doc.createElement('div')).attachShadow({ mode: 'closed' });
      const view = fixture(framework, sessions, inner);
      const handle = await view.adapter.mount({
        label: 'Sessions', emptyLabel: 'None', sessions: [{ id: 'a', label: 'First' }],
      });
      onTestFinished(() => handle.unmount());
      const row = view.host().querySelector('button')!;
      row.focus();
      expect(inner.activeElement).toBe(row);
      if (focus === 'redirected') row.addEventListener('blur', () => outside.focus(), { once: true });
      view.update({ feedback: { kind: 'loading', label: 'Loading' } });
      expect(doc.activeElement).toBe(doc.body);
      if (focus === 'redirected') {
        expect(outer.activeElement).toBe(outside);
        expect(inner.activeElement).toBeNull();
      } else {
        expect(inner.activeElement).toBe(view.locate('root'));
      }
    },
  );
  for (const state of ['loading', 'empty'] as const) {
    it(`${framework} keeps the entire region focus ring inside a clipping panel when ${state}`, async () => {
      const view = fixture(framework, sessions);
      const handle = await view.adapter.mount({ label: 'Sessions', emptyLabel: 'None', sessions: [{ id: 'a', label: 'Review' }] });
      const panel = document.body.appendChild(document.createElement('div'));
      panel.style.cssText = 'width: 240px; overflow: hidden';
      panel.append(view.host());
      onTestFinished(async () => {
        try {
          await handle.unmount();
        } finally {
          panel.remove();
        }
      });

      await userEvent.tab();
      expect(document.activeElement).toBe(view.locate('first'));
      if (state === 'loading') view.update({ feedback: { kind: 'loading', label: 'Loading sessions' } });
      else view.update({ sessions: [] });

      const region = view.locate('root')!;
      expect(document.activeElement).toBe(region);
      const style = getComputedStyle(region);
      expect(style.outlineStyle).toBe('solid');
      const width = Number.parseFloat(style.outlineWidth);
      const offset = Number.parseFloat(style.outlineOffset);
      expect(width).toBeGreaterThanOrEqual(2);
      expect(offset).toBeGreaterThan(0);
      const clip = panel.getBoundingClientRect();
      const box = region.getBoundingClientRect();
      const clearance = Math.min(box.left - clip.left, clip.right - box.right, box.top - clip.top, clip.bottom - box.bottom);
      expect(clearance).toBeGreaterThanOrEqual(width + offset);
    });
  }

  it(`${framework} keeps session identity and focus through reorder and limit, with inert labels`, async () => {
    const view = fixture(framework, sessions);
    const rows: JsonValue[] = [{ id: 'first', label: untrusted }, { id: 'second', label: untrusted, description: 'Review changes', badge: { state: 'running', label: 'Running' } }];
    const handle = await view.adapter.mount({ sessions: rows, selectedId: 'second', label: 'Sessions', emptyLabel: 'None' });
    onTestFinished(() => handle.unmount());
    const second = view.locate('second')!;
    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement).toBe(second);
    expect(focusRing(second)).toEqual({ drawn: true, inset: false, inRoom: true });
    await expect.element(page.elementLocator(second)).toHaveAccessibleName(/Review changes.*Running/);
    expect(second.textContent).toContain(untrusted);
    expect(view.host().querySelector('b, a')).toBeNull();
    view.update({ sessions: [rows[1], rows[0]], feedback: { kind: 'limit', label: 'First two only' } });
    expect(document.activeElement).toBe(view.locate('first'));
    await userEvent.click(view.locate('first')!);
    expect(view.events).toEqual([{ name: 'sessionSelect', detail: { id: 'second' } }]);
    expect(view.locate('first')?.getAttribute('aria-current')).toBe('true');
    view.update({ sessions: rows });
    expect(document.activeElement).toBe(view.locate('second'));
    await expectNoViolations(view.host(), { theme: 'dark' });
  });

  it.each([
    { order: ['new', 'g', 'a', 'f'], expected: 'f', reason: 'first surviving successor in the old order' },
    { order: ['new', 'a', 'b'], expected: 'b', reason: 'nearest surviving predecessor when all successors are gone' },
    { order: ['new', 'other'], expected: 'new', reason: 'first new row when all old rows are gone' },
  ])(`${framework} focuses the $reason`, async ({ order, expected }) => {
    const view = fixture(framework, sessions);
    const session = (id: string) => ({ id, label: id });
    const handle = await view.adapter.mount({
      label: 'Sessions', emptyLabel: 'None', sessions: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(session),
    });
    onTestFinished(() => handle.unmount());
    const list = page.elementLocator(view.host());
    list.getByRole('button', { name: 'd', exact: true }).element().focus();
    view.update({ sessions: order.map(session) });
    expect(document.activeElement).toBe(list.getByRole('button', { name: expected, exact: true }).element());
    expect(view.events).toEqual([]);
  });

  it(`${framework} leaves focus outside the list when a formerly focused row is removed`, async () => {
    const view = fixture(framework, sessions);
    const rows = [{ id: 'a', label: 'One' }, { id: 'b', label: 'Two' }];
    const handle = await view.adapter.mount({ label: 'Sessions', emptyLabel: 'None', sessions: rows });
    onTestFinished(() => handle.unmount());
    const outside = document.body.appendChild(document.createElement('button'));
    onTestFinished(() => outside.remove());

    view.locate('first')!.focus();
    outside.focus();
    view.update({ sessions: [rows[1]] });
    expect(document.activeElement).toBe(outside);

    const last = view.locate('first')!;
    last.focus();
    last.blur();
    expect(document.activeElement).toBe(document.body);
    view.update({ sessions: [] });
    expect(document.activeElement).toBe(document.body);
  });

  it(`${framework} updates one persistent live region with the agent name and literal status`, async () => {
    const view = fixture(framework, indicator);
    const handle = await view.adapter.mount({ agentId: 'builder', agentLabel: 'Builder', data: { kind: 'loading', label: 'Loading' } });
    onTestFinished(() => handle.unmount());
    const live = view.locate('status')!;
    expect(view.locate('action')).toBeNull();
    view.update({ data: { kind: 'ready', state: 'denied', label: untrusted }, actionLabel: 'Inspect' });
    expect(view.locate('status')).toBe(live);
    expect(live.textContent).toContain(untrusted);
    expect(live.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(live.querySelector('button, b, a')).toBeNull();
    await expect.element(page.elementLocator(view.locate('action')!)).toHaveAccessibleName('Inspect');
    await expectNoViolations(view.host(), { theme: 'dark' });
  });
}
