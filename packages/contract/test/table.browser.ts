import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../react/src/base.css';
import { createComponent } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { BdsTable } from '../../angular/test/navigation-components';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { Table, type TableProps } from '../../react/src/table';
import { expectNoViolations } from '../../react/test/axe';
import { contract } from '../src/components/table.contract';
import { focusedPart, performDomStep, readAria } from '../src/dom';
import { runParity } from '../src/parity';
import type { Adapter, EmittedEvent, JsonValue, Step } from '../src/types';

function tableAdapter(framework: 'React' | 'Angular') {
  let host: HTMLElement;
  let update: (props: Record<string, JsonValue>) => void;
  let settle: () => void;
  let cleanup: () => void;
  const events: EmittedEvent[] = [];
  const locate = (part: string): Element | null => {
    if (part === 'root') return host.querySelector('table');
    const index = part.startsWith('name-') ? 0 : 1;
    const header = host.querySelectorAll('th')[index];
    return part.endsWith('-sort') ? header?.querySelector('button') ?? null : header ?? null;
  };
  const adapter: Adapter = {
    async mount(props) {
      host = document.body.appendChild(document.createElement('div'));
      events.length = 0;
      if (framework === 'React') {
        const root = createRoot(host);
        let current = props;
        update = next => {
          current = { ...current, ...next };
          const onSortChange: TableProps['onSortChange'] = sort => events.push({ name: 'sortChange', detail: { key: sort.key, direction: sort.direction } });
          flushSync(() => root.render(createElement(Table, { ...(current as unknown as TableProps), onSortChange })));
        };
        settle = () => flushSync(() => {});
        cleanup = () => { root.unmount(); host.remove(); };
      } else {
        const app = await createApplication();
        const ref = createComponent(BdsTable, { hostElement: host, environmentInjector: app.injector });
        ref.instance.sortChange.subscribe(sort => events.push({ name: 'sortChange', detail: { key: sort.key, direction: sort.direction } }));
        app.attachView(ref.hostView);
        update = next => { for (const [name, value] of Object.entries(next)) { ref.setInput(name, value); } app.tick(); };
        settle = () => app.tick();
        cleanup = () => { app.destroy(); host.remove(); };
      }
      update(props);
      return { unmount: cleanup };
    },
    async act(step: Step) {
      if (step.kind === 'setProps') update(step.props);
      else await performDomStep(step, locate);
      settle();
    },
    observe() { return { value: null, focus: focusedPart(contract, locate), aria: readAria(contract, locate), events }; },
  };
  return { adapter, locate, update: (props: Record<string, JsonValue>) => update(props), host: () => host };
}

it('all table contract scenarios match across frameworks', async () => {
  const react = tableAdapter('React');
  const angular = tableAdapter('Angular');
  expect(await runParity(contract, { React: react.adapter, Angular: angular.adapter })).toEqual([]);
});

