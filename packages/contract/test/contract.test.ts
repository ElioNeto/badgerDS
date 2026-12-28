import { describe, expect, it } from 'vitest';
import { observedAria, validateContract } from '../src/validate';
import type { ComponentContract } from '../src/types';

// Every component contract under src/components/ is validated here, so a new contract is covered by adding the file.
const modules = import.meta.glob<{ contract: ComponentContract }>('../src/components/*.contract.ts', { eager: true });

const minimal = (): ComponentContract => ({
  name: 'toggle',
  parts: ['root'],
  props: [{ name: 'label', type: 'string', required: true, description: 'Visible label.' }],
  events: [{ name: 'changed', payload: 'boolean', description: 'New value.' }],
  states: [{ name: 'off', description: 'Not pressed.' }],
  keyboard: [{ key: ' ', target: 'root', effect: 'Toggles.', apg: 'APG Switch pattern' }],
  scenarios: [{ name: 'starts off', states: ['off'], props: { label: 'A' }, steps: [{ kind: 'focus', target: 'root' }], expect: { aria: { root: { role: 'switch' } } } }],
});

describe('validateContract', () => {
  it('accepts a well-formed contract', () => {
    expect(validateContract(minimal())).toEqual([]);
  });

  it('reports a state without a scenario', () => {
    const c = minimal();
    c.states.push({ name: 'on', description: 'Pressed.' });
    expect(validateContract(c)).toContain('state "on" has no scenario');
  });

  it('reports unknown states, parts, props and events used by a scenario', () => {
    const c = minimal();
    c.scenarios.push({
      name: 'broken',
      states: ['ghost'],
      props: { label: 'A', extra: 1 },
      steps: [{ kind: 'click', target: 'thumb' }, { kind: 'setProps', props: { other: true } }],
      expect: { aria: { listbox: { role: 'listbox' } }, events: [{ name: 'opened', detail: null }] },
    });
    expect(validateContract(c)).toEqual([
      'scenario "broken": unknown state "ghost"',
      'scenario "broken": unknown prop "extra"',
      'scenario "broken": step 0 targets unknown part "thumb"',
      'scenario "broken": step 1 sets unknown prop "other"',
      'scenario "broken": expects unknown part "listbox"',
      'scenario "broken": expects unknown event "opened"',
    ]);
  });

  it('reports a scenario that omits a required prop, duplicate names and a keyboard target that is not a part', () => {
    const c = minimal();
    c.scenarios.push({ ...c.scenarios[0]!, props: {} });
    c.props.push({ ...c.props[0]! });
    c.keyboard.push({ key: 'Enter', target: 'thumb', effect: 'Toggles.', apg: 'APG Switch pattern' });
    expect(validateContract(c)).toEqual([
      'duplicate prop "label"',
      'duplicate scenario "starts off"',
      'keyboard "Enter" targets unknown part "thumb"',
      'scenario "starts off": missing required prop "label"',
    ]);
  });

  it('requires a root part, a kebab-case name and an APG reference on every key', () => {
    const c = minimal();
    c.name = 'Toggle';
    c.parts = ['thumb'];
    c.keyboard[0]!.target = 'thumb';
    c.keyboard[0]!.apg = '';
    c.scenarios[0]!.steps = [];
    c.scenarios[0]!.expect = {};
    expect(validateContract(c)).toEqual(['name "Toggle" is not kebab-case', 'parts must include "root"', 'keyboard " " has no APG reference']);
  });
});

describe('observedAria', () => {
  it('lists, per part, role and every attribute any scenario expects, sorted', () => {
    const c = minimal();
    c.parts.push('thumb');
    c.scenarios.push({ ...c.scenarios[0]!, name: 'more', expect: { aria: { root: { 'aria-label': 'A', 'aria-checked': 'false' }, thumb: { 'aria-hidden': 'true' } } } });
    expect(observedAria(c)).toEqual({ root: ['aria-checked', 'aria-label', 'role'], thumb: ['aria-hidden', 'role'] });
  });
});

describe('component contracts', () => {
  const entries = Object.entries(modules);

  it('there is at least one contract', () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  for (const [file, { contract }] of entries) {
    it(`${file} is valid and named after its file`, () => {
      expect(validateContract(contract)).toEqual([]);
      expect(file).toBe(`../src/components/${contract.name}.contract.ts`);
    });
  }
});
