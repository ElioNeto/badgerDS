# Wrapper generation for Spike A

Evaluated on 2026-12-26 with Node 24.18.1 and pnpm 12.31.0 in a temporary directory outside the repository. The fixture contained copies of the Lit core's `src/`, `package.json`, and `tsconfig.build.json`. No generator dependencies were added to the workspace or consumer lockfiles.

The temporary manifest declared `@lit-labs/cli` 0.6.6, `@lit-labs/gen-wrapper-react` 0.3.5, and Lit 3.3.3. The Angular generator had no version available in the npm registry.

```powershell
corepack pnpm view @lit-labs/gen-wrapper-angular version
corepack pnpm install --ignore-scripts
node node_modules/@lit-labs/cli/bin/lit.js labs gen --help
node node_modules/@lit-labs/cli/bin/lit.js labs gen --framework=angular --package=fixture/tsconfig.build.json --out=angular-output
node node_modules/@lit-labs/cli/bin/lit.js labs gen --framework=react --package=fixture/tsconfig.build.json --out=react-output
```

| Framework | Outcome | Effort and output | Consumer harness compatibility |
| --- | --- | --- | --- |
| Angular | Unusable. The registry lookup returned HTTP 404 for `@lit-labs/gen-wrapper-angular`. CLI help lists React and Vue. The Angular invocation printed `No generator exists for framework 'undefined'` and exited zero. | One invocation, about 0.9 s. No files or bytes emitted. | No `BADGER_IMPORTS`, form accessor, validator, or mapped dialog/tooltip bindings were generated. |
| React | Partially works. The CLI emitted four `@lit/react` adapters. Each used `tagName: 'undefined'`, an empty event map, and a deep import outside the core package exports. | One invocation, about 1.2 s. Four TypeScript files totaling 1,320 bytes, or 2,747 bytes across seven files including metadata. | The generated package lacks the harness entry point and its `Input`, `Dialog`, and `Tooltip` exports. The invalid tag names, deep imports, and missing event mappings require adaptation before the harness can run. |

Fairness note: the React generator's poor result (`tagName: 'undefined'`, empty event map) depends in part on this core's authoring conventions. The core registers its elements through the indirect `define(tag, ctor)` helper in `spike/a-lit/src/shared.ts`, which the analyzer cannot see through, and its events carry no `@fires` JSDoc. The evidence is therefore about this core as written, not about the generator on a core authored for it.

Both spikes use the hand-written wrappers. The generated payload was inspected for compatibility with the existing harness surfaces.
