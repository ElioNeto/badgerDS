// Lint real: node --check em todos os .mjs de scripts/ e actionlint nos workflows.
// actionlint vem do PATH ou de .tools/ (instalado localmente). Com REQUIRE_ACTIONLINT=1
// (CI) a ausencia do actionlint falha; localmente apenas avisa.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let failed = false;

for (const name of readdirSync(join(root, 'scripts')).filter((n) => n.endsWith('.mjs'))) {
  const r = spawnSync(process.execPath, ['--check', join(root, 'scripts', name)], { encoding: 'utf8' });
  if (r.status !== 0) {
    failed = true;
    console.error(`sintaxe invalida: scripts/${name}\n${r.stderr}`);
  }
}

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
