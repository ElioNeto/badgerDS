import { Component, Input, signal } from '@angular/core';
import type { StoryObj } from '@storybook/react-vite';
import { BdsAccountChip } from '@teamcode/badgerds-angular';
import { AccountChip, type AccountChipState } from '@teamcode/badgerds-react';
import { useState } from 'react';
import { AngularComponent } from './angular';

export default { title: 'Composites/Account chip' };
const labels = {
  current: 'Current account: {account}', noActive: 'No active account', switchAccount: 'Switch account',
  confirmTitle: 'Switch to {account}?', taskInProgress: 'A task is in progress on the current account.',
  cancel: 'Cancel', confirm: 'Confirm switch', loading: 'Loading accounts…', empty: 'No accounts available.',
  error: 'Unable to load accounts.', limit: 'Account limit reached.',
};
const accounts = [{ id: 'studio', name: 'Studio' }, { id: 'research', name: 'Research' }];
class AngularAccountExample {
  readonly labels = labels;
  readonly accounts = accounts;
  readonly activeId = signal('studio');
  taskInProgress = false;
  state: AccountChipState = 'ready';
}
Input()(AngularAccountExample.prototype, 'state');
Input()(AngularAccountExample.prototype, 'taskInProgress');
Component({ selector: 'bds-story-account-chip', imports: [BdsAccountChip], template: `
  <bds-account-chip [labels]="labels" [accounts]="accounts" [activeId]="activeId()" [taskInProgress]="taskInProgress"
    [state]="state" (switchRequested)="activeId.set($event.toId)" />
` })(AngularAccountExample);

function Accounts({ taskInProgress = false, state = 'ready' }: Readonly<{ taskInProgress?: boolean; state?: AccountChipState }>) {
  const [activeId, setActiveId] = useState('studio');
  return <>
    <h3>React</h3>
    <AccountChip labels={labels} accounts={accounts} activeId={activeId} state={state} taskInProgress={taskInProgress}
      onSwitchRequested={request => setActiveId(request.toId)} />
    <h3>Angular</h3>
    <AngularComponent component={AngularAccountExample} inputs={{ state, taskInProgress }} />
  </>;
}
export const Ready: StoryObj = { render: () => <Accounts /> };
export const TaskInProgress: StoryObj = { render: () => <Accounts taskInProgress /> };
export const Loading: StoryObj = { render: () => <Accounts state="loading" /> };
export const Empty: StoryObj = { render: () => <Accounts state="empty" /> };
export const error: StoryObj = { render: () => <Accounts state="error" /> };
export const Limit: StoryObj = { render: () => <Accounts state="limit" /> };
