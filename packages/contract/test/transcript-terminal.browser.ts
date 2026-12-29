import '@angular/compiler';
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import '../../react/src/base.css';
import { createComponent, type Type } from '@angular/core';
import { createApplication } from '@angular/platform-browser';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { expect, it, onTestFinished } from 'vitest';
import { page } from 'vitest/browser';
import { BdsLiveTerminal, BdsTranscript } from '../../angular/test/transcript-terminal-components';
import { LiveTerminal, type LiveTerminalProps } from '../../react/src/live-terminal';
import { Transcript, type TranscriptProps } from '../../react/src/transcript';
import { expectNoViolations } from '../../react/test/axe';
import { contract as transcript } from '../src/components/transcript.contract';
import { contract as terminal } from '../src/components/live-terminal.contract';
import { readAria } from '../src/dom';
import { runParity } from '../src/parity';
import type { Adapter, ComponentContract, JsonValue } from '../src/types';

function logFixture(contract: ComponentContract, framework: 'React' | 'Angular') {
  let host: HTMLElement;
  let set: (inputs: Record<string, JsonValue>) => void;
  const locate = (part: string) => host.querySelector<HTMLElement>(part === 'root' ? '[role="log"]' : 'output, [role="status"], [role="alert"]');
  const adapter: Adapter = {
    async mount(props) {
      host = document.body.appendChild(document.createElement('div'));
      let unmount: () => void;
      if (framework === 'React') {
        const root = createRoot(host);
        let inputs: Record<string, JsonValue> = {};
        set = next => {
          inputs = { ...inputs, ...next };
          flushSync(() => root.render(contract === terminal
            ? createElement(LiveTerminal, inputs as unknown as LiveTerminalProps)
            : createElement(Transcript, inputs as unknown as TranscriptProps)));
        };
        unmount = () => root.unmount();
      } else {
        const app = await createApplication();
        const component: Type<unknown> = contract === terminal ? BdsLiveTerminal : BdsTranscript;
        const ref = createComponent(component, { hostElement: host, environmentInjector: app.injector });
        app.attachView(ref.hostView);
        set = inputs => {
          for (const [name, value] of Object.entries(inputs)) ref.setInput(name, value);
          app.tick();
        };
        unmount = () => app.destroy();
      }
      set(props);
      return { unmount: () => { unmount(); host.remove(); } };
    },
    async act(step) {
      if (step.kind !== 'setProps') throw new Error('Unexpected action in log contract');
      set(step.props);
    },
    observe() {
      const aria = readAria(contract, locate);
      const status = page.elementLocator(host).getByRole('status').elements();
      if (status.includes(locate('notice')!)) aria.notice.role = 'status';
      return { value: host.querySelector<HTMLElement>('[data-state]')!.dataset.state ?? null, events: [], focus: null, aria };
    },
  };
  return { adapter, set: (props: Record<string, JsonValue>) => set(props), host: () => host };
}

