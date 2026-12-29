import type { ApprovalRequest } from './types.js';

/** This history belongs to one mounted card. Only the consumer can resolve the request. */
export class ApprovalHistory {
  private readonly retired = new Set<string>();
  private current?: ApprovalRequest;
  private sent = false;

  observe(request: ApprovalRequest | undefined) {
    if (!request || !request.id || !Number.isSafeInteger(request.version) || this.retired.has(request.id)) return;
    if (this.current?.id !== request.id) {
      if (this.current) this.retired.add(this.current.id);
      this.sent = false;
    } else {
      if (request.version < this.current.version) return;
      if (this.current.state !== 'pending' && request.state !== this.current.state) return;
      if (request.version > this.current.version) this.sent = false;
    }
    this.current = { ...request };
  }

  status(request: ApprovalRequest) {
    if (!request.id || !Number.isSafeInteger(request.version) || this.retired.has(request.id)) return 'obsolete';
    if (this.current?.id === request.id) {
      if (request.version < this.current.version) return 'obsolete';
      if (this.current.state !== 'pending' && request.state !== this.current.state) return 'obsolete';
      if (request.state === 'pending' && this.sent && request.version === this.current.version) return 'sent';
    }
    return request.state;
  }

  claim(request: ApprovalRequest) {
    if (this.current?.id !== request.id || this.current.version !== request.version ||
        this.status(request) !== 'pending') return false;
    this.sent = true;
    return true;
  }
}
