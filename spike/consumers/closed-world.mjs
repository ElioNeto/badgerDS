// Closed-world check for external dependencies: after the internal tarballs are added, the set of
// external resolved packages (name@version) must equal the one in the committed lockfile.

/** External packages (`name@version`) listed under `packages:`; `file:` and link entries are internal. */
export function externalPackages(lockText) {
  const found = new Set();
  let section = '';
  for (const line of lockText.split(/\r?\n/)) {
    const top = /^([A-Za-z][\w-]*):/.exec(line);
    if (top) section = top[1];
    if (section !== 'packages') continue;
    const m = /^ {2}'?((?:@[^/@'\s]+\/)?[^@'\s]+)@([^:'\s]+(?::[^'\s]*)?)'?:\s*$/.exec(line);
    if (!m) continue;
    const [, name, version] = m;
    if (/^(file|link|workspace):/.test(version)) continue;
    found.add(`${name}@${version}`);
  }
  return found;
}

/** `{ added, removed }` between the committed and the final lockfile; both empty means closed. */
export function diffExternal(committedText, finalText) {
  const before = externalPackages(committedText);
  const after = externalPackages(finalText);
  return {
    added: [...after].filter((p) => !before.has(p)).sort(),
    removed: [...before].filter((p) => !after.has(p)).sort(),
  };
}
