import type { ApprovalRequest } from './request.js';

export type ApprovalView =
  | { state: 'ready'; request: ApprovalRequest }
  | { state: 'loading' | 'empty' | 'error' | 'limit'; message: string };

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
