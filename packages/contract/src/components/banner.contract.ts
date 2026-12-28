import type { ComponentContract } from '../types';
export const contract: ComponentContract = {
  name: 'banner', parts: ['root', 'message', 'dismiss'],
  props: [
    { name: 'message', type: 'string', required: true, description: 'Caller-provided status message.' },
    { name: 'tone', type: '"info" | "error" | "success" | "warning"', required: false, default: 'info', description: 'Message severity.' },
    { name: 'dismissible', type: 'boolean', required: false, default: false, description: 'Whether the dismiss control is shown.' },
    { name: 'dismissLabel', type: 'string', required: false, description: 'Accessible visible label for the dismiss button.' },
  ],
  events: [{ name: 'dismissed', payload: 'null', description: 'The user requested dismissal.' }],
  states: [
    { name: 'info', description: 'Informational status.' }, { name: 'error', description: 'Error alert.' },
    { name: 'dismissible', description: 'The banner has a dismiss button.' },
  ],
  keyboard: [],
  scenarios: [
    { name: 'information is a status', states: ['info'], props: { message: 'Ready' }, steps: [], expect: { aria: { message: { role: 'status' } }, events: [] } },
    { name: 'an error is an alert', states: ['error'], props: { message: 'Failed', tone: 'error' }, steps: [], expect: { aria: { message: { role: 'alert' } }, events: [] } },
    { name: 'dismissal emits', states: ['dismissible'], props: { message: 'Ready', dismissible: true, dismissLabel: 'Dismiss' },
      steps: [{ kind: 'click', target: 'dismiss' }], expect: { events: [{ name: 'dismissed', detail: null }] } },
  ],
};
