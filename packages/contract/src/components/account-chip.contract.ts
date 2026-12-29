import type { ComponentContract, Scenario } from '../types';

const accounts = [{ id: 'north', name: 'North' }, { id: 'south', name: 'South' }];
export const labels = {
  current: 'Current account: {account}', noActive: 'No active account', switchAccount: 'Switch account',
  confirmTitle: 'Switch to {account}?', taskInProgress: 'A task is in progress on the current account.',
  cancel: 'Cancel', confirm: 'Confirm switch', loading: 'Loading accounts…', empty: 'No accounts available.',
  error: 'Unable to load accounts.', limit: 'Account limit reached.',
};
const initial = { labels, accounts, activeId: 'north' };
const request = { name: 'switchRequested', detail: { fromId: 'north', toId: 'south' } };
const messages = {
  loading: 'Loading accounts…', empty: 'No accounts available.',
  error: 'Unable to load accounts.', limit: 'Current account: North',
};
const stateScenarios: Scenario[] = Object.entries(messages).map(([state, message]) => ({
  name: `reports ${state} without requesting a switch`, props: { ...initial, state }, states: [state],
  steps: [], expect: { value: message, events: [], aria: { announcement: { 'aria-live': 'polite' } } },
}));

export const contract: ComponentContract = {
  name: 'account-chip', parts: ['root', 'announcement', 'picker', 'cancel', 'confirm'],
  props: [
    { name: 'labels', type: 'AccountChipLabels', required: true, description: 'Localized messages and actions. Both current and confirmTitle interpolate {account} (displayLabel or name) and {id} as text.' },
    { name: 'accounts', type: 'readonly AccountOption[]', required: true, description: 'Options with stable, unique nonempty IDs and text names. Supply a distinct localized displayLabel for each namesake. The picker, confirmation and current account use that label.' },
    { name: 'activeId', type: 'string | null', required: true, description: 'Account applied by the owner, or null before selection.' },
    { name: 'taskInProgress', type: 'boolean', required: false, default: false, description: 'Ask for explicit confirmation before emitting a request.' },
    { name: 'state', type: 'AccountChipState', required: false, default: 'ready', description: 'Data availability or account limit.' },
  ],
  events: [{ name: 'switchRequested', payload: 'AccountSwitch', description: 'Source and destination IDs. The owner applies the change by updating activeId.' }],
  states: [
    { name: 'ready', description: 'Shows the active account and offers available alternatives.' },
    { name: 'confirming', description: 'A task is in progress. Confirmation names the destination and starts on Cancel.' },
    { name: 'loading', description: 'Accounts are being loaded.' },
    { name: 'empty', description: 'No accounts are available.' },
    { name: 'error', description: 'Accounts could not be loaded.' },
    { name: 'limit', description: 'Shows the active account and the limit message. Switching is unavailable.' },
  ],
  keyboard: [
    { key: 'ArrowDown', target: 'picker', effect: 'Choose an alternative account.', apg: 'Native single-select' },
    { key: 'Enter', target: 'confirm', effect: 'Confirm a pending account switch.', apg: 'APG Dialog and Button patterns' },
    { key: 'Escape', target: 'cancel', effect: 'Dismiss a pending account switch.', apg: 'APG Dialog pattern' },
  ],
  scenarios: [
    ...stateScenarios,
    { name: 'requests an idle switch without announcing an unapplied change', states: ['ready'], props: initial,
      steps: [{ kind: 'press', target: 'picker', key: 'ArrowDown' }], expect: { value: messages.limit, events: [request] } },
    { name: 'waits for confirmation', states: ['confirming'], props: { ...initial, taskInProgress: true },
      steps: [{ kind: 'press', target: 'picker', key: 'ArrowDown' }], expect: { focus: 'cancel', events: [] } },
    { name: 'confirms the pending switch', states: ['confirming'], props: { ...initial, taskInProgress: true },
      steps: [{ kind: 'press', target: 'picker', key: 'ArrowDown' }, { kind: 'press', target: 'confirm', key: 'Enter' }],
      expect: { events: [request], value: messages.limit } },
    { name: 'escape cancels the request', states: ['confirming'], props: { ...initial, taskInProgress: true },
      steps: [{ kind: 'press', target: 'picker', key: 'ArrowDown' }, { kind: 'press', target: 'cancel', key: 'Escape' }],
      expect: { focus: 'picker', events: [] } },
    { name: 'announces the committed account', states: ['ready'], props: initial,
      steps: [{ kind: 'setProps', props: { activeId: 'south' } }], expect: { value: 'Current account: South', events: [] } },
  ],
};
