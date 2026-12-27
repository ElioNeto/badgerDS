// Detects repeated object keys in JSON text. JSON.parse keeps the last value of a repeated key, so a
// token file with `"$extensions": {...}, "$extensions": {}` would pass every later check with the
// overwritten extension gone. This scan runs on the text, before JSON.parse.
import { unsafeKeys } from './profile.mjs';

/**
 * Returns the path of every repeated key, in document order. A path is a list of keys (array indexes
 * as strings). Keys are compared after unescaping, so "a" and "a" are the same key.
 * Malformed JSON may yield a partial list: JSON.parse reports the syntax error.
 * @param {string} text
 * @returns {string[][]}
 */
export function findDuplicateKeys(text) {
  /** @type {string[][]} */
  const found = [];
  const length = text.length;
  let i = 0;

  const skipSpace = () => {
    while (i < length && (text[i] === ' ' || text[i] === '\t' || text[i] === '\n' || text[i] === '\r')) i += 1;
  };

  /** Reads a string literal starting at the opening quote and returns its unescaped value. */
  const readString = () => {
    const start = i;
    i += 1;
    while (i < length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    i += 1;
    return /** @type {string} */ (JSON.parse(text.slice(start, i)));
  };

  /** @param {string[]} path */
  const readValue = (path) => {
    skipSpace();
    const c = text[i];
    if (c === '{') {
      i += 1;
      /** @type {Set<string>} */
      const seen = new Set();
      skipSpace();
      if (text[i] === '}') {
        i += 1;
        return;
      }
      for (;;) {
        skipSpace();
        const key = readString();
        if (seen.has(key)) found.push([...path, key]);
        seen.add(key);
        skipSpace();
        i += 1; // the colon
        readValue([...path, key]);
        skipSpace();
        if (text[i] === ',') {
          i += 1;
          continue;
        }
        i += 1; // the closing brace
        return;
      }
    }
    if (c === '[') {
      i += 1;
      skipSpace();
      if (text[i] === ']') {
        i += 1;
        return;
      }
      let index = 0;
      for (;;) {
        readValue([...path, String(index)]);
        index += 1;
        skipSpace();
        if (text[i] === ',') {
          i += 1;
          continue;
        }
        i += 1; // the closing bracket
        return;
      }
    }
    if (c === '"') {
      readString();
      return;
    }
    while (i < length && !',]} \t\n\r'.includes(text[i])) i += 1;
  };

  try {
    readValue([]);
  } catch {
    // a syntax error inside a string literal: JSON.parse reports it
  }
  return found;
}

/**
 * Parses a token file: rejects a repeated key (naming the key and its parent path) before JSON.parse.
 * @param {string} text
 * @param {string} label file name used in the messages
 * @returns {unknown}
 */
export function parseTokenJson(text, label) {
  const [first] = findDuplicateKeys(text);
  if (first) {
    const key = first[first.length - 1];
    const parent = first.slice(0, -1);
    throw new Error(`${label}: duplicate key "${key}" at "${parent.length > 0 ? parent.join('.') : '(root)'}"`);
  }
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`${label}: ${error instanceof Error ? error.message : String(error)}`);
  }
  const unsafe = findUnsafeKey(parsed);
  if (unsafe) {
    throw new Error(`${label}: unsafe key "${unsafe[unsafe.length - 1]}" at "${unsafe.length > 1 ? unsafe.slice(0, -1).join('.') : '(root)'}" (it cannot be stored as an own property of a token tree)`);
  }
  return parsed;
}

/**
 * The path of the first object key, anywhere in a parsed value, that cannot be stored as an own property of a
 * token tree (see unsafeKeys). JSON.parse creates such a key as an own property, so it is still visible here.
 * @param {unknown} value
 * @param {string[]} [path]
 * @returns {string[] | undefined}
 */
export function findUnsafeKey(value, path = []) {
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const found = findUnsafeKey(item, [...path, String(index)]);
      if (found) return found;
    }
  } else if (typeof value === 'object' && value !== null) {
    for (const key of Object.keys(value)) {
      if (unsafeKeys.includes(key)) return [...path, key];
      const found = findUnsafeKey(/** @type {Record<string, unknown>} */ (value)[key], [...path, key]);
      if (found) return found;
    }
  }
  return undefined;
}
