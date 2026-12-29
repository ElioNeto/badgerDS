import { useMemo } from 'react';
import { logLabels } from './display-text.js';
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
    <p>{view.state === 'error' ? <span role="alert">{copy.notice}</span> : <output>{copy.notice}</output>}</p>
    <div style={copy.notice ? undefined : { marginBlockStart: 0 }} role="log" aria-label={copy.label} aria-relevant="additions text" aria-busy={view.state === 'loading'}>
      <ol>{view.entries.map(({ index, value }) =>
        <li key={index}><strong>{value.author}</strong><p>{value.text}</p></li>
      )}</ol>
    </div>
  </div>;
}
