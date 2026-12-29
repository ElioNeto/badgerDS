import type { ComponentContract, Scenario } from '../types';

export const diffLabels = { added: 'Added', removed: 'Removed', unchanged: 'Unchanged', empty: 'No changes' };
const feedback = ['loading', 'empty', 'error', 'limit'].map((state): Scenario => ({
  name: state + ' feedback', states: [state],
  props: { label: 'Preview', labels: diffLabels, view: { state, message: 'Patch unavailable' } }, steps: [],
  expect: { value: 'Patch unavailable', aria: { status: { role: 'status' } }, events: [] },
}));

export const contract: ComponentContract = {
  name: 'diff', parts: ['root', 'status'],
  props: [
    { name: 'label', type: 'string', required: true, description: 'Visible caption identifying the comparison.' },
    { name: 'labels', type: 'DiffLabels', required: true, description: 'Consumer-supplied labels for change kinds and an empty result.' },
    { name: 'view', type: 'DiffView', required: true, description: 'A ready sequence of text runs compatible with jsdiff diffLines (value, added, removed), or a loading/empty/error/limit message. Each run keeps its text and whitespace, including line endings.' },
  ],
  events: [], keyboard: [],
  states: [
    { name: 'ready', description: 'Ordered groups of unchanged, removed and added text with explicit visible labels.' },
    ...['loading', 'empty', 'error', 'limit'].map(name => ({ name, description: 'Displays the supplied status message.' })),
  ],
  scenarios: [
    { name: 'displays text runs in source order', states: ['ready'],
      props: { label: 'Preview', labels: diffLabels, view: { state: 'ready', changes: [{ value: 'a\n' }, { value: 'b\n', removed: true }, { value: 'c\n', added: true }] } },
      steps: [], expect: { value: ['a\n', 'b\n', 'c\n'], events: [] } },
    { name: 'empty result', states: ['empty'], props: { label: 'Preview', labels: diffLabels, view: { state: 'ready', changes: [] } },
      steps: [], expect: { value: 'No changes', events: [] } },
    ...feedback,
  ],
};
