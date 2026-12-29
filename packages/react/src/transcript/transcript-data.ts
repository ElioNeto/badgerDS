import { displayText, type LogNotices } from './display-text.js';
import { logWindow, type LogState } from './text-window.js';

export type TranscriptState = LogState;
export type TranscriptNotices = LogNotices;
export interface TranscriptMessage { author: string; text: string }

function displayMessage(message: TranscriptMessage) {
  const author = displayText(message.author, 80);
  const body = displayText(message.text, 2048, true);
  return {
    value: { author: author.value, text: body.value },
    truncated: author.truncated || body.truncated,
  };
}

export function transcriptWindow(messages: readonly TranscriptMessage[], state: TranscriptState, offset: number) {
  return logWindow(messages, state, 100, offset, displayMessage);
}
