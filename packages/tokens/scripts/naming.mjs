// Names derived from a token path (dotted). Shared by the d.ts format of the build and by the output oracle.

/** The custom property name of a token (Style Dictionary name/kebab; a $root token takes the name of its group). @param {string} path */
export const cssName = (path) =>
  path
    .split('.')
    .filter((segment) => segment !== '$root')
    .map((segment) => segment.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1-$2').toLowerCase())
    .join('-');

/** The constant name of the d.ts output: PascalCase of the path words. @param {string} path */
export const pascalName = (path) =>
  path
    .split('.')
    .filter((segment) => segment !== '$root')
    .flatMap((segment) => segment.match(/\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+|\p{N}+|\p{Lo}+/gu) ?? [])
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('');

const RESERVED = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false',
  'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'new', 'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try',
  'typeof', 'var', 'void', 'while', 'with', 'yield', 'let', 'static', 'implements', 'interface', 'package', 'private', 'protected', 'public', 'await',
]);

/** Whether a name can follow `export const` in TypeScript: an identifier that does not start with a digit and is not reserved. @param {string} name */
export const isValidIdentifier = (name) => /^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(name) && !RESERVED.has(name);
