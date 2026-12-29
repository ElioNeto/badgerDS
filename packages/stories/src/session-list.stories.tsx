import { Component, Input, signal } from '@angular/core';
import type { StoryObj } from '@storybook/react-vite';
import { BdsSessionList } from '@teamcode/badgerds-angular';
import { SessionList, type SessionListItem, type SessionListFeedback } from '@teamcode/badgerds-react';
import { useState } from 'react';
import { AngularComponent } from './angular';

export default { title: 'Composites/Session list' };
const sessions: SessionListItem[] = [
  { id: 'layout', label: 'Layout review', description: 'Check the compact view', badge: { state: 'running', label: 'Running' } },
  { id: 'tokens', label: 'Token update', description: 'Review the proposed changes', badge: { state: 'awaiting-approval', label: 'Awaiting approval' } },
];

class AngularSessions {
  items: readonly SessionListItem[] = sessions;
  feedback?: SessionListFeedback;
  readonly selectedId = signal('layout');
}
Input()(AngularSessions.prototype, 'items');
Input()(AngularSessions.prototype, 'feedback');
Component({
  selector: 'bds-story-sessions', imports: [BdsSessionList],
  template: `<bds-session-list label="Work sessions" emptyLabel="No sessions yet" [sessions]="items"
    [feedback]="feedback" [selectedId]="selectedId()" (sessionSelect)="selectedId.set($event.id)" />`,
})(AngularSessions);

function Examples({ items, feedback }: Readonly<{ items: readonly SessionListItem[]; feedback?: SessionListFeedback }>) {
  const [selectedId, setSelectedId] = useState('layout');
  return <>
    <h3>React</h3>
    <SessionList label="Work sessions" emptyLabel="No sessions yet" sessions={items} selectedId={selectedId}
      feedback={feedback} onSessionSelect={selection => setSelectedId(selection.id)} />
    <h3>Angular</h3>
    <AngularComponent component={AngularSessions} inputs={{ items, feedback }} />
  </>;
}

export const Ready: StoryObj = { render: () => <Examples items={sessions} /> };
export const Loading: StoryObj = { render: () => <Examples items={[]} feedback={{ kind: 'loading', label: 'Loading sessions…' }} /> };
export const Empty: StoryObj = { render: () => <Examples items={[]} /> };
export const error: StoryObj = { render: () => <Examples items={[]} feedback={{ kind: 'error', label: 'Sessions could not be loaded.' }} /> };
export const Limit: StoryObj = { render: () => <Examples items={sessions} feedback={{ kind: 'limit', label: 'Showing the first two sessions.' }} /> };
