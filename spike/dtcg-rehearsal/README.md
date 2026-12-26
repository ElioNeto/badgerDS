# DTCG rehearsal

Throwaway rehearsal of the future tokens pipeline (F1). It is private, never published, and its
token values are neutral examples, not real design decisions.

## What it contains

- `tokens/primitive.json`, `tokens/semantic.json`, `tokens/component.json`: three layers in the DTCG
  Format Module 2025.10 form. One color has structured alpha (`colorSpace`, `components`, `alpha`),
  and one alias chain runs primitive to semantic to component (`dialog.backdrop.color` to
  `color.overlay.scrim` to `color.neutral.translucent`).
- `build.ts`: validates the input (schema, then profile), then runs Style Dictionary and writes
  `tokens.css` (custom properties), `tokens.json` and `tokens.d.ts` (literal-typed declarations) to
  `dist/` by default.
- `validate.ts` and `schema/format-2025.10.json`: validation of the FORMAT against the official 2025.10
  JSON Schema, copied from <https://www.designtokens.org/schemas/2025.10/format.json> (draft-07, one
  bundled file).
- `profile.ts`: the PROFILE rules the schema does not enforce (see below).
- `consumer/use-tokens.ts` and `consumer/dialog.css`: a TypeScript consumer of the emitted JSON and
  declarations, and a CSS consumer of the emitted variables.

## Pinned versions and profile

Style Dictionary 5.8.1, Ajv 8.20.0, TypeScript 6.0.3, Vitest 5.1.2, Node 24.18.1, as in ADR-0001
("Versoes fixadas"). Profile: DTCG Format Module 2025.10, no Resolver Module, no custom extensions,
validated against the 2025.10 schema.

Ajv validates the format only. The schema accepts a `$ref` token and any `$extensions` key, so the
additional profile rules are checked by `assertProfile` in `profile.ts`, which `build.ts` runs before
Style Dictionary and which names the offending token:

- no Resolver Module document (`resolutionOrder`, `sets` or `modifiers` at the root);
- no `$ref` (JSON Pointer) anywhere, including inside a color value: aliases use only `{group.token}`;
- no custom extensions: the allowed `$extensions` key list is empty.

## Behavior of Style Dictionary 5.8.1 (each statement has a test)

- Colors: the `color/css` transform (part of the `css` transform group) converts a structured color to
  sRGB, as hex or `rgba()`. `oklch` comes out as hex. The `js` group uses `color/hex` instead, which
  writes alpha as 8-digit hex (alpha quantized to 1/255), so this rehearsal applies `color/css` to the
  CSS, JSON and TypeScript outputs and the equivalence test compares colors with a 1/255 alpha tolerance.
- The `hex` fallback of a color object is used by `color/css` only when the color is out of the sRGB
  gamut, and then the alpha is lost (Display P3 red with alpha 0.5 and fallback `#123456` is written as
  `#123456`). With the color inside the gamut the `hex` is ignored.
- A `none` component is written as `#000000` by `color/css` for `[none, 0.5, 0.5]` in sRGB.
- JSON built without a color transform keeps the structured value and the original gamut. So the
  conversion to sRGB depends on the transform applied to each output, not on Style Dictionary as a whole.
- A token written with `$ref` is dropped from the output without any error (the reason for
  `assertProfile`).
- Alias errors are raised, both for a circular reference and for a missing target, but the default
  message only says "Some token references (1) could not be found". The token names appear with
  `log.verbosity: 'verbose'`, which the build sets: `Circular definition cycle for {a} => {a}, {b}, {c},
  {a}` and `{a} tries to reference {nope.target}, which is not defined`.
- Style Dictionary does not validate against the DTCG schema; that is the separate Ajv step.
- Declarations: the native `typescript/es6-declarations` format with `outputStringLiterals: true`
  writes literal types (`export const DialogPadding: "16px";`) and `name/pascal` gives PascalCase
  names, so no custom format is needed. Without that option every type is `string`.

## Tests

The tests build into a fresh directory under the OS temp dir on every run, check that the three
outputs were emitted by that build, and read only that directory. They do not share `dist/` with the
package typecheck, which writes `dist/`.

From the repository root:

```powershell
corepack pnpm vitest run spike/dtcg-rehearsal
corepack pnpm --filter spike-dtcg-rehearsal run build
corepack pnpm --filter spike-dtcg-rehearsal run typecheck
```

`dist/` is generated and ignored by git.
