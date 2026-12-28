import type { ComponentContract } from '../types';
export const contract: ComponentContract = {
  name: 'toast', parts: ['root', 'action'],
  props: [
    { name: 'toasts', type: 'Toast[]', required: true, description: 'Notifications with stable IDs and caller-provided messages.' },
    { name: 'politeness', type: '"polite" | "assertive"', required: false, default: 'polite', description: 'Announcement urgency.' },
    { name: 'autoDismiss', type: 'boolean', required: false, default: false, description: 'Enable automatic dismissal after the token-defined minimum.' },
  ],
  events: [
    { name: 'dismissed', payload: 'string', description: 'ID of a toast whose timeout elapsed.' },
    { name: 'action', payload: 'string', description: 'ID of the toast whose action was activated.' },
  ],
  states: [
    { name: 'empty', description: 'A mounted, empty live region.' },
    { name: 'visible', description: 'A notification is visible and announced.' },
    { name: 'action', description: 'A notification offers an action.' },
  ],
  keyboard: [],
  scenarios: [
    { name: 'empty region', states: ['empty'], props: { toasts: [] }, steps: [], expect: { events: [] } },
    { name: 'a notification is added', states: ['visible'], props: { toasts: [] },
      steps: [{ kind: 'setProps', props: { toasts: [{ id: 'one', message: 'Saved' }] } }], expect: { events: [] } },
    { name: 'action emits its toast ID', states: ['action'], props: { toasts: [{ id: 'one', message: 'Saved', actionLabel: 'Undo' }] },
      steps: [{ kind: 'click', target: 'action' }], expect: { events: [{ name: 'action', detail: 'one' }] } },
  ],
};
