import { Icon } from '../icon/Icon.js';
import { STATE_ICON_NAMES } from '../icon/glyphs.js';
import './state-badge.css';

/** The state of an agent; each has its own glyph and state color. */
export type AgentState = keyof typeof STATE_ICON_NAMES;

export interface StateBadgeProps {
  /** Agent state: picks the glyph and the state color. */
  state: AgentState;
  /** Visible label of the state. The badge has no built-in text. */
  label: string;
}

/**
 * The state of an agent as a glyph of its own, a visible label and the state color (color is never the only signal).
 * The glyph is decorative: the label names the state. Not interactive.
 */
export function StateBadge({ state, label }: StateBadgeProps) {
  return (
    <span className="bds-state-badge" data-state={state}>
      <Icon name={STATE_ICON_NAMES[state]} size="sm" />
      <span className="bds-state-badge__label">{label}</span>
    </span>
  );
}
