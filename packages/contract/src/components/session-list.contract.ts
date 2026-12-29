import type { ComponentContract, Scenario } from '../types';

const sessions = [{ id: 's-31', label: 'Design' }, { id: 's-45', label: 'Review' }];
const props = { label: 'Sessions', emptyLabel: 'No sessions available', sessions, selectedId: 's-31' };
const list = ['Design', 'Review'];

export const contract: ComponentContract = {
  name: 'session-list',
  parts: ['root', 'message', 'first', 'second'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Accessible name of the sessions region.' },
    { name: 'sessions', type: 'readonly SessionListItem[]', required: true, description: 'Rows in display order, with a unique stable id, visible label, optional description and optional agent state badge.' },
    { name: 'selectedId', type: 'string', required: false, description: 'Only the matching row is marked current.' },
    { name: 'emptyLabel', type: 'string', required: true, description: 'Visible message for an empty list.' },
    { name: 'feedback', type: 'SessionListFeedback', required: false, description: 'Consumer message and kind (loading, error or limit). Limit preserves the available rows.' },
  ],
  events: [{ name: 'sessionSelect', payload: 'SessionSelection', description: 'Requests selection by stable id. The consumer owns selectedId.' }],
  states: [
    { name: 'ready', description: 'Each row is a native button named by its visible content.' },
    { name: 'loading', description: 'Announce the loading message and hide stale rows.' },
    { name: 'empty', description: 'Announce emptyLabel when no rows or feedback are supplied.' },
    { name: 'error', description: 'Announce the error and hide stale rows.' },
    { name: 'limit', description: 'Announce a limit and keep the loaded rows available.' },
  ],
  keyboard: ['Enter', ' '].map(key => ({ key, target: 'second', effect: 'Request selection of the focused session.', apg: 'APG Button pattern' })),
  scenarios: [
    ...['Enter', ' '].map((key): Scenario => ({
      name: `request the second session with ${key === ' ' ? 'Space' : key}`, states: ['ready'], props,
      steps: [{ kind: 'press', target: 'second', key }],
      expect: { value: { rows: list, message: '' }, aria: { root: { 'aria-label': 'Sessions' }, first: { 'aria-current': 'true' }, second: { 'aria-current': null } },
        events: [{ name: 'sessionSelect', detail: { id: 's-45' } }], focus: 'second' },
    })),
    ...(['loading', 'error', 'limit'] as const).map((kind): Scenario => ({
      name: `present the supplied ${kind} message`, states: [kind], props,
      steps: [{ kind: 'setProps', props: { feedback: { kind, label: kind } } }],
      expect: { value: { rows: kind === 'limit' ? list : [], message: kind }, aria: { message: { role: 'status', 'aria-atomic': 'true' } }, events: [] },
    })),
    { name: 'focus moves to the next session when its predecessor is removed', states: ['ready'], props,
      steps: [{ kind: 'focus', target: 'first' }, { kind: 'setProps', props: { sessions: [sessions[1]] } }],
      expect: { value: { rows: ['Review'], message: '' }, focus: 'first', events: [] } },
    { name: 'removing the focused last session falls back to its predecessor', states: ['ready'], props,
      steps: [{ kind: 'focus', target: 'second' }, { kind: 'setProps', props: { sessions: [sessions[0]] } }],
      expect: { focus: 'first', events: [] } },
    { name: 'loading moves focus from a hidden row to the region', states: ['loading'], props,
      steps: [{ kind: 'focus', target: 'second' }, { kind: 'setProps', props: { feedback: { kind: 'loading', label: 'Loading' } } }],
      expect: { value: { rows: [], message: 'Loading' }, focus: 'root', aria: { root: { tabindex: '-1' } }, events: [] } },
    { name: 'last row removed', states: ['empty'], props,
      steps: [{ kind: 'focus', target: 'first' }, { kind: 'setProps', props: { sessions: [] } }],
      expect: { value: { rows: [], message: props.emptyLabel }, focus: 'root', events: [] } },
  ],
};
