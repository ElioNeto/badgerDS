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
  let badgeState: AgentState | undefined;
  if (data.kind === 'ready') badgeState = data.state;
  else if (data.kind === 'limit') badgeState = 'limit-reached';
  return <div className="bds-state-indicator">
    <output className="bds-state-indicator__status" aria-atomic="true">
      <span>{agentLabel}</span>
      {badgeState ? <StateBadge state={badgeState} label={data.label} /> : <span>{data.label}</span>}
    </output>
    {actionLabel && <Button label={actionLabel} variant="secondary" size="sm" onClick={() => onAction?.({ id: agentId })} />}
  </div>;
}
