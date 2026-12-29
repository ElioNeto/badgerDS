import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../react/src/base.css';
import { createComponent, type Type } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import type { CDPSession } from '@vitest/browser-playwright';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished } from 'vitest';
import { cdp, page, userEvent } from 'vitest/browser';
import { BdsAccountChip, BdsKanban } from '../../angular/test/account-chip-kanban-components';
import { AccountChip, type AccountChipProps } from '../../react/src/account-chip';
import { Kanban, type KanbanProps } from '../../react/src/kanban';
import { expectNoViolations } from '../../react/test/axe';
import { contract as chip, labels as accountLabels } from '../src/components/account-chip.contract';
import { contract as board, labels as kanbanLabels } from '../src/components/kanban.contract';
import { focusedPart, performDomStep, readAria } from '../src/dom';
import { runParity } from '../src/parity';
import type { Adapter, ComponentContract, EmittedEvent, JsonValue } from '../src/types';

type Framework = 'React' | 'Angular';
type Inputs = Record<string, JsonValue>;
function fixture(contract: ComponentContract, framework: Framework) {
  let host: HTMLElement;
  let update: (next: Inputs) => void;
  let settle: () => void;
  const events: EmittedEvent[] = [];
  const selectors: Record<string, string> = {
    root: contract === chip ? '.bds-account-chip' : '.bds-kanban',
    picker: 'select', announcement: '[aria-live]', move: '.bds-kanban__move',
  };
  function locate(part: string) {
    if (part === 'cancel' || part === 'confirm') {
      return host.querySelectorAll<HTMLButtonElement>('dialog[open] button')[part === 'cancel' ? 0 : 1] ?? null;
    }
    return host.querySelector<HTMLElement>(selectors[part]);
  }
  const adapter: Adapter = {
    async mount(props) {
      host = document.body.appendChild(document.createElement('div'));
      events.length = 0;
      let cleanup: () => void;
      if (framework === 'React') {
        const root = createRoot(host);
        let inputs = props;
        update = next => {
          inputs = { ...inputs, ...next };
          flushSync(() => root.render(contract === chip
            ? createElement(AccountChip, { ...inputs as unknown as AccountChipProps,
              onSwitchRequested: request => events.push({ name: 'switchRequested', detail: { ...request } }) })
            : createElement(Kanban, { ...inputs as unknown as KanbanProps,
              onMoveRequested: request => events.push({ name: 'moveRequested', detail: { ...request } }) })));
        };
        settle = () => flushSync(() => {});
        cleanup = () => root.unmount();
      } else {
        const app = await createApplication();
        const component: Type<BdsAccountChip | BdsKanban> = contract === chip ? BdsAccountChip : BdsKanban;
        const ref = createComponent(component, { hostElement: host, environmentInjector: app.injector });
        app.attachView(ref.hostView);
        if (ref.instance instanceof BdsAccountChip) {
          ref.instance.switchRequested.subscribe(request => events.push({ name: 'switchRequested', detail: { ...request } }));
        } else {
          ref.instance.moveRequested.subscribe(request => events.push({ name: 'moveRequested', detail: { ...request } }));
        }
        settle = () => app.tick();
        update = next => {
          for (const [name, value] of Object.entries(next)) ref.setInput(name, value);
          settle();
        };
        cleanup = () => app.destroy();
      }
      update(props);
      return { unmount: () => { cleanup(); host.remove(); } };
    },
    async act(step) {
      if (step.kind === 'setProps') update(step.props);
      else await performDomStep(step, locate);
      settle();
    },
    observe() {
      const value = contract === chip ? locate('announcement')?.textContent : host.querySelector('.bds-kanban > p')?.textContent;
      const aria = readAria(contract, locate);
      const move = locate('move');
      if (move) {
        const title = move.closest('li')?.querySelector('[data-card-id]');
        expect(title?.id).toBeTruthy();
        expect(move.getAttribute('aria-describedby')).toBe(title?.id);
        aria.move['aria-describedby'] = '@card-title';
      }
      return { value: value ?? null, focus: focusedPart(contract, locate), aria, events };
    },
  };
  return { adapter, locate, events, host: () => host, update: (next: Inputs) => update(next) };
}

