import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { posix as path } from 'node:path';

// Keep the spike's public paths while preserving the separate APF bundles.
const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const apfManifest = new URL('./dist/package.json', import.meta.url);
const apf = JSON.parse(readFileSync(apfManifest, 'utf8'));

for (const [entry, targets] of Object.entries(manifest.exports)) {
  const source = apf.exports[entry];
  const folder = path.dirname(targets.import);
  const bundle = path.relative(folder, path.join('dist', source.default));
  const types = path.relative(folder, path.join('dist', source.types)).replace(/\.d\.ts$/, '.js');
  const file = (filePath) => new URL(filePath, import.meta.url);
  mkdirSync(file(folder), { recursive: true });
  writeFileSync(file(targets.import), `export * from './${bundle}';\n`);
  writeFileSync(file(targets.types), `export * from './${types}';\n`);
  if (entry !== '.') unlinkSync(file(path.join(folder, 'package.json')));
}
unlinkSync(apfManifest);
