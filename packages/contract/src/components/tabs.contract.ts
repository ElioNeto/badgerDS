import type { ComponentContract } from '../types';
import { keyBinding } from '../scenarios/descriptors';

const tabs = [{ value: 'one', label: 'First' }, { value: 'two', label: 'Second' }, { value: 'three', label: 'Third' }];
const keyboard = [
  ['ArrowRight', 'Move focus to the next tab, wrapping at the end.'],
  ['ArrowLeft', 'Move focus to the previous tab, wrapping at the start.'],
  ['Home', 'Move focus to the first tab.'],
  ['End', 'Move focus to the last tab.'],
  ['Enter', 'Activate the focused tab in manual mode.'],
  [' ', 'Activate the focused tab in manual mode.'],
  ['Tab', 'Move focus into the active panel.'],
].map(([key, effect]) => keyBinding(key, 'tab-one', effect, 'WAI-ARIA APG Tabs pattern'));

export const contract: ComponentContract = {
  name: 'tabs', parts: ['root', 'tab-one', 'tab-two', 'tab-three', 'panel-one', 'panel-two', 'panel-three'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Accessible name of the tab list.' },
    { name: 'tabs', type: 'Tab[]', required: true, description: 'Tabs and their panels.' },
    { name: 'value', type: 'string', required: true, description: 'Selected tab value.' },
    { name: 'activation', type: '"automatic" | "manual"', required: false, default: 'automatic', description: 'Whether focus immediately selects a tab.' },
  ],
  events: [{ name: 'changed', payload: 'string', description: 'Selected tab value.' }],
  states: [
    { name: 'selected', description: 'The selected tab exposes its panel.' },
    { name: 'focused', description: 'Keyboard focus is visible on a tab.' },
    { name: 'manual', description: 'Focus changes independently of selection until activation.' },
  ],
  keyboard,
  scenarios: [
    { name: 'automatic activation selects the next tab', states: ['selected', 'focused'],
      props: { label: 'Sections', tabs, value: 'one', activation: 'automatic' },
      steps: [{ kind: 'focus', target: 'tab-one' }, { kind: 'press', key: 'ArrowRight', target: 'tab-one' }],
      expect: { value: 'two', focus: 'tab-two', events: [{ name: 'changed', detail: 'two' }] } },
    { name: 'manual activation keeps selection until Enter', states: ['manual', 'focused'],
      props: { label: 'Sections', tabs, value: 'one', activation: 'manual' },
      steps: [{ kind: 'focus', target: 'tab-one' }, { kind: 'press', key: 'ArrowRight', target: 'tab-one' }],
      expect: { value: 'one', focus: 'tab-two', events: [] } },
    { name: 'manual activation selects the focused tab', states: ['manual', 'selected'],
      props: { label: 'Sections', tabs, value: 'one', activation: 'manual' },
      steps: [{ kind: 'focus', target: 'tab-one' }, { kind: 'press', key: 'ArrowRight', target: 'tab-one' }, { kind: 'press', key: 'Enter', target: 'tab-two' }],
      expect: { value: 'two', focus: 'tab-two', events: [{ name: 'changed', detail: 'two' }] } },
  ],
};
