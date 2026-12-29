import { displayText, logWindow, type LogNotices, type LogState } from '../transcript/text-window.js';

export type LiveTerminalState = LogState;
export type LiveTerminalNotices = LogNotices;

const maxLineUnits = 1024;

export function terminalWindow(lines: readonly string[], state: LiveTerminalState, offset: number) {
  return logWindow(lines, state, 200, offset, line => ({
    value: displayText(line, maxLineUnits), truncated: line.length > maxLineUnits,
  }));
}
