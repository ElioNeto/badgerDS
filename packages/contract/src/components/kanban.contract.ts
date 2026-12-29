import type { ComponentContract, Scenario } from '../types';

const columns = [{ id: 'todo', title: 'To do', cards: [{ id: 'draft', title: 'Write draft' }] },
  { id: 'done', title: 'Done', cards: [] }];
export const labels = {
  loading: 'Loading board…', empty: 'No cards on this board.', emptyColumn: 'No cards.',
  error: 'Unable to load board.', limit: 'Board limit reached. Moves are unavailable.', moveTo: 'Move to {column}',
};
const initial = { labels, label: 'Review board', columns };
const request = { name: 'moveRequested', detail: { cardId: 'draft', fromColumnId: 'todo', toColumnId: 'done' } };
const messages = { loading: 'Loading board…', empty: 'No cards on this board.', error: 'Unable to load board.',
  limit: 'Board limit reached. Moves are unavailable.' };
const stateScenarios: Scenario[] = Object.entries(messages).map(([state, message]) => ({
  name: `reports ${state} without move actions`, props: { ...initial, state }, states: [state],
  steps: [], expect: { value: message, events: [] },
}));

export const contract: ComponentContract = {
  name: 'kanban', parts: ['root', 'move'],
  props: [
    { name: 'labels', type: 'KanbanLabels', required: true, description: 'Localized state messages and moveTo action template. The {column} placeholder interpolates a destination as text.' },
    { name: 'label', type: 'string', required: true, description: 'Visible board title and accessible name.' },
    { name: 'columns', type: 'readonly KanbanColumn[]', required: true, description: 'Ordered columns with id, title and ordered cards. Each card has an id unique across the board and a text title.' },
    { name: 'state', type: 'KanbanState', required: false, default: 'ready', description: 'Data availability or board limit.' },
  ],
  events: [{ name: 'moveRequested', payload: 'KanbanMove', description: 'The owner applies the requested IDs to the columns. Focus follows the initiating control to the moved card across loading. Transferring focus to another control or pressing outside the board before or during loading cancels restoration, including on non-focusable content.' }],
  states: [
    { name: 'ready', description: 'Cards provide a native button per destination column.' },
    { name: 'loading', description: 'The board is being loaded.' },
    { name: 'empty', description: 'No cards to display. An empty individual column also has empty-state text.' },
    { name: 'error', description: 'The board could not be loaded.' },
    { name: 'limit', description: 'The available board remains visible with a limit notice and no move controls.' },
  ],
  keyboard: [{ key: 'Enter', target: 'move', effect: 'Request a move to the named column.', apg: 'APG Button pattern' },
    { key: ' ', target: 'move', effect: 'Request a move to the named column.', apg: 'APG Button pattern' }],
  scenarios: [
    ...stateScenarios,
    { name: 'enter requests a move', props: initial, states: ['ready'], steps: [{ kind: 'press', target: 'move', key: 'Enter' }], expect: { events: [request] } },
    { name: 'space requests a move', props: initial, states: ['ready'], steps: [{ kind: 'press', target: 'move', key: ' ' }], expect: { events: [request] } },
    { name: 'pointer activation requests the same move', props: initial, states: ['ready'], steps: [{ kind: 'click', target: 'move' }], expect: { events: [request] } },
  ],
};
