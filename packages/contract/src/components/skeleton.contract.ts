import type { ComponentContract } from '../types';
export const contract: ComponentContract = {
  name: 'skeleton', parts: ['root'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Accessible name of the loading region.' },
    { name: 'shape', type: '"text" | "rectangle" | "circle"', required: false, default: 'text', description: 'Decorative placeholder shape.' },
  ],
  events: [],
  states: [{ name: 'busy', description: 'Content is loading.' }],
  keyboard: [],
  scenarios: [{ name: 'the loading region is busy', states: ['busy'], props: { label: 'Loading' }, steps: [], expect: { aria: { root: { 'aria-busy': 'true' } }, events: [] } }],
};
