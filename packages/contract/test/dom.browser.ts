import { afterEach, describe, expect, it } from 'vitest';
import { OUTSIDE_PARTS, formEntries, performDomStep, readAria } from '../src/dom';
import type { ComponentContract } from '../src/types';

const contract: ComponentContract = {
  name: 'glyph',
  parts: ['root'],
  props: [],
  events: [],
  states: [{ name: 'labelled', description: 'Named.' }],
  keyboard: [],
  scenarios: [{ name: 'labelled', states: ['labelled'], props: {}, steps: [], expect: { aria: { root: { 'aria-label': 'A' } } } }],
};

let container: HTMLElement | null = null;
afterEach(() => {
  container?.remove();
  container = null;
});

describe('readAria', () => {
  it('reads every role, tabindex and aria-* attribute of a part, not only the expected ones, and the floor as null', () => {
    container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = '<x-host aria-busy="false"><svg aria-label="A" aria-describedby="hint" tabindex="-1" class="c"></svg></x-host>';
    const aria = readAria(contract, () => container!.querySelector('svg'), container);
    expect(aria).toEqual({
      root: { 'aria-describedby': 'hint', 'aria-label': 'A', role: null, tabindex: '-1' },
      [OUTSIDE_PARTS]: { 'x-host[0] aria-busy': 'false' },
    });
  });

  it('reports nothing outside the parts when no other element carries ARIA', () => {
    container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = '<span><svg aria-label="A"></svg></span>';
    expect(readAria(contract, () => container!.querySelector('svg'), container)).toEqual({ root: { 'aria-label': 'A', role: null } });
  });
});

describe('performDomStep', () => {
  const locate = (part: string) => container!.querySelector(`[data-part="${part}"]`);

  it('presses a key on its target, or on the focused element without one, as a real keyboard does', async () => {
    container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = '<input type="checkbox" data-part="root"><button data-part="other">B</button>';
    const box = locate('root') as HTMLInputElement;
    const presses: string[] = [];
    locate('other')!.addEventListener('keydown', (e) => presses.push((e as KeyboardEvent).key));
    await performDomStep({ kind: 'press', key: ' ', target: 'root' }, locate);
    expect([document.activeElement, box.checked]).toEqual([box, true]);
    await performDomStep({ kind: 'press', key: 'Tab' }, locate);
    expect(document.activeElement).toBe(locate('other'));
    await performDomStep({ kind: 'press', key: 'ArrowDown' }, locate);
    await performDomStep({ kind: 'press', key: 'Shift+Tab' }, locate);
    expect(presses).toEqual(['ArrowDown', 'Shift', 'Tab']);
    expect(document.activeElement).toBe(box);
  });

  it('types text into its target', async () => {
    container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = '<input data-part="root">';
    await performDomStep({ kind: 'type', text: 'a{b', target: 'root' }, locate);
    expect((locate('root') as HTMLInputElement).value).toBe('a{b');
  });

  it('refuses the form steps, which belong to a form adapter', async () => {
    await expect(performDomStep({ kind: 'submit' } as never, locate)).rejects.toThrow(/form adapter/);
  });
});

describe('formEntries', () => {
  it('lists the native form data as [name, value] strings, without disabled or unchecked controls', () => {
    container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = '<form><input type="checkbox" name="a" checked><input type="checkbox" name="b"><input type="checkbox" name="c" checked disabled><input type="radio" name="r" value="x" checked></form>';
    expect(formEntries(container.querySelector('form')!)).toEqual([['a', 'on'], ['r', 'x']]);
  });
});

describe('performDomStep on disabled controls', () => {
  it('clicks a disabled control and the label of one without waiting, and nothing happens', async () => {
    container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = '<label data-part="label"><input type="checkbox" data-part="root" disabled> Text</label>';
    const locate = (part: string) => container!.querySelector(`[data-part="${part}"]`);
    await performDomStep({ kind: 'click', target: 'label' }, locate);
    await performDomStep({ kind: 'click', target: 'root' }, locate);
    expect((locate('root') as HTMLInputElement).checked).toBe(false);
  });
});
