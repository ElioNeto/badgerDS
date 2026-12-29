import { displayText, type LogNotices } from './display-text.js';
import { logWindow, type LogState } from './text-window.js';

export type TranscriptState = LogState;
export type TranscriptNotices = LogNotices;
export interface TranscriptMessage { author: string; text: string }

const maxAuthorUnits = 80;
const maxBodyUnits = 2048;

export function transcriptWindow(messages: readonly TranscriptMessage[], state: TranscriptState, offset: number) {
  return logWindow(messages, state, 100, offset, ({ author, text }) => {
    const authorField = displayText(author, maxAuthorUnits);
    const body = displayText(text, maxBodyUnits, true);
    return { value: { author: authorField.value, text: body.value }, truncated: authorField.truncated || body.truncated };
  });
}
