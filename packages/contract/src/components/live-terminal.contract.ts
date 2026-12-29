import type { ComponentContract } from '../types';
import { logProps, logScenarios, logStates } from '../scenarios/log';

const lines = ['Starting task', 'Task ready'];

const label = 'Task output';
const notices = {
  loading: 'Connecting to terminal…', empty: 'Waiting for output.',
  error: 'Could not read terminal output.', limit: 'Showing partial terminal output.',
};

export const contract: ComponentContract = {
  name: 'live-terminal',
  parts: ['root', 'notice'],
  props: logProps('LiveTerminal', {
    name: 'lines', type: 'readonly string[]', required: false, default: [],
    description: 'Snapshot of output lines in chronological order. Display the newest 200 lines and the first 1024 UTF-16 units of each line. Tabs are preserved; embedded line breaks and other terminal controls are shown visibly. Markup and URLs are plain text. All truncated fields append an ellipsis (…) beyond the stated input limit, without splitting a surrogate pair.',
  }),
  events: [],
  keyboard: [],
  states: logStates(),
  scenarios: logScenarios(label, notices, { lines }),
};
