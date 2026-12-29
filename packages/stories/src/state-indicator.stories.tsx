import { Component, signal } from '@angular/core';
import type { StoryObj } from '@storybook/react-vite';
import { BdsStateIndicator } from '@teamcode/badgerds-angular';
import { StateIndicator, type StateIndicatorData } from '@teamcode/badgerds-react';
import { useState } from 'react';
import { AngularComponent } from './angular';

export default { title: 'Composites/State indicator' };

const states: StateIndicatorData[] = [
  { kind: 'ready', state: 'running', label: 'Running' },
  { kind: 'ready', state: 'awaiting-approval', label: 'Awaiting approval' },
  { kind: 'ready', state: 'denied', label: 'Denied' },
  { kind: 'ready', state: 'limit-reached', label: 'Limit reached' },
  { kind: 'ready', state: 'done', label: 'Done' },
  { kind: 'ready', state: 'account-switched', label: 'Account switched' },
];

function Examples({ data }: Readonly<{ data: readonly StateIndicatorData[] }>) {
  return <>
    <h3>React</h3>
    {data.map(item => <StateIndicator key={item.label} agentId="reviewer" agentLabel="Reviewer" data={item} />)}
    <h3>Angular</h3>
    {data.map(item => <AngularComponent key={item.label} component={BdsStateIndicator}
      inputs={{ agentId: 'reviewer', agentLabel: 'Reviewer', data: item }} />)}
  </>;
}

export const AgentStates: StoryObj = { render: () => <Examples data={states} /> };
export const Loading: StoryObj = { render: () => <Examples data={[{ kind: 'loading', label: 'Checking status…' }]} /> };
export const Empty: StoryObj = { render: () => <Examples data={[{ kind: 'empty', label: 'No activity yet' }]} /> };
export const error: StoryObj = { render: () => <Examples data={[{ kind: 'error', label: 'Status unavailable' }]} /> };
export const Limit: StoryObj = { render: () => <Examples data={[{ kind: 'limit', label: 'Status update limit reached' }]} /> };

class AngularAction {
  readonly data = states[0];
  readonly id = signal('');
}
Component({
  selector: 'bds-story-state-action', imports: [BdsStateIndicator],
  template: `<bds-state-indicator agentId="a-17" agentLabel="Reviewer" [data]="data" actionLabel="Show agent ID"
    (action)="id.set($event.id)" /><output>{{ id() }}</output>`,
})(AngularAction);
function ActionExample() {
  const [id, setId] = useState('');
  return <>
    <h3>React</h3>
    <StateIndicator agentId="a-17" agentLabel="Reviewer" data={states[0]} actionLabel="Show agent ID" onAction={event => setId(event.id)} />
    <output>{id}</output>
    <h3>Angular</h3>
    <AngularComponent component={AngularAction} inputs={{}} />
  </>;
}
export const OptionalAction: StoryObj = { render: () => <ActionExample /> };
