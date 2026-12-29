import { Button } from '../button/Button.js';
import { StateBadge, type AgentState } from '../state-badge/StateBadge.js';
import './state-indicator.css';

export type StateIndicatorData =
  | { kind: 'ready'; state: AgentState; label: string }
  | { kind: 'loading' | 'empty' | 'error' | 'limit'; label: string };

export interface StateIndicatorAction { id: string }

export interface StateIndicatorProps {
  agentId: string;
  agentLabel: string;
  data: StateIndicatorData;
  actionLabel?: string;
  onAction?: (action: StateIndicatorAction) => void;
}

export function StateIndicator({ agentId, agentLabel, data, actionLabel, onAction }: Readonly<StateIndicatorProps>) {
  const badgeState = data.kind === 'ready' ? data.state : data.kind === 'limit' ? 'limit-reached' : undefined;
  return <div className="bds-state-indicator">
    <div className="bds-state-indicator__status" role="status" aria-atomic="true">
      <span>{agentLabel}</span>
      {badgeState ? <StateBadge state={badgeState} label={data.label} /> : <span>{data.label}</span>}
    </div>
    {actionLabel && <Button label={actionLabel} variant="secondary" size="sm" onClick={() => onAction?.({ id: agentId })} />}
  </div>;
}
