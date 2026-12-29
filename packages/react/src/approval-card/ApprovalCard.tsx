import { useLayoutEffect, useReducer, useRef, useState } from 'react';
import { Button } from '../button/Button.js';
import { ApprovalHistory } from './history.js';
import type { ApprovalDecisionRequest, ApprovalLabels, ApprovalView } from './types.js';
import './approval-card.css';

export interface ApprovalCardProps {
  view: ApprovalView;
  labels: ApprovalLabels;
  onDecisionRequest: (intent: ApprovalDecisionRequest) => void;
}

export function ApprovalCard({ view, labels, onDecisionRequest }: Readonly<ApprovalCardProps>) {
  const [history] = useState(() => new ApprovalHistory());
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const request = view.state === 'ready' ? view.request : undefined;
  const activeRequest = useRef(request);
  useLayoutEffect(() => {
    activeRequest.current = request;
    history.observe(request);
    return () => { activeRequest.current = undefined; };
  }, [history, request]);
  const status = request && history.status(request);

  function propose(decision: ApprovalDecisionRequest['decision']) {
    if (!request || activeRequest.current !== request || !history.claim(request)) return;
    refresh();
    onDecisionRequest({ requestId: request.id, version: request.version, state: 'pending', decision });
  }

  return <section className="bds-approval-card" aria-label={labels.region}>
    <div role="status" aria-live="polite" aria-atomic="true" className="bds-approval-card__status">
      {view.state === 'ready' && status ? <>
        <strong>{view.request.title}</strong>
        <span>{view.request.id} · {labels.version} {view.request.version} · <span data-status>{labels[status]}</span></span>
      </> : view.state !== 'ready' && view.message}
    </div>
    {request?.description && <p className="bds-approval-card__detail">{request.description}</p>}
    {request && (status === 'pending' || status === 'sent') &&
      <div key={request.version + ':' + request.id} className="bds-approval-card__actions">
        <Button label={labels.approve} disabled={status === 'sent'} onClick={() => propose('approve')} />
        <Button label={labels.deny} variant="secondary" disabled={status === 'sent'} onClick={() => propose('deny')} />
      </div>}
  </section>;
}
