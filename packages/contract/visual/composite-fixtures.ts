import { labels as accountLabels } from '../src/components/account-chip.contract';
import { approvalLabels } from '../src/components/approval-card.contract';
import { diffLabels } from '../src/components/diff.contract';
import { labels as kanbanLabels } from '../src/components/kanban.contract';

export const compositeFixtures = {
  'session-list': {
    label: 'Sessions', emptyLabel: 'No sessions', selectedId: 'preview',
    sessions: [
      { id: 'preview', label: 'Build preview', description: 'Review the latest build', badge: { state: 'running', label: 'Running' } },
      { id: 'layout', label: 'Layout check', badge: { state: 'done', label: 'Done' } },
    ],
  },
  transcript: {
    label: 'Conversation',
    notices: { loading: 'Loading messages', empty: 'No messages', error: 'Transcript unavailable', limit: 'Earlier messages omitted' },
    messages: [{ author: 'Operator', text: 'Check the preview.' }, { author: 'Agent', text: 'The preview is ready.' }],
  },
  'account-chip': {
    labels: accountLabels, activeId: 'studio', taskInProgress: true,
    accounts: [{ id: 'studio', name: 'Studio' }, { id: 'workshop', name: 'Workshop' }],
  },
  'approval-card': {
    labels: approvalLabels, view: { state: 'ready', request: {
      id: 'preview-4', version: 2, state: 'pending', title: 'Replace the preview?',
      description: 'Update the draft with the reviewed text.',
    } },
  },
  diff: {
    label: 'preview.txt', labels: diffLabels, view: { state: 'ready', changes: [
      { value: 'Preview' }, { value: 'Draft text', removed: true }, { value: 'Reviewed text', added: true },
    ] },
  },
  'live-terminal': {
    label: 'Build output', state: 'limit',
    notices: { loading: 'Connecting', empty: 'Waiting for output', error: 'Output unavailable', limit: 'Showing recent output' },
    lines: ['> build preview', 'Preparing assets', 'Build complete'],
  },
  kanban: {
    label: 'Review board', labels: kanbanLabels, columns: [
      { id: 'planned', title: 'Planned', cards: [{ id: 'preview', title: 'Check preview' }] },
      { id: 'done', title: 'Done', cards: [] },
    ],
  },
  'state-indicator': {
    agentId: 'preview', agentLabel: 'Preview agent', data: { kind: 'ready', state: 'awaiting-approval', label: 'Awaiting approval' },
    actionLabel: 'View activity',
  },
} as const;

export type CompositeKind = keyof typeof compositeFixtures;
