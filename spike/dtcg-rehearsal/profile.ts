// Profile rules that the 2025.10 schema does NOT enforce. The schema (validate.ts) checks the format;
// this module checks what the project adopts on top of it:
//   - no Resolver Module documents (no `resolutionOrder`, `sets` or `modifiers` at the root);
//   - no `$ref` (JSON Pointer) anywhere: aliases are written only as "{group.token}";
//   - no custom extensions: `$extensions` must be absent or empty (the allowed key list is empty).
// Style Dictionary 5.8.1 silently drops a `$ref` token, so these rules must fail before the build.

/** `$extensions` keys that are allowed. Empty on purpose: the profile has no custom extensions. */
export const allowedExtensionKeys: readonly string[] = [];

const resolverRootKeys = ['resolutionOrder', 'sets', 'modifiers'];

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Throws, naming the token (or group) path, when the document breaks a profile rule. */
export function assertProfile(document: unknown, label = 'tokens'): void {
  if (!isObject(document)) throw new Error(`${label}: profile violation: the document must be an object`);
  for (const key of resolverRootKeys) {
    if (key in document) throw new Error(`${label}: profile violation: "${key}" belongs to the Resolver Module, which the profile excludes`);
  }
  walk(document, [], label);
}

function walk(node: Record<string, unknown>, path: string[], label: string): void {
  const where = path.length > 0 ? path.join('.') : '(root)';
  if ('$ref' in node) throw new Error(`${label}: profile violation at token "${where}": uses $ref; only {curly} aliases are allowed`);
  if ('$extensions' in node) {
    const extensions = node.$extensions;
    const keys = isObject(extensions) ? Object.keys(extensions) : ['(not an object)'];
    const rejected = keys.filter((key) => !allowedExtensionKeys.includes(key));
    if (rejected.length > 0) {
      throw new Error(`${label}: profile violation at token "${where}": custom $extensions are not allowed (${rejected.join(', ')})`);
    }
  }
  for (const [key, value] of Object.entries(node)) {
    // Inside a token ($value, $extensions...) the path stays the token's own, so errors name the token.
    const next = key.startsWith('$') ? path : [...path, key];
    const inToken = key.startsWith('$');
    for (const child of Array.isArray(value) ? value : [value]) {
      if (!isObject(child)) continue;
      if (inToken) scanInside(child, path, label);
      else walk(child, next, label);
    }
  }
}

/** Scans an object held by a token key (a color object, an extension) for $ref, reporting the token path. */
function scanInside(node: Record<string, unknown>, path: string[], label: string): void {
  if ('$ref' in node) throw new Error(`${label}: profile violation at token "${path.join('.')}": uses $ref; only {curly} aliases are allowed`);
  for (const value of Object.values(node)) {
    for (const child of Array.isArray(value) ? value : [value]) if (isObject(child)) scanInside(child, path, label);
  }
}
