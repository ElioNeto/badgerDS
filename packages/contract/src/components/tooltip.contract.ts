import type { ComponentContract } from '../types';
import { keyBinding } from '../scenarios/descriptors';

export const contract: ComponentContract = {
  name: 'tooltip', parts: ['root', 'trigger', 'bubble'],
  props: [
    { name: 'content', type: 'string', required: true, description: 'Tooltip description.' },
    { name: 'placement', type: '"top" | "bottom" | "left" | "right"', required: false, default: 'top', description: 'Position relative to the trigger.' },
  ],
  events: [],
  states: [
    { name: 'hidden', description: 'The tooltip is not displayed.' },
    { name: 'visible', description: 'Focus or pointer interaction reveals the description.' },
  ],
  keyboard: [keyBinding('Escape', 'trigger', 'Dismiss the tooltip without dismissing a surrounding dialog.', 'WAI-ARIA APG Tooltip pattern')],
  scenarios: [
    { name: 'tooltip starts hidden', states: ['hidden'], props: { content: 'Helpful text' }, steps: [], expect: { events: [] } },
    { name: 'focus shows tooltip', states: ['visible'], props: { content: 'Helpful text' },
      steps: [{ kind: 'focus', target: 'trigger' }], expect: { focus: 'trigger', events: [] } },
    { name: 'Escape dismisses tooltip', states: ['hidden'], props: { content: 'Helpful text' },
      steps: [{ kind: 'focus', target: 'trigger' }, { kind: 'press', target: 'trigger', key: 'Escape' }], expect: { focus: 'trigger', events: [] } },
  ],
};
