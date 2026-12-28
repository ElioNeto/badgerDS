// Parity of the radio group (model step D). The plain scenarios run on the React and the Angular adapter; the form
// scenarios run on the four form bindings (React controlled and uncontrolled, Angular reactive and template-driven),
// and all of them must meet the expectation and observe the same thing: value, focus, ARIA, events, and the form's
// touched, validity and submitted data. The two copies of the stylesheet must also be identical.
import '@angular/compiler';
// The radios are drawn by the tokens (appearance: none); without them it has no size and a pointer cannot reach it.
import '@teamcode/badgerds-tokens/dist/tokens.css';
import '@teamcode/badgerds-tokens/dist/a11y.css';
import { describe, expect, it } from 'vitest';
import { radioGroupAdapter as angularGroup, radioGroupFormAdapter as angularForm } from '../../angular/test/adapter';
import angularCss from '../../angular/src/radio-group/radio-group.css?raw';
import { radioGroupAdapter as reactGroup, radioGroupFormAdapter as reactForm } from '../../react/test/adapter';
import reactCss from '../../react/src/radio-group/radio-group.css?raw';
import { contract } from '../src/components/radio-group.contract';
import { runParity } from '../src/parity';

describe('radio group parity', () => {
  for (const [name, makeAdapter] of [['React', reactGroup], ['Angular', angularGroup]] as const) {
    it(`${name}: an empty name groups radios and keeps neighbouring groups independent`, async () => {
      const groups = [makeAdapter(), makeAdapter()];
      const form = document.body.appendChild(document.createElement('form'));
      const cleanups: (() => unknown)[] = [];
      try {
        for (const group of groups) {
          const handle = await group.mount({ label: 'Choice', name: '', options: [{ value: 'a', label: 'First' }, { value: 'b', label: 'Second' }], value: 'a' });
          cleanups.push(() => handle.unmount());
          form.append(group.container!);
        }
        const names = groups.map((group) => {
          const a = group.locate('radio-a') as HTMLInputElement;
          const b = group.locate('radio-b') as HTMLInputElement;
          expect(a.name).not.toBe('');
          expect(b.name).toBe(a.name);
          return a.name;
        });
        expect(names[0]).not.toBe(names[1]);
        await groups[0]!.act({ kind: 'press', key: 'ArrowRight', target: 'radio-a' });
        expect([...new FormData(form)]).toEqual([[names[0], 'b'], [names[1], 'a']]);
      } finally {
        for (const cleanup of cleanups) await cleanup();
        form.remove();
      }
    });
  }

  it('React and Angular meet every scenario and observe the same thing', async () => {
    expect(await runParity(contract, { react: reactGroup(), angular: angularGroup() })).toEqual([]);
  });

  it('the four form bindings meet every form scenario and observe the same thing', async () => {
    const adapters = { 'react controlled': reactForm('controlled'), 'react uncontrolled': reactForm('uncontrolled'), 'angular reactive': angularForm('reactive'), 'angular template': angularForm('template') };
    expect(await runParity(contract, adapters, { scenarios: contract.formScenarios })).toEqual([]);
  });

  it('React and Angular style the radio group with the same stylesheet', () => {
    expect(angularCss).toBe(reactCss);
  });

  for (const [binding, makeAdapter] of [
    ['React controlled', () => reactForm('controlled')],
    ['React uncontrolled', () => reactForm('uncontrolled')],
    ['Angular reactive', () => angularForm('reactive')],
    ['Angular template', () => angularForm('template')],
  ] as const) {
    it(`${binding}: native submit and FormData follow the checked radio as options change`, async () => {
      const adapter = makeAdapter();
      const empty = { label: 'Empty', value: '' };
      const other = { label: 'First', value: 'a' };
      const handle = await adapter.mount({ label: 'Choice', required: true, name: 'choice', value: '', options: [empty, other] });
      try {
        const form = adapter.container!.querySelector('form')!;
        form.noValidate = false;
        let submits = 0;
        form.addEventListener('submit', () => { submits++; });
        const check = (valid: boolean, data: string[][]) => {
          expect(adapter.observe().form?.valid).toBe(valid);
          expect(form.checkValidity()).toBe(valid);
          expect([...new FormData(form)]).toEqual(data);
          const before = submits;
          form.requestSubmit();
          expect(submits - before).toBe(valid ? 1 : 0);
        };
        check(true, [['choice', '']]);
        await adapter.act({ kind: 'setProps', props: { options: [{ ...empty, disabled: true }, other] } });
        check(true, []);
        await adapter.act({ kind: 'setProps', props: { options: [other] } });
        check(false, []);
        await adapter.act({ kind: 'setProps', props: { options: [] } });
        check(true, []);
      } finally {
        await handle.unmount();
      }
    });
  }
});
