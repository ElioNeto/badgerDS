import { useLayoutEffect, useReducer, useRef, useState } from 'react';
import { Button } from '../button/Button.js';
import { createApprovalHistory } from './history.js';
import type { ApprovalDecisionRequest, ApprovalLabels, ApprovalView } from './types.js';
import './approval-card.css';

export interface ApprovalCardProps {
  view: ApprovalView;
  labels: ApprovalLabels;
  onDecisionRequest: (intent: ApprovalDecisionRequest) => void;
}

export function ApprovalCard({ view, labels, onDecisionRequest }: Readonly<ApprovalCardProps>) {
  const [history] = useState(createApprovalHistory);
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const request = view.state === 'ready' ? view.request : undefined;
  // The consumer can reuse the same object across revisions. Retain the identity shown in this render.
  const rendered = request && { id: request.id, version: request.version, state: request.state };
  const activeRequest = useRef<typeof rendered>(undefined);
  useLayoutEffect(() => {
    activeRequest.current = rendered;
    if (rendered) history.observe(rendered);
    return () => { activeRequest.current = undefined; };
  });
  const status = rendered && history.status(rendered);

  function propose(decision: ApprovalDecisionRequest['decision']) {
    if (!rendered || activeRequest.current !== rendered || view.state !== 'ready' || !history.claim(view.request)) return;
    refresh();
    onDecisionRequest({ requestId: rendered.id, version: rendered.version, state: 'pending', decision });
  }

  return <section className="bds-approval-card" aria-label={labels.region}>
    <div role="status" aria-live="polite" aria-atomic="true" className="bds-approval-card__status">
      {rendered && status ? <>
        <strong>{request?.title}</strong>
        <span>{rendered.id} · {labels.version} {rendered.version} · <span data-status>{labels[status]}</span></span>
      </> : view.state !== 'ready' && view.message}
    </div>
    {request?.description && <p className="bds-approval-card__detail">{request.description}</p>}
    {rendered && (status === 'pending' || status === 'sent') &&
      <div key={rendered.version + ':' + rendered.id} className="bds-approval-card__actions">
        <Button label={labels.approve} disabled={status === 'sent'} onClick={() => propose('approve')} />
        <Button label={labels.deny} variant="secondary" disabled={status === 'sent'} onClick={() => propose('deny')} />
      </div>}
  </section>;
}