for (const framework of ['React', 'Angular'] as const) {
  it(`${framework}: native semantics and keyboard sorting remain controlled by the owner`, async () => {
    const fixture = tableAdapter(framework);
    const props = contract.scenarios[0].props;
    const handle = await fixture.adapter.mount(props);
    onTestFinished(() => handle.unmount());
    const host = fixture.host();
    const table = host.querySelector('table')!;
    expect(table.caption?.textContent).toBe('People');
    expect([...table.querySelectorAll('th')].every(th => th.scope === 'col')).toBe(true);
    expect(table.querySelectorAll('[aria-sort]')).toHaveLength(0);
    const button = fixture.locate('name-sort') as HTMLButtonElement;
    button.focus(); await userEvent.keyboard('{Enter}');
    expect((await fixture.adapter.observe()).events).toEqual([{ name: 'sortChange', detail: { key: 'name', direction: 'ascending' } }]);
    expect(table.querySelectorAll('[aria-sort]')).toHaveLength(0);
    fixture.update({ sort: { key: 'name', direction: 'ascending' } });
    expect(table.querySelectorAll('[aria-sort]')).toHaveLength(1);
    expect(fixture.locate('name-header')?.getAttribute('aria-sort')).toBe('ascending');
    await userEvent.keyboard(' ');
    expect((await fixture.adapter.observe()).events.at(-1)).toEqual({ name: 'sortChange', detail: { key: 'name', direction: 'descending' } });
    fixture.update({ sort: { key: 'role', direction: 'descending' } });
    expect(fixture.locate('name-header')?.getAttribute('aria-sort')).toBeNull();
    expect(fixture.locate('role-header')?.getAttribute('aria-sort')).toBe('descending');
    await userEvent.click(fixture.locate('name-sort')!);
    expect((await fixture.adapter.observe()).events.at(-1)).toEqual({ name: 'sortChange', detail: { key: 'name', direction: 'ascending' } });
    await expect.element(page.elementLocator(table)).toHaveAccessibleName('People');
    await expectNoViolations(host, { theme: 'dark' });
  });

  it(`${framework}: numeric zero and missing values render as text without changing row order`, async () => {
    const fixture = tableAdapter(framework);
    const handle = await fixture.adapter.mount({ caption: 'Counts', columns: [{ key: 'count', label: 'Count' }], rows: [
      { id: 'a', cells: { count: 0 } }, { id: 'b', cells: { count: null } }, { id: 'c', cells: { count: 12 } },
    ] });
    onTestFinished(() => handle.unmount());
    expect([...fixture.host().querySelectorAll('tbody td')].map(cell => cell.textContent?.trim())).toEqual(['0', '', '12']);
  });

  it(`${framework}: a wide table scrolls without clipping the focused header`, async () => {
    const fixture = tableAdapter(framework);
    const props = { ...contract.scenarios[0].props, columns: [
      { key: 'name', label: 'Name', sortable: true }, { key: 'role', label: 'Role', sortable: true },
      { key: 'one', label: 'A very wide additional heading', sortable: true }, { key: 'two', label: 'Another very wide heading that wraps', sortable: true },
    ] };
    const handle = await fixture.adapter.mount(props);
    onTestFinished(() => handle.unmount());
    const region = fixture.host().querySelector<HTMLElement>('section.bds-table-scroll')!;
    region.style.width = '180px';
    expect(region.scrollWidth).toBeGreaterThan(region.clientWidth);
    const last = region.querySelectorAll<HTMLButtonElement>('th button')[3];
    await userEvent.tab();
    last.focus();
    await expect.element(page.elementLocator(last)).toHaveFocus();
    expect(region.scrollLeft).toBeGreaterThan(0);
    const outer = region.getBoundingClientRect();
    const inner = last.getBoundingClientRect();
    const style = getComputedStyle(last);
    expect(Number.parseFloat(style.outlineWidth)).toBeGreaterThanOrEqual(2);
    const room = Number.parseFloat(style.outlineWidth) + Number.parseFloat(style.outlineOffset);
    expect(inner.left - room).toBeGreaterThanOrEqual(outer.left);
    expect(inner.right + room).toBeLessThanOrEqual(outer.right);
  });

  it(`${framework}: an unsortable wide table can be scrolled with the keyboard`, async () => {
    const fixture = tableAdapter(framework);
    const handle = await fixture.adapter.mount({ caption: 'Wide table', columns: [
      { key: 'one', label: 'First very wide heading' }, { key: 'two', label: 'Second very wide heading' },
    ], rows: [] });
    onTestFinished(() => handle.unmount());
    const region = fixture.host().querySelector<HTMLElement>('section.bds-table-scroll')!;
    region.style.width = '150px';
    expect(region.scrollWidth).toBeGreaterThan(region.clientWidth);
    await vi.waitFor(() => expect(region.getAttribute('tabindex')).toBe('0'));
    await userEvent.tab();
    expect(document.activeElement).toBe(region);
    await userEvent.keyboard('{ArrowRight}');
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(region.scrollLeft).toBeGreaterThan(0);
    region.style.maxWidth = 'none';
    region.style.width = '2000px';
    expect(region.scrollWidth).toBeLessThanOrEqual(region.clientWidth);
    await vi.waitFor(() => expect(region.hasAttribute('tabindex')).toBe(false));
  });
}
