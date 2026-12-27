// Path containment by segment, safe across drives and for names that merely start with "..".
import path from 'node:path';

/**
 * True when `target` is `root` or lies inside it. A relative path that is absolute (other drive),
 * exactly `..` or starts with `..` plus a separator is outside; a directory named `..tmp` is inside.
 */
export function isInside(root, target, lib = path) {
  const rel = lib.relative(root, target);
  if (lib.isAbsolute(rel)) return false;
  return !(rel === '..' || rel.startsWith(`..${lib.sep}`));
}
