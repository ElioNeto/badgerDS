import { useMemo } from 'react';
import { logLabels } from './text-window.js';
import { type TranscriptNotices, transcriptWindow, type TranscriptState, type TranscriptMessage } from './transcript-data.js';
import './transcript.css';

export interface TranscriptProps {
  label: string;
  notices: TranscriptNotices;
  messages?: readonly TranscriptMessage[];
  /** Number of earlier entries discarded by the producer. */
  offset?: number;
  state?: TranscriptState;
}

export function Transcript({ label, notices, messages = [], offset = 0, state = 'ready' }: Readonly<TranscriptProps>) {
  const view = useMemo(() => transcriptWindow(messages, state, offset), [messages, state, offset]);
  const copy = logLabels(label, notices, view.state);
  return <div className="bds-transcript" data-state={view.state}>
    <p role={view.state === 'error' ? 'alert' : 'status'}>{copy.notice}</p>
    <div role="log" aria-label={copy.label} aria-relevant="additions text" aria-busy={view.state === 'loading'}>
      <ol>{view.entries.map(({ index, value }) =>
        <li key={index}><strong>{value.author}</strong><p>{value.text}</p></li>
      )}</ol>
    </div>
  </div>;
}
