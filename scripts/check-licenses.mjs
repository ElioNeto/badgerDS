// Verifica as licencas das dependencias instaladas contra uma allowlist explicita
// (.license-allowlist.json). Expressoes SPDX: `A OR B` aceita se alguma alternativa
// estiver na lista; `A AND B` exige todas; parenteses sao respeitados. Fora da lista falha.
import { execSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Avalia uma expressao SPDX preservando agrupamentos: AND exige todos os operandos permitidos,
 * OR exige algum; AND precede OR. `X WITH Y` so e permitido se Y estiver na lista explicita de excecoes (vazia por padrao). Expressao invalida nao e permitida.
 */
export function isAllowed(expression, allowed, exceptions = []) {
  const set = new Set(allowed);
  const exSet = new Set(exceptions);
  const tokens = String(expression).match(/\(|\)|[^\s()]+/g) ?? [];
  let pos = 0;
  const peek = () => tokens[pos];
  const fail = () => {
    throw new SyntaxError('expressao SPDX invalida');
  };
  const isOp = (t, op) => t !== undefined && t.toUpperCase() === op;

  function primary() {
    const t = tokens[pos++];
    if (t === undefined || t === ')' || isOp(t, 'AND') || isOp(t, 'OR') || isOp(t, 'WITH')) fail();
    if (t === '(') {
      const v = or();
      if (tokens[pos++] !== ')') fail();
      return v;
    }
    if (isOp(peek(), 'WITH')) {
      pos += 1;
      const ex = tokens[pos++];
      if (ex === undefined || ex === '(' || ex === ')' || isOp(ex, 'AND') || isOp(ex, 'OR') || isOp(ex, 'WITH')) fail();
      return set.has(t) && exSet.has(ex);
    }
    return set.has(t);
  }
  function and() {
    let v = primary();
    while (isOp(peek(), 'AND')) {
      pos += 1;
      const r = primary();
      v = v && r;
    }
    return v;
  }
  function or() {
    let v = and();
    while (isOp(peek(), 'OR')) {
      pos += 1;
      const r = and();
      v = v || r;
    }
    return v;
  }

  try {
    const result = or();
    if (pos !== tokens.length) fail();
    return result;
  } catch {
    return false;
  }
}

// `packageExceptions`: [{ name, license, reason, review }]. Allows exactly that license for exactly that
// package; the same license stays disallowed for every other package.
export function findViolations(licensesByName, allowed, exceptions = [], packageExceptions = []) {
  const violations = [];
  for (const [license, pkgs] of Object.entries(licensesByName)) {
    if (isAllowed(license, allowed, exceptions)) continue;
    for (const p of pkgs) {
      if (packageExceptions.some((e) => e.name === p.name && e.license === license)) continue;
      violations.push({ name: p.name, versions: p.versions, license });
    }
  }
  return violations;
}

function main() {
  const allowlist = JSON.parse(
    readFileSync(fileURLToPath(new URL('../.license-allowlist.json', import.meta.url)), 'utf8'),
  );
  // Optional: --dir <path> checks the dependencies installed in another pnpm root (for example site/).
  const dirIdx = process.argv.indexOf('--dir');
  const cwd = dirIdx > -1 ? process.argv[dirIdx + 1] : undefined;
  if (dirIdx > -1 && !(cwd && !cwd.startsWith('--') && statSync(cwd, { throwIfNoEntry: false })?.isDirectory())) {
    console.error('--dir requires an existing directory');
    process.exit(2);
  }
  const out = execSync('corepack pnpm licenses list --json', { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, cwd });
  const violations = findViolations(JSON.parse(out), allowlist.allowed, allowlist.exceptions ?? [], allowlist.packageExceptions ?? []);
  if (violations.length) {
    for (const v of violations) console.log(`licenca fora da allowlist: ${v.name}@${v.versions.join(',')} (${v.license})`);
    process.exit(1);
  }
  console.log('licencas: todas dentro da allowlist');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
