import type { JsonValue, PropSpec, Scenario, StateSpec } from '../types';

export function logProps(component: 'Transcript' | 'LiveTerminal', entries: PropSpec): PropSpec[] {
  return [
    { name: 'label', type: 'string', required: true, description: 'Consumer-supplied accessible log name, up to 256 UTF-16 units.' },
    { name: 'notices', type: `${component}Notices`, required: true,
      description: 'Consumer-supplied text for loading, empty, error and limit, up to 1024 UTF-16 units each. Ready has no notice.' },
    entries,
    { name: 'offset', type: 'number', required: false, default: 0,
      description: 'Count of entries discarded before this snapshot. Increase it by the number removed from the front to preserve row identity. A positive offset signals partial history. Both the offset and the last absolute index must be nonnegative safe integers; an invalid offset is treated as zero.' },
    { name: 'state', type: `${component}State`, required: false, default: 'ready',
      description: 'ready, loading, empty, error or limit. A local cut also triggers limit. Loading, empty and error hide previous output.' },
  ];
}

export function logStates(): StateSpec[] {
  return [
    { name: 'ready', description: 'Chronological entries in a named live log.' },
    { name: 'loading', description: 'Busy log with a visible loading notice.' },
    { name: 'empty', description: 'Empty notice when there are no entries.' },
    { name: 'error', description: 'The source is unavailable, with an alert.' },
    { name: 'limit', description: 'Partial output with a visible notice.' },
  ];
}

export function logScenarios(label: string, notices: Record<'loading' | 'empty' | 'error' | 'limit', string>, entries: Record<string, JsonValue[]>): Scenario[] {
  return [
    { name: 'entries arrive', states: ['ready'], props: { label, notices }, steps: [{ kind: 'setProps', props: entries }],
      expect: { value: 'ready', aria: { root: { role: 'log', 'aria-label': label, 'aria-busy': 'false' } } } },
    { name: 'waiting for source', states: ['loading'], props: { label, notices, state: 'loading', ...entries }, steps: [],
      expect: { value: 'loading', aria: { root: { 'aria-busy': 'true' }, notice: { role: 'status' } } } },
    { name: 'no entries', states: ['empty'], props: { label, notices }, steps: [], expect: { value: 'empty', aria: { notice: { role: 'status' } } } },
    { name: 'source failed', states: ['error'], props: { label, notices, ...entries }, steps: [{ kind: 'setProps', props: { state: 'error' } }],
      expect: { value: 'error', aria: { notice: { role: 'alert' } } } },
    { name: 'source limit', states: ['limit'], props: { label, notices, ...entries, state: 'limit' }, steps: [],
      expect: { value: 'limit', aria: { notice: { role: 'status' } } } },
  ];
}
