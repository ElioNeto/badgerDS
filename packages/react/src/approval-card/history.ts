import type { ApprovalRequest } from './types.js';

type RequestRevision = Pick<ApprovalRequest, 'id' | 'version' | 'state'>;

type RecordedRequest = {
  id: string;
  version: number;
  state: ApprovalRequest['state'] | 'sent';
};

/** A mounted card records intents locally. Only the consumer supplies a terminal state. */
export function createApprovalHistory() {
  const retired = new Set<string>();
  let current: RecordedRequest | undefined;

  function status({ id, version, state }: RequestRevision) {
    if (!id || !Number.isSafeInteger(version) || retired.has(id)) return 'obsolete';
    if (id !== current?.id) return state;
    if (version < current.version) return 'obsolete';
    if ((current.state === 'approved' || current.state === 'denied') && state !== current.state) return 'obsolete';
    if (current.state === 'sent' && version === current.version && state === 'pending') return 'sent';
    return state;
  }

  function observe(request: RequestRevision) {
    const state = status(request);
    if (state === 'obsolete') return;
    if (current && current.id !== request.id) retired.add(current.id);
    current = { id: request.id, version: request.version, state };
  }

  function claim({ id, version, state }: RequestRevision) {
    if (!current || current.id !== id || current.version !== version) return false;
    if (current.state !== 'pending' || state !== 'pending') return false;
    current.state = 'sent';
    return true;
  }

  return { status, observe, claim };
}
