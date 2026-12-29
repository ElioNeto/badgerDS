/** A version identifies the exact operation the person is reviewing. Give a new operation a new ID. */
export interface ApprovalRequest {
  readonly id: string;
  readonly version: number;
  readonly state: 'pending' | 'approved' | 'denied';
  readonly title: string;
  readonly description?: string;
}

export interface ApprovalDecisionRequest {
  requestId: string;
  version: number;
  state: 'pending';
  decision: 'approve' | 'deny';
}
