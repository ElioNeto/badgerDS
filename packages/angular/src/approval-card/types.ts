/** A version identifies the exact operation the person is reviewing. Give a new operation a new ID. */
export interface ApprovalRequest {
  readonly id: string;
  readonly version: number;
  readonly state: 'pending' | 'approved' | 'denied';
  readonly title: string;
  readonly description?: string;
}

export type ApprovalView =
  | { state: 'ready'; request: ApprovalRequest }
  | { state: 'loading' | 'empty' | 'error' | 'limit'; message: string };

export interface ApprovalDecisionRequest {
  requestId: string;
  version: number;
  state: 'pending';
  decision: 'approve' | 'deny';
}

export interface ApprovalLabels {
  region: string;
  version: string;
  approve: string;
  deny: string;
  pending: string;
  approved: string;
  denied: string;
  sent: string;
  obsolete: string;
}
