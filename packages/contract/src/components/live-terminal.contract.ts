import type { ComponentContract } from '../types';

const lines = ['Starting task', 'Task ready'];

const label = 'Task output';
const notices = {
  loading: 'Connecting to terminal…', empty: 'Waiting for output.',
  error: 'Could not read terminal output.', limit: 'Showing partial terminal output.',
};

export const contract: ComponentContract = {
  name: 'live-terminal',
  parts: ['root', 'notice'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Consumer-supplied accessible log name, up to 256 UTF-16 units.' },
    { name: 'notices', type: 'LiveTerminalNotices', required: true,
      description: 'Consumer-supplied text for loading, empty, error and limit, up to 1024 UTF-16 units each. Ready has no notice.' },
    { name: 'lines', type: 'readonly string[]', required: false, default: [],
      description: 'Snapshot of output lines in chronological order. Display the newest 200 lines and the first 1024 UTF-16 units of each line. Tabs are preserved; embedded line breaks and other terminal controls are shown visibly. Markup and URLs are plain text. All truncated fields append an ellipsis (…) beyond the stated input limit, without splitting a surrogate pair.' },
    { name: 'offset', type: 'number', required: false, default: 0,
      description: 'Count of entries discarded before this snapshot. Increase it by the number removed from the front to preserve row identity. A positive offset signals partial history. Both the offset and the last absolute index must be nonnegative safe integers; an invalid offset is treated as zero.' },
    { name: 'state', type: 'LiveTerminalState', required: false, default: 'ready',
      description: 'ready, loading, empty, error or limit. A local cut also triggers limit. Loading, empty and error hide previous output.' },
  ],
  events: [],
  keyboard: [],
  states: [
    { name: 'ready', description: 'Chronological entries in a named live log.' },
    { name: 'loading', description: 'Busy log with a visible loading notice.' },
    { name: 'empty', description: 'Empty notice when there are no entries.' },
    { name: 'error', description: 'The source is unavailable, with an alert.' },
    { name: 'limit', description: 'Partial output with a visible notice.' },
  ],
  scenarios: [
    { name: 'entries arrive', states: ['ready'], props: { label, notices }, steps: [{ kind: 'setProps', props: { lines } }],
      expect: { value: 'ready', aria: { root: { role: 'log', 'aria-label': label, 'aria-busy': 'false' } } } },
    { name: 'waiting for source', states: ['loading'], props: { label, notices, state: 'loading', lines }, steps: [],
      expect: { value: 'loading', aria: { root: { 'aria-busy': 'true' }, notice: { role: 'status' } } } },
    { name: 'no entries', states: ['empty'], props: { label, notices }, steps: [], expect: { value: 'empty', aria: { notice: { role: 'status' } } } },
    { name: 'source failed', states: ['error'], props: { label, notices, lines }, steps: [{ kind: 'setProps', props: { state: 'error' } }],
      expect: { value: 'error', aria: { notice: { role: 'alert' } } } },
    { name: 'source limit', states: ['limit'], props: { label, notices, lines, state: 'limit' }, steps: [],
      expect: { value: 'limit', aria: { notice: { role: 'status' } } } },
  ],
};
