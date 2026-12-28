import { afterEach, describe, expect, it } from 'vitest';
import { OUTSIDE_PARTS, readAria } from '../src/dom';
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