for (const contract of [chip, board]) {
  it(`${contract.name}: shared scenarios agree in React and Angular`, async () => {
    expect(await runParity(contract, {
      React: fixture(contract, 'React').adapter, Angular: fixture(contract, 'Angular').adapter,
    })).toEqual([]);
  });
}

const hostile = '<img src=x onerror=alert(1)> javascript:alert(1) \u001b]52;c;sample\u0007';
for (const framework of ['React', 'Angular'] as const) {
  async function mount(contract: ComponentContract, props: Inputs) {
    const view = fixture(contract, framework);
    const handle = await view.adapter.mount(props);
    onTestFinished(() => handle.unmount());
    return view;
  }

  it(`${framework}: one persistent region announces only the committed account, with inert text`, async () => {
    const accounts = [{ id: 'a', name: hostile }, { id: 'b', name: 'Studio' }];
    const view = await mount(chip, { labels: accountLabels, accounts, activeId: 'a', taskInProgress: true });
    const host = view.host();
    const announcement = view.locate('announcement')!;
    expect(announcement.textContent).toContain(hostile);
    await view.adapter.act({ kind: 'press', target: 'picker', key: 'ArrowDown' });
    expect(view.locate('cancel')).toBe(document.activeElement);
    expect(host.querySelector('dialog[open] h2')?.textContent).toContain('Studio');
    await expectNoViolations(host, { theme: 'dark' });
    await view.adapter.act({ kind: 'click', target: 'confirm' });
    expect(view.events).toEqual([{ name: 'switchRequested', detail: { fromId: 'a', toId: 'b' } }]);
    expect(announcement.textContent).toContain(hostile);
    view.update({ activeId: 'b' });
    expect(host.querySelectorAll('[aria-live], [role="status"], [role="alert"]')).toHaveLength(1);
    expect(view.locate('announcement')).toBe(announcement);
    expect(announcement.textContent).toBe('Current account: Studio');
    expect(host.querySelector('a, img, script')).toBeNull();
  });

  it(`${framework}: committing a namesake updates the same live region exactly once`, async () => {
    const accounts = [{ id: 'a', name: 'Equipe' }, { id: 'b', name: 'Equipe' }];
    const view = await mount(chip, { labels: { ...accountLabels, current: 'Em uso · {account}' }, accounts, activeId: 'a' });
    const region = view.locate('announcement')!;
    const original = region.firstElementChild;
    const observer = new MutationObserver(() => {});
    observer.observe(region, { childList: true, subtree: true, characterData: true });
    onTestFinished(() => observer.disconnect());
    view.update({ activeId: 'b' });
    expect(view.locate('announcement')).toBe(region);
    expect(region.textContent).toBe('Em uso · Equipe');
    expect(region.firstElementChild).not.toBe(original);
    const additions = observer.takeRecords().filter(record => record.target === region)
      .flatMap(record => Array.from(record.addedNodes).filter(node => node.nodeType === Node.ELEMENT_NODE));
    expect(additions.map(node => node.textContent)).toEqual(['Em uso · Equipe']);
    view.update({ accounts: [...accounts] });
    expect(observer.takeRecords()).toHaveLength(0);
    expect(view.host().querySelectorAll('[aria-live], [role="status"], [role="alert"]')).toHaveLength(1);
  });

  it(`${framework}: a localized announcement can distinguish account IDs as plain text`, async () => {
    const id = '<b>{account}$&</b>';
    const accounts = [{ id: 'a', name: 'Equipe' }, { id, name: 'Equipe' }];
    const view = await mount(chip, { labels: { ...accountLabels, current: '{account} · {id}' }, accounts, activeId: 'a' });
    view.update({ activeId: id });
    expect(view.locate('announcement')?.textContent).toBe(`Equipe · ${id}`);
    expect(view.locate('announcement')?.querySelector('b')).toBeNull();
  });

  it(`${framework}: namesake destinations keep their consumer labels in the picker and confirmation`, async () => {
    const destinations = [
      { id: 'a', name: 'Equipe', displayLabel: 'Equipe · Norte' },
      { id: 'b', name: 'Equipe', displayLabel: 'Equipe · <b>{id}$&</b>' },
    ];
    const view = await mount(chip, {
      labels: { ...accountLabels, current: '{account} ({id})', confirmTitle: 'Trocar para {account} ({id})?' },
      accounts: [{ id: 'c', name: 'Estúdio' }, ...destinations], activeId: 'c', taskInProgress: true,
    });
    const picker = view.locate('picker') as HTMLSelectElement;
    expect(Array.from(picker.options).slice(1).map(option => option.label)).toEqual(destinations.map(account => account.displayLabel));
    for (const account of destinations) {
      await userEvent.selectOptions(picker, account.id);
      expect(view.host().querySelector('dialog[open] h2')?.textContent).toBe(`Trocar para ${account.displayLabel} (${account.id})?`);
      expect(view.host().querySelector('b')).toBeNull();
      await view.adapter.act({ kind: 'click', target: 'cancel' });
    }
    expect(view.events).toEqual([]);
  });

  it(`${framework}: invalidates confirmation when the destination disappears`, async () => {
    const accounts = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];
    const view = await mount(chip, { labels: accountLabels, accounts, activeId: 'a', taskInProgress: true });
    await view.adapter.act({ kind: 'press', target: 'picker', key: 'ArrowDown' });
    expect(view.locate('confirm')).toBeTruthy();
    view.update({ accounts: accounts.filter(account => account.id !== 'b') });
    expect(view.locate('confirm')).toBeNull();
    view.update({ accounts });
    expect(view.locate('confirm')).toBeNull();
    expect(view.events).toEqual([]);
  });

  it(`${framework}: non-ready states hide controls, and a limit preserves the available data`, async () => {
    const account = await mount(chip, { labels: accountLabels, accounts: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], activeId: 'a' });
    const kanban = await mount(board, { labels: kanbanLabels, label: 'Tasks', columns: [{ id: 'a', title: 'A', cards: [{ id: '1', title: 'Draft' }] },
      { id: 'b', title: 'B', cards: [] }] });
    for (const state of ['loading', 'empty', 'error', 'limit']) {
      account.update({ state });
      kanban.update({ state });
      expect(account.locate('picker')).toBeNull();
      expect(kanban.locate('move')).toBeNull();
      expect(kanban.host().querySelectorAll('li')).toHaveLength(state === 'limit' ? 1 : 0);
    }
    expect(account.host().textContent).toContain('Account limit reached.');
    expect(kanban.host().textContent).toContain('Board limit reached.');
  });

  it(`${framework}: a single touch requests a move without dragging`, async () => {
    const view = await mount(board, { ...board.scenarios[0].props, state: 'ready' });
    const button = view.locate('move')!;
    // Chromium returns viewport coordinates for the control inside Vitest's test iframe.
    const session = cdp() as CDPSession;
    button.dataset.touchTarget = 'kanban';
    await session.send('DOM.getDocument', { depth: -1, pierce: true });
    const { searchId } = await session.send('DOM.performSearch', { query: '[data-touch-target="kanban"]' });
    const { nodeIds } = await session.send('DOM.getSearchResults', { searchId, fromIndex: 0, toIndex: 1 });
    await session.send('DOM.discardSearchResults', { searchId });
    const { model } = await session.send('DOM.getBoxModel', { nodeId: nodeIds[0] });
    const [x1, y1, , , x2, y2] = model.content;
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: (x1 + x2) / 2, y: (y1 + y2) / 2 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(view.events).toEqual([{ name: 'moveRequested', detail: { cardId: 'draft', fromColumnId: 'todo', toColumnId: 'done' } }]);
  });

  it(`${framework}: renders consumer messages and treats replacement characters in account names literally`, async () => {
    const labels = { ...accountLabels, current: 'Conta: {account}', switchAccount: 'Trocar conta', confirmTitle: 'Trocar para {account}?' };
    const view = await mount(chip, { labels, activeId: 'a', taskInProgress: true,
      accounts: [{ id: 'a', name: '$&' }, { id: 'b', name: '$$' }] });
    expect(view.locate('announcement')?.textContent).toBe('Conta: $&');
    expect(view.locate('picker')?.getAttribute('aria-label')).toBe('Trocar conta');
    await view.adapter.act({ kind: 'press', target: 'picker', key: 'ArrowDown' });
    expect(view.host().querySelector('dialog[open] h2')?.textContent).toBe('Trocar para $$?');
  });

  for (const focus of ['board', 'external', 'external then blurred', 'external then blurred before loading'] as const) {
    it(`${framework}: an accepted move through loading respects ${focus} focus`, async () => {
      const card = { id: 'item"]', title: 'Draft' };
      const source = { id: 'a', title: 'Planned', cards: [card] };
      const destination = { id: 'b', title: 'Done', cards: [] };
      const view = await mount(board, { labels: kanbanLabels, label: 'Tasks', columns: [source, destination] });
      const external = document.body.appendChild(document.createElement('button'));
      external.textContent = 'Outside';
      onTestFinished(() => external.remove());
      await view.adapter.act({ kind: 'press', target: 'move', key: 'Enter' });
      expect(view.events).toEqual([{ name: 'moveRequested', detail: { cardId: card.id, fromColumnId: 'a', toColumnId: 'b' } }]);
      const leftBeforeLoading = focus === 'external then blurred before loading';
      if (leftBeforeLoading) {
        external.focus();
        external.blur();
      }
      view.update({ state: 'loading', columns: [] });
      expect(view.locate('move')).toBeNull();
      expect(document.activeElement).toBe(leftBeforeLoading ? document.body : view.locate('root'));
      if (focus === 'external' || focus === 'external then blurred') external.focus();
      if (focus === 'external then blurred') external.blur();
      const previousFocus = document.activeElement;
      view.update({ state: 'ready', columns: [{ ...source, cards: [] }, { ...destination, cards: [card] }] });
      const moved = view.host().querySelector('[aria-label="Done"] [data-card-id]');
      expect(document.activeElement).toBe(focus === 'board' ? moved : previousFocus);
    });
  }

  it(`${framework}: clicking external text relinquishes focus before loading`, async () => {
    const card = { id: 'draft', title: 'Draft' };
    const source = { id: 'a', title: 'Planned', cards: [card] };
    const destination = { id: 'b', title: 'Done', cards: [] };
    const view = await mount(board, { labels: kanbanLabels, label: 'Tasks', columns: [source, destination] });
    const paragraph = document.body.appendChild(document.createElement('p'));
    paragraph.textContent = 'Outside the board';
    onTestFinished(() => paragraph.remove());

    await view.adapter.act({ kind: 'press', target: 'move', key: 'Enter' });
    expect(view.events).toHaveLength(1);
    expect(document.activeElement).toBe(view.locate('move'));
    await userEvent.click(paragraph);
    expect(document.activeElement).toBe(document.body);
    view.update({ state: 'loading', columns: [] });
    expect(document.activeElement).toBe(document.body);
    view.update({ state: 'ready', columns: [{ ...source, cards: [] }, { ...destination, cards: [card] }] });
    expect(view.host().querySelector('[aria-label="Done"] [data-card-id]')).not.toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it(`${framework}: the owner applies a move, then focus follows the card`, async () => {
    const card = { id: 'item"]', title: hostile };
    const first = { id: 'a', title: 'In progress', cards: [card] };
    const last = { id: 'b', title: 'Done', cards: [] };
    const view = await mount(board, { labels: kanbanLabels, label: 'Tasks', columns: [first, last] });
    const host = view.host();
    const move = view.locate('move') as HTMLButtonElement;
    expect(move.textContent).toBe('Move to Done');
    await expect.element(page.elementLocator(move)).toHaveAccessibleDescription(hostile);
    expect(move.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
    expect(host.querySelector('a, img, script, [draggable=true]')).toBeNull();
    await expectNoViolations(host, { theme: 'dark' });
    move.focus();
    await userEvent.keyboard('{Enter}');
    expect(view.events).toEqual([{ name: 'moveRequested', detail: { cardId: card.id, fromColumnId: 'a', toColumnId: 'b' } }]);
    expect(host.querySelector('[aria-label="In progress"] li')).toBeTruthy();
    view.update({ columns: [{ ...first, cards: [] }, { ...last, cards: [card] }] });
    expect(host.querySelector('[aria-label="Done"] [data-card-id]')).toBe(document.activeElement);
    await userEvent.tab();
    expect(document.activeElement?.textContent).toBe('Move to In progress');
  });
}
