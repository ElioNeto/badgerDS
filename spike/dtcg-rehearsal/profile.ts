// Profile rules that the 2025.10 schema does NOT enforce. The schema (validate.ts) checks the format;
// this module checks what the project adopts on top of it. It rejects, naming the token path:
//   - project-reserved root names `resolutionOrder`, `sets` and `modifiers`: they are Resolver Module
//     names, and the profile has no Resolver, so they are reserved at the root even though Format
//     would allow a group with such a name (intentional);
//   - `$ref` (JSON Pointer) anywhere, including inside a value: aliases are written as "{group.token}";
//   - `$extends` in any form (pointer or curly): group inheritance is NOT supported until the pipeline
//     supports it, because Style Dictionary 5.8.1 builds the group without the inherited tokens;
//   - custom extensions: `$extensions` must be absent or empty at EVERY node, `$root` included
//     (the allowed key list is empty);
//   - a backslash, a control character (C0, U+007F, C1) or a line/paragraph separator (U+2028, U+2029) in a
//     name or in a string value, including strings inside lists: the native TypeScript literal serializer
//     only escapes double quotes, so such a string breaks the .d.ts output or changes its meaning.
//     Metadata fields ($description, $deprecated) are NOT checked.
// Known gaps (not covered by this gate): pointer-like text ("#/a") in the string value of a token with
// no $type, and a string with an alias embedded after other text ("prefix-{a}"), which Style Dictionary
// interpolates. Style Dictionary 5.8.1 silently drops a `$ref` token, which is why this runs before the build.

/** `$extensions` keys that are allowed. Empty on purpose: the profile has no custom extensions. */
export const allowedExtensionKeys: readonly string[] = [];

const resolverRootKeys = ['resolutionOrder', 'sets', 'modifiers'];
// Backslash, C0 (U+0000-U+001F), U+007F, C1 (U+0080-U+009F), U+2028 and U+2029, checked by code point.
const unsafeCodePoint = (c: number) => c === 0x5c || c <= 0x1f || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029;
const unsafeChars = { test: (text: string) => [...text].some((ch) => unsafeCodePoint(ch.codePointAt(0)!)) };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const where = (path: string[]) => (path.length > 0 ? path.join('.') : '(root)');
const fail = (label: string, path: string[], message: string): never => {
  throw new Error(`${label}: profile violation at token "${where(path)}": ${message}`);
};

/** Throws, naming the token (or group) path, when the document breaks a profile rule. */
export function assertProfile(document: unknown, label = 'tokens'): void {
  if (!isObject(document)) throw new Error(`${label}: profile violation: the document must be an object`);
  for (const key of resolverRootKeys) {
    if (key in document) throw new Error(`${label}: profile violation: "${key}" is a name reserved by the profile at the root (Resolver Module names; the profile has no Resolver)`);
  }
  walk(document, [], label);
}

function walk(node: Record<string, unknown>, path: string[], label: string): void {
  if ('$ref' in node) fail(label, path, 'uses $ref; only {curly} aliases are allowed');
  if ('$extends' in node) fail(label, path, 'uses $extends; group inheritance is not supported by the profile');
  if ('$extensions' in node) {
    const extensions = node.$extensions;
    const keys = isObject(extensions) ? Object.keys(extensions) : ['(not an object)'];
    const rejected = keys.filter((key) => !allowedExtensionKeys.includes(key));
    if (rejected.length > 0) fail(label, path, `custom $extensions are not allowed (${rejected.join(', ')})`);
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === '$value') {
      scanValue(value, path, label);
    } else if (key === '$root') {
      // $root is a token inside a group: same rules as any node, and the path keeps the "$root" segment.
      if (isObject(value)) walk(value, [...path, key], label);
    } else if (!key.startsWith('$')) {
      if (unsafeChars.test(key)) fail(label, [...path, JSON.stringify(key)], 'the name contains a backslash, control or separator character');
      if (isObject(value)) walk(value, [...path, key], label);
    }
  }
}

/** Scans what a token holds in $value (string, color object, font list...) for $ref, $extends and control characters. */
function scanValue(value: unknown, path: string[], label: string): void {
  if (typeof value === 'string') {
    if (unsafeChars.test(value)) fail(label, path, 'a string value contains a backslash, control or separator character');
  } else if (Array.isArray(value)) {
    for (const item of value) scanValue(item, path, label);
  } else if (isObject(value)) {
    if ('$ref' in value) fail(label, path, 'uses $ref; only {curly} aliases are allowed');
    if ('$extends' in value) fail(label, path, 'uses $extends; group inheritance is not supported by the profile');
    for (const item of Object.values(value)) scanValue(item, path, label);
  }
}
