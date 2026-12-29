import { useMemo } from 'react';
import { logLabels } from '../transcript/display-text.js';
import { type LiveTerminalNotices, terminalWindow, type LiveTerminalState } from './terminal-data.js';
import './live-terminal.css';

export interface LiveTerminalProps {
  label: string;
  notices: LiveTerminalNotices;
  lines?: readonly string[];
  /** Number of earlier entries discarded by the producer. */
  offset?: number;
  state?: LiveTerminalState;
}

export function LiveTerminal({ label, notices, lines = [], offset = 0, state = 'ready' }: Readonly<LiveTerminalProps>) {
  const view = useMemo(() => terminalWindow(lines, state, offset), [lines, state, offset]);
  const copy = logLabels(label, notices, view.state);
  return <div className="bds-live-terminal" data-state={view.state}>
    {view.state === 'error' ? <p role="alert">{copy.notice}</p> : <output>{copy.notice}</output>}
    <div role="log" aria-label={copy.label} aria-relevant="additions text" aria-busy={view.state === 'loading'}>
      {view.entries.map(({ index, value }) => <pre key={index}>{value}</pre>)}
    </div>
  </div>;
}
