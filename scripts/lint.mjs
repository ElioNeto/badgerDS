// Lint real: node --check em todos os .mjs de scripts/ e actionlint nos workflows.
// actionlint vem do PATH ou de .tools/ (instalado localmente). Com REQUIRE_ACTIONLINT=1
// (CI) a ausencia do actionlint falha; localmente apenas avisa.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintTree } from '../packages/tokens/lint/no-literal-color.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let failed = false;

for (const name of readdirSync(join(root, 'scripts')).filter((n) => n.endsWith('.mjs'))) {
  const r = spawnSync(process.execPath, ['--check', join(root, 'scripts', name)], { encoding: 'utf8' });
  if (r.status !== 0) {
    failed = true;
    console.error(`sintaxe invalida: scripts/${name}\n${r.stderr}`);
  }
}

// Literal colors: product code takes colors from tokens or system colors (packages/tokens/lint/no-literal-color.mjs).
// Scope: the CSS, TS, TSX and HTML under packages/ outside the allowed paths (token sources, generated files,
// lint fixtures, tests). spike/ is the frozen prototype and is not product code.
const colorFindings = lintTree(root, ['packages']);
for (const { file, line, match } of colorFindings) console.error(`cor literal: ${file}:${line}: ${match} (use um token var(--token) ou uma cor de sistema)`);
if (colorFindings.length > 0) failed = true;

const exe = process.platform === 'win32' ? 'actionlint.exe' : 'actionlint';
const local = join(root, '.tools', exe);
let actionlint = existsSync(local) ? local : null;
if (!actionlint) {
  const probe = spawnSync(exe, ['-version'], { encoding: 'utf8' });
  if (probe.status === 0) actionlint = exe;
}
if (actionlint) {
  try {
    execFileSync(actionlint, ['-color=false'], { cwd: root, stdio: 'inherit' });
  } catch {
    failed = true;
  }
} else if (process.env.REQUIRE_ACTIONLINT === '1') {
  console.error('actionlint ausente e REQUIRE_ACTIONLINT=1');
  failed = true;
} else {
  console.warn('aviso: actionlint nao encontrado; workflows nao foram verificados');
}

process.exit(failed ? 1 : 0);
