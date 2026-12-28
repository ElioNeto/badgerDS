import type { ComponentContract, JsonValue } from '../types';
import { keyBinding } from '../scenarios/descriptors';

const items: JsonValue[] = [{ value: 'edit', label: 'Edit' }, { value: 'copy', label: 'Copy', disabled: true }, { value: 'archive', label: 'Archive' }];
export const contract: ComponentContract = {
  name: 'menu', parts: ['root', 'trigger', 'menu', 'edit', 'copy', 'archive'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Accessible name and trigger label.' },
    { name: 'items', type: 'MenuItem[]', required: true, description: 'Menu actions in navigation order.' },
  ],
  events: [{ name: 'select', payload: 'string', description: 'Value of the activated enabled item. React uses onSelect; Angular uses selected.' }],
  states: [
    { name: 'closed', description: 'The menu is closed.' },
    { name: 'open', description: 'The menu is open and an item has focus.' },
    { name: 'disabled-item', description: 'A disabled item remains focusable but cannot be activated.' },
  ],
  keyboard: [
    ['ArrowDown', 'Open or move to the next item.'], ['ArrowUp', 'Open or move to the previous item.'],
    ['Home', 'Focus the first item.'], ['End', 'Focus the last item.'],
    ['Escape', 'Close and return focus to the trigger.'], ['Tab', 'Close and leave the menu.'],
    ['Printable character', 'Focus the next matching item.'],
  ].map(([key, effect]) => keyBinding(key, 'trigger', effect, 'WAI-ARIA APG Menu Button pattern')),
  scenarios: [
    { name: 'opens with focus on first item', states: ['open'], props: { label: 'Actions', items },
      steps: [{ kind: 'focus', target: 'trigger' }, { kind: 'press', target: 'trigger', key: 'ArrowDown' }],
      expect: { focus: 'edit', events: [] } },
    { name: 'disabled item receives focus but cannot activate', states: ['open', 'disabled-item'], props: { label: 'Actions', items },
      steps: [{ kind: 'focus', target: 'trigger' }, { kind: 'press', target: 'trigger', key: 'ArrowDown' },
        { kind: 'press', target: 'edit', key: 'ArrowDown' }, { kind: 'press', target: 'copy', key: 'Enter' }],
      expect: { focus: 'copy', events: [] } },
    { name: 'Escape closes and restores trigger focus', states: ['closed'], props: { label: 'Actions', items },
      steps: [{ kind: 'focus', target: 'trigger' }, { kind: 'press', target: 'trigger', key: 'ArrowDown' },
        { kind: 'press', target: 'edit', key: 'Escape' }], expect: { focus: 'trigger', events: [] } },
  ],
};
