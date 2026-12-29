import type { Meta, StoryObj } from '@storybook/react-vite';
import { Component, signal } from '@angular/core';
import { BdsApprovalCard } from '@teamcode/badgerds-angular';
import { ApprovalCard, type ApprovalDecisionRequest, type ApprovalView } from '@teamcode/badgerds-react';
import { useState } from 'react';
import { AngularComponent } from './angular';

const meta: Meta = { title: 'Composites/Approval Card' };
export default meta;

const request = { id: 'preview-18', version: 1, state: 'pending', title: 'Update the preview?', description: 'Replace the draft preview with the reviewed text.' } as const;
const pending = { state: 'ready', request } as const;
const labels = {
  region: 'Approval request', version: 'Version', approve: 'Approve', deny: 'Deny',
  pending: 'Awaiting approval', approved: 'Approved', denied: 'Denied', sent: 'Decision requested', obsolete: 'Request out of date',
};

function ReactRequest() {
  const [event, setEvent] = useState<ApprovalDecisionRequest>();
  return <><ApprovalCard view={pending} labels={labels} onDecisionRequest={setEvent} />
    {event && <pre>{JSON.stringify(event, null, 2)}</pre>}</>;
}

class AngularRequest {
  readonly pending = pending;
  readonly labels = labels;
  readonly event = signal('');
  received(intent: ApprovalDecisionRequest) { this.event.set(JSON.stringify(intent, null, 2)); }
}
Component({ selector: 'bds-story-approval', imports: [BdsApprovalCard], template: `
  <bds-approval-card [view]="pending" [labels]="labels" (decisionRequest)="received($event)" />
  @if (event()) { <pre>{{ event() }}</pre> }
` })(AngularRequest);

export const Pending: StoryObj = { render: () => <>
  <h3>React</h3><ReactRequest />
  <h3>Angular</h3><AngularComponent component={AngularRequest} inputs={{}} />
</> };

function example(view: ApprovalView): StoryObj {
  return { render: () => <>
    <h3>React</h3><ApprovalCard view={view} labels={labels} onDecisionRequest={() => {}} />
    <h3>Angular</h3><AngularComponent component={BdsApprovalCard} inputs={{ view, labels }} />
  </> };
}

export const Approved = example({ state: 'ready', request: { ...request, state: 'approved' } });
export const Denied = example({ state: 'ready', request: { ...request, state: 'denied' } });
export const Loading = example({ state: 'loading', message: 'Loading request…' });
export const Empty = example({ state: 'empty', message: 'No approval requests.' });
export const error = example({ state: 'error', message: 'The request could not be loaded.' });
export const Limit = example({ state: 'limit', message: 'The approval queue limit was reached.' });
