import type { LogState } from './text-window.js';

export type LogNotices = Readonly<Record<Exclude<LogState, 'ready'>, string>>;

export function logLabels(label: string, notices: LogNotices, state: LogState) {
  return { label: displayText(label, 256).value, notice: state === 'ready' ? '' : displayText(notices[state], 1024).value };
}

/** Cap the input before scanning it. A truncated field always ends with a complete code point. */
export function displayText(source: string, maxUnits: number, multiline = false) {
  const truncated = source.length > maxUnits;
  let end = Math.min(source.length, maxUnits);
  // A CRLF in a message body is one line break, including at the clipping boundary.
  if (truncated && multiline && source[end - 1] === '\r' && source[end] === '\n') end--;
  if (truncated && /[\uD800-\uDBFF]/.test(source.charAt(end - 1))) end--;
  let text = source.slice(0, end);
  if (multiline) text = text.replaceAll('\r\n', '\n');
  text = text.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g, char => {
    if (char === '\t' || (char === '\n' && multiline)) return char;
    const code = char.codePointAt(0)!;
    if (code < 32) return String.fromCodePoint(0x2400 + code);
    return code === 127 ? '␡' : '�';
  });
  return { value: truncated ? text + '…' : text, truncated };
}