for (const contract of [transcript, terminal]) {
  const isTerminal = contract === terminal;
  const label = isTerminal ? 'Saída da compilação' : 'Conversa da sessão';
  const notices = { loading: 'Buscando dados', empty: 'Nenhum registro', error: 'Falha na conexão', limit: 'Histórico parcial' };
  const field = isTerminal ? 'lines' : 'messages';
  const tag = isTerminal ? 'pre' : 'li p';
  const makeEntries = (lines: string[], author = 'Agent') => isTerminal ? lines : lines.map(text => ({ author, text }));
  it(`${contract.name}: state scenarios agree across frameworks`, async () => {
    expect(await runParity(contract, {
      React: logFixture(contract, 'React').adapter, Angular: logFixture(contract, 'Angular').adapter,
    })).toEqual([]);
  });

  for (const framework of ['React', 'Angular'] as const) {
    async function mount(props: Record<string, JsonValue>) {
      const fixture = logFixture(contract, framework);
      const handle = await fixture.adapter.mount({ label, notices, ...props });
      onTestFinished(() => handle.unmount());
      return fixture;
    }
    it(`${framework} ${contract.name}: appends without replacing the live log or previously visible entries`, async () => {
      const fixture = await mount({ [field]: makeEntries(['First line']) });
      const host = fixture.host();
      const log = host.querySelector('[role="log"]');
      const first = host.querySelector(tag);
      fixture.set({ [field]: makeEntries(['First line', 'Second line']) });
      expect(host.querySelector('[role="log"]')).toBe(log);
      expect(host.querySelector(tag)).toBe(first);
      expect([...host.querySelectorAll(tag)].map(node => node.textContent)).toEqual(['First line', 'Second line']);
      await expectNoViolations(host, { theme: 'dark' });
      for (const state of ['loading', 'empty', 'error'] as const) {
        fixture.set({ state });
        expect(host.querySelector(tag)).toBeNull();
        expect(host.querySelector('output, [role="status"], [role="alert"]')!.textContent).toBe(notices[state]);
        expect(host.querySelector('[role="log"]')).toBe(log);
      }
      fixture.set({ state: 'ready' });
      expect(host.querySelectorAll(tag)).toHaveLength(2);
    });

    it(`${framework} ${contract.name}: discards the prefix before reading records and ignores overflowing offsets`, async () => {
      const capacity = isTerminal ? 200 : 100;
      const values = makeEntries(Array.from({ length: capacity + 1 }, (_, index) => String(index)));
      Object.defineProperty(values, 0, { get() { throw new Error('Discarded record was read'); } });
      const fixture = await mount({ [field]: values, offset: Number.MAX_SAFE_INTEGER });
      const visible = () => Array.from(fixture.host().querySelectorAll(tag));
      const before = visible();
      expect(before.map(row => row.textContent)).toEqual(Array.from({ length: capacity }, (_, index) => String(index + 1)));
      fixture.set({ offset: 0 });
      const after = visible();
      expect(after).toHaveLength(capacity);
      expect(after.every((row, index) => row === before[index])).toBe(true);
    });

    it(`${framework} ${contract.name}: rotating a caller-bounded window adds one row without rewriting retained text`, async () => {
      const capacity = isTerminal ? 200 : 100;
      const values = Array.from({ length: capacity }, (_, i) => i % 2 ? 'Repeated' : 'Item ' + i);
      const fixture = await mount({ [field]: makeEntries(values), offset: 0 });
      const log = fixture.host().querySelector('[role="log"]')!;
      const row = isTerminal ? 'pre' : 'li';
      const before = [...log.querySelectorAll(row)];
      const observer = new MutationObserver(() => {});
      observer.observe(log, { childList: true, subtree: true, characterData: true });

      fixture.set({ [field]: makeEntries([...values.slice(1), 'Latest']), offset: 1 });
      const records = observer.takeRecords();
      observer.disconnect();
      const after = [...log.querySelectorAll(row)];
      expect(after).toHaveLength(capacity);
      expect(after.slice(0, -1).every((node, i) => node === before[i + 1])).toBe(true);
      // Angular populates the text nodes of the newly inserted row after attaching it.
      const newest = after.at(-1)!;
      expect(records.every(record => record.target === newest.parentNode || newest.contains(record.target))).toBe(true);
      const added = records.flatMap(record => [...record.addedNodes]).filter(node => node instanceof Element && node.matches(row));
      const removed = records.flatMap(record => [...record.removedNodes]).filter(node => node instanceof Element && node.matches(row));
      expect(added).toHaveLength(1);
      expect(added[0]).toBe(after.at(-1));
      expect(removed).toHaveLength(1);
      expect(removed[0]).toBe(before[0]);
      expect(fixture.host().querySelector('output, [role="status"]')!.textContent).toBe(notices.limit);
    });

    it(`${framework} ${contract.name}: updates the accessible name and active notice when the caller changes locale`, async () => {
      const fixture = await mount({ [field]: makeEntries([]) });
      const host = fixture.host();
      const log = host.querySelector('[role="log"]')!;
      const notice = host.querySelector('output, [role="status"]')!;
      expect(log.getAttribute('aria-label')).toBe(label);
      expect(notice.textContent).toBe(notices.empty);

      const markup = '<a href="javascript:void(0)">vacío</a>';
      fixture.set({ label: 'Registro\x1b', notices: { ...notices, empty: markup + '\x07' } });
      expect(host.querySelector('[role="log"]')).toBe(log);
      expect(log.getAttribute('aria-label')).toBe('Registro␛');
      expect(notice.textContent).toBe(markup + '␇');
      expect(host.querySelector('a')).toBeNull();

      fixture.set({ label: 'L'.repeat(257), notices: { ...notices, empty: 'E'.repeat(1025) } });
      expect(log.getAttribute('aria-label')).toBe('L'.repeat(256) + '…');
      expect(notice.textContent).toBe('E'.repeat(1024) + '…');
      fixture.set({ [field]: makeEntries(['ready']) });
      expect(notice.textContent).toBe('');
    });

    it(`${framework} ${contract.name}: displays markup, URLs and terminal commands as inert, inspectable text`, async () => {
      const html = '<b>raw</b> <a href="javascript:void(0)">open</a>';
      const commands = '\x1b]0;Other title\x07\x1b]52;c;?\x1b\\\x1b]8;;javascript:void(0)\x07link\x1b]8;;\x07\x9b31m\u202eend';
      const visible = String.raw`␛]0;Other title␇␛]52;c;?␛\␛]8;;javascript:void(0)␇link␛]8;;␇�31m�end`;
      const title = document.title;
      const fixture = await mount({ [field]: makeEntries([html, commands, 'a\tc\r\nb'], html) });
      const host = fixture.host();
      expect(host.querySelector('a, b, script, iframe, [href]')).toBeNull();
      expect([...host.querySelectorAll(tag)].map(node => node.textContent)).toEqual([html, visible, isTerminal ? 'a\tc␍␊b' : 'a\tc\nb']);
      if (!isTerminal) expect(host.querySelector('strong')!.textContent).toBe(html);
      expect(document.title).toBe(title);
    });

    it(`${framework} ${contract.name}: caps the newest records and each field, signals partial data and recovers`, async () => {
      const cap = isTerminal ? 200 : 100;
      const width = isTerminal ? 1024 : 2048;
      const values = Array.from({ length: cap }, (_, i) => 'row ' + i);
      const fixture = await mount({ [field]: makeEntries(values) });
      const host = fixture.host();
      expect(host.querySelector<HTMLElement>('[data-state]')!.dataset.state).toBe('ready');
      const retained = host.querySelectorAll(tag)[1];
      fixture.set({ [field]: makeEntries([...values, 'x'.repeat(width - 1) + '😀tail']) });
      const rows = host.querySelectorAll(tag);
      expect(rows).toHaveLength(cap);
      expect(rows[0]).toBe(retained);
      expect(rows[0].textContent).toBe('row 1');
      expect(rows[cap - 1].textContent).toBe('x'.repeat(width - 1) + '…');
      expect(host.querySelector<HTMLElement>('[data-state]')!.dataset.state).toBe('limit');
      expect(host.querySelector('output, [role="status"]')!.textContent).toBe(notices.limit);
      fixture.set({ [field]: makeEntries(['x'.repeat(width)]) });
      expect(host.querySelector<HTMLElement>('[data-state]')!.dataset.state).toBe('ready');
      fixture.set({ [field]: makeEntries(['x'.repeat(width + 1)]) });
      expect(host.querySelector<HTMLElement>('[data-state]')!.dataset.state).toBe('limit');
      if (!isTerminal) {
        const prefix = 'x'.repeat(width - 1);
        fixture.set({ [field]: makeEntries([prefix + '\r\n']) });
        expect(host.querySelector(tag)!.textContent).toBe(prefix + '…');
        expect(host.querySelector<HTMLElement>('[data-state]')!.dataset.state).toBe('limit');
        fixture.set({ [field]: makeEntries(['x'.repeat(width - 2) + '\r\n']) });
        expect(host.querySelector(tag)!.textContent).toBe('x'.repeat(width - 2) + '\n');
        fixture.set({ [field]: makeEntries([prefix + '\rX']) });
        expect(host.querySelector(tag)!.textContent).toBe(prefix + '␍…');
        fixture.set({ [field]: makeEntries(['short'], 'a'.repeat(81)) });
        expect(host.querySelector('strong')!.textContent).toBe('a'.repeat(80) + '…');
        expect(host.querySelector<HTMLElement>('[data-state]')!.dataset.state).toBe('limit');
      }
    });
  }
}
