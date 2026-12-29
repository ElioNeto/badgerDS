import { displayText, logWindow, type LogNotices, type LogState } from './text-window.js';

export type TranscriptState = LogState;
export type TranscriptNotices = LogNotices;
export interface TranscriptMessage { author: string; text: string }

const maxAuthorUnits = 80;
const maxBodyUnits = 2048;

export function transcriptWindow(messages: readonly TranscriptMessage[], state: TranscriptState, offset: number) {
  return logWindow(messages, state, 100, offset, ({ author, text }) => ({
    value: { author: displayText(author, maxAuthorUnits), text: displayText(text, maxBodyUnits, true) },
    truncated: author.length > maxAuthorUnits || text.length > maxBodyUnits,
  }));
}
