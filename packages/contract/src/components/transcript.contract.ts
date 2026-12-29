import type { ComponentContract } from '../types';
import { logProps, logScenarios, logStates } from '../scenarios/log';

const messages = [{ author: 'Operator', text: 'Check the build.' }, { author: 'Agent', text: 'The build is ready.' }];

const label = 'Build conversation';
const notices = {
  loading: 'Loading transcript…', empty: 'No messages yet.',
  error: 'Could not load the transcript.', limit: 'Showing a partial transcript.',
};

export const contract: ComponentContract = {
  name: 'transcript',
  parts: ['root', 'notice'],
  props: logProps('Transcript', {
    name: 'messages', type: 'readonly TranscriptMessage[]', required: false, default: [],
    description: 'Chronological snapshot of messages with author and text fields. Display the newest 100 messages, up to 80 UTF-16 units per author and 2048 per message body. Tabs are preserved. Message bodies preserve LF and normalize CRLF to LF; other terminal controls are shown visibly. Markup and URLs are plain text. All truncated fields append an ellipsis (…) beyond the stated input limit, without splitting a surrogate pair.',
  }),
  events: [],
  keyboard: [],
  states: logStates(),
  scenarios: logScenarios(label, notices, { messages }),
};
