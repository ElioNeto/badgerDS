import { Component, createRef } from 'react';
import { captureSessionFocus, restoreSessionFocus, type SessionFocus } from './focus.js';
import { StateBadge, type AgentState } from '../state-badge/StateBadge.js';
import './session-list.css';

export interface SessionListItem {
  /** Stable and unique within the list. */
  id: string;
  label: string;
  description?: string;
  badge?: { state: AgentState; label: string };
}

export interface SessionListFeedback {
  /** A limit keeps the available sessions selectable. Loading and error replace the list. */
  kind: 'loading' | 'error' | 'limit';
  label: string;
}

export interface SessionSelection { id: string }

export interface SessionListProps {
  label: string;
  sessions: readonly SessionListItem[];
  selectedId?: string;
  emptyLabel: string;
  feedback?: SessionListFeedback;
  onSessionSelect?: (selection: SessionSelection) => void;
}

export class SessionList extends Component<SessionListProps> {
  private readonly list = createRef<HTMLElement>();

  getSnapshotBeforeUpdate(): SessionFocus | null {
    return captureSessionFocus(this.list.current);
  }

  componentDidUpdate(_props: SessionListProps, _state: unknown, snapshot: SessionFocus | null) {
    restoreSessionFocus(snapshot);
  }

  render() {
    const { label, sessions, selectedId, emptyLabel, feedback, onSessionSelect } = this.props;
    const showSessions = (!feedback || feedback.kind === 'limit') && sessions.length > 0;
    return <div className="bds-session-list__frame bds-focus-room">
      <section ref={this.list} className="bds-session-list bds-focus" tabIndex={-1} aria-label={label}>
        <div role="status" aria-atomic="true">{feedback?.label ?? (sessions.length ? '' : emptyLabel)}</div>
        {showSessions && <ul role="list">
          {sessions.map(session => <li key={session.id} className="bds-focus-room">
            <button type="button" className="bds-session-list__row bds-focus"
              aria-current={session.id === selectedId ? 'true' : undefined}
              onClick={() => onSessionSelect?.({ id: session.id })}>
              <span className="bds-session-list__summary">
                <span>{session.label}</span>
                {session.description && <span className="bds-session-list__description">{session.description}</span>}
              </span>
              {session.badge && <StateBadge state={session.badge.state} label={session.badge.label} />}
            </button>
          </li>)}
        </ul>}
      </section>
    </div>;
  }
}
