import type { ComponentContract, Scenario } from '../types';

const pending = { id: 'req-7', version: 2, state: 'pending', title: 'Update preview' };
export const approvalLabels = {
  region: 'Review changes', version: 'Revision', approve: 'Accept', deny: 'Decline',
  pending: 'Awaiting approval', approved: 'Approved', denied: 'Denied', sent: 'Decision requested', obsolete: 'Request out of date',
};
const props = { labels: approvalLabels, view: { state: 'ready', request: pending } };
const feedback = ['loading', 'empty', 'error', 'limit'].map((state): Scenario => ({
  name: state + ' replaces the request', states: [state], props,
  steps: [{ kind: 'setProps', props: { view: { state, message: 'Request unavailable' } } }],
  expect: { value: 'Request unavailable', events: [] },
}));

export const contract: ComponentContract = {
  name: 'approval-card', parts: ['root', 'status', 'approve', 'deny'],
  props: [{ name: 'labels', type: 'ApprovalLabels', required: true, description: 'Consumer-supplied names for the region, version, actions and statuses.' },
    { name: 'view', type: 'ApprovalView', required: true,
    description: 'A ready request with stable ID, monotonic integer version, title, optional description and authoritative state, or a loading/empty/error/limit message. Each version identifies immutable review content.' }],
  events: [{ name: 'decisionRequest', payload: 'ApprovalDecisionRequest',
    description: 'Intent only. Carries requestId, version, observed pending state and approve/deny. Consumers must revalidate authorization and atomically compare and apply the decision.' }],
  states: [
    { name: 'pending', description: 'An actionable version is displayed.' },
    { name: 'sent', description: 'An intent was emitted. The consumer still owns the pending decision.' },
    { name: 'approved', description: 'The owner reports approval.' },
    { name: 'denied', description: 'The owner reports denial.' },
    { name: 'obsolete', description: 'An older version, superseded ID or reopened terminal request cannot receive an intent.' },
    ...['loading', 'empty', 'error', 'limit'].map(name => ({ name, description: 'Displays the supplied message without actions.' })),
  ],
  keyboard: [
    { key: 'Enter', target: 'approve', effect: 'Request approval.', apg: 'APG Button pattern' },
    { key: ' ', target: 'deny', effect: 'Request denial.', apg: 'APG Button pattern' },
  ],
  scenarios: [
    { name: 'announces pending request', states: ['pending'], props, steps: [],
      expect: { value: 'Awaiting approval', aria: { status: { role: 'status', 'aria-atomic': 'true' } }, events: [] } },
    ...(['approve', 'deny'] as const).map((decision): Scenario => ({
      name: 'keyboard requests ' + decision, states: ['pending', 'sent'], props,
      steps: [{ kind: 'press', key: decision === 'approve' ? 'Enter' : ' ', target: decision }],
      expect: { value: 'Decision requested', events: [{ name: 'decisionRequest', detail: { requestId: 'req-7', version: 2, state: 'pending', decision } }] },
    })),
    ...(['approved', 'denied'] as const).map((state): Scenario => ({
      name: 'owner reports ' + state, states: [state], props,
      steps: [{ kind: 'setProps', props: { view: { state: 'ready', request: { ...pending, state } } } }],
      expect: { value: state === 'approved' ? 'Approved' : 'Denied', events: [] },
    })),
    { name: 'lower version stays closed', states: ['obsolete'], props,
      steps: [{ kind: 'setProps', props: { view: { state: 'ready', request: { ...pending, version: 1 } } } }],
      expect: { value: 'Request out of date', events: [] } },
    ...feedback,
  ],
};
