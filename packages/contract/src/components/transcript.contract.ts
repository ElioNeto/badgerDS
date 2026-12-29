import type { ComponentContract } from '../types';

const messages = [{ author: 'Operator', text: 'Check the build.' }, { author: 'Agent', text: 'The build is ready.' }];

const label = 'Build conversation';
const notices = {
  loading: 'Loading transcript…', empty: 'No messages yet.',
  error: 'Could not load the transcript.', limit: 'Showing a partial transcript.',
};

export const contract: ComponentContract = {
  name: 'transcript',
  parts: ['root', 'notice'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Consumer-supplied accessible log name, up to 256 UTF-16 units.' },
    { name: 'notices', type: 'TranscriptNotices', required: true,
      description: 'Consumer-supplied text for loading, empty, error and limit, up to 1024 UTF-16 units each. Ready has no notice.' },
    { name: 'messages', type: 'readonly TranscriptMessage[]', required: false, default: [],
      description: 'Chronological snapshot of messages with author and text fields. Display the newest 100 messages, up to 80 UTF-16 units per author and 2048 per message body. Tabs are preserved. Message bodies preserve LF and normalize CRLF to LF; other terminal controls are shown visibly. Markup and URLs are plain text. All truncated fields append an ellipsis (…) beyond the stated input limit, without splitting a surrogate pair.' },
    { name: 'offset', type: 'number', required: false, default: 0,
      description: 'Count of entries discarded before this snapshot. Increase it by the number removed from the front to preserve row identity. A positive offset signals partial history. Both the offset and the last absolute index must be nonnegative safe integers; an invalid offset is treated as zero.' },
    { name: 'state', type: 'TranscriptState', required: false, default: 'ready',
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
    { name: 'entries arrive', states: ['ready'], props: { label, notices }, steps: [{ kind: 'setProps', props: { messages } }],
      expect: { value: 'ready', aria: { root: { role: 'log', 'aria-label': label, 'aria-busy': 'false' } } } },
    { name: 'waiting for source', states: ['loading'], props: { label, notices, state: 'loading', messages }, steps: [],
      expect: { value: 'loading', aria: { root: { 'aria-busy': 'true' }, notice: { role: 'status' } } } },
    { name: 'no entries', states: ['empty'], props: { label, notices }, steps: [], expect: { value: 'empty', aria: { notice: { role: 'status' } } } },
    { name: 'source failed', states: ['error'], props: { label, notices, messages }, steps: [{ kind: 'setProps', props: { state: 'error' } }],
      expect: { value: 'error', aria: { notice: { role: 'alert' } } } },
    { name: 'source limit', states: ['limit'], props: { label, notices, messages, state: 'limit' }, steps: [],
      expect: { value: 'limit', aria: { notice: { role: 'status' } } } },
  ],
};
