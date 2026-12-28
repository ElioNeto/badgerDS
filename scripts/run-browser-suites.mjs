// Runs the package-local browser suites that are part of the gate, one command per package, and fails
// closed: a missing package, a renamed package or a missing `test:browser` script is an error, never a
// silent zero (pnpm returns zero when a --filter matches nothing).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The suites the gate must run, by directory and package name. */
export const REQUIRED = [
  { dir: 'spike/a-lit-angular', name: 'spike-a-lit-angular' },
  { dir: 'spike/b-react', name: 'spike-b-react' },
  { dir: 'spike/b-angular', name: 'spike-b-angular' },
  { dir: 'packages/react', name: '@teamcode/badgerds-react' },
  { dir: 'packages/angular', name: '@teamcode/badgerds-angular' },
  // Parity of the React and Angular implementations on the shared contracts.
  { dir: 'packages/contract', name: '@teamcode/badgerds-contract' },
];

/** Problems that would make a required suite silently not run; empty when all are registered. */
export function checkSuites(root, required = REQUIRED) {
  const problems = [];
  for (const { dir, name } of required) {
    const file = join(root, dir, 'package.json');
    if (!existsSync(file)) {
      problems.push(`${dir}: package.json missing`);
      continue;
    }
    const pkg = JSON.parse(readFileSync(file, 'utf8'));
    if (pkg.name !== name) problems.push(`${dir}: package is named ${pkg.name}, expected ${name}`);
    if (typeof pkg.scripts?.['test:browser'] !== 'string' || !pkg.scripts['test:browser'].trim()) problems.push(`${dir}: no test:browser script`);
  }
  return problems;
}

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const problems = checkSuites(root);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`browser suite not registered: ${problem}`);
    return 1;
  }
  for (const { dir } of REQUIRED) {
    console.log(`\n> test:browser in ${dir}`);
    const result = spawnSync('corepack', ['pnpm', '--dir', dir, 'run', 'test:browser'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
    if (result.status !== 0) {
      console.error(`browser suite failed or did not run: ${dir} (status ${result.status ?? result.error?.message})`);
      return 1;
    }
  }
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main());
