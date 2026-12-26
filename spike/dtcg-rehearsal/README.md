# DTCG rehearsal

Throwaway rehearsal of the future tokens pipeline (F1). It is private, never published, and its
token values are neutral examples, not real design decisions.

## What it contains

- `tokens/primitive.json`, `tokens/semantic.json`, `tokens/component.json`: three layers in the DTCG
  Format Module 2025.10 form. One color has structured alpha (`colorSpace`, `components`, `alpha`),
  and one alias chain runs primitive to semantic to component (`dialog.backdrop.color` to
  `color.overlay.scrim` to `color.neutral-alpha.50`).
- `build.ts`: Style Dictionary build that writes `dist/tokens.css` (custom properties),
  `dist/tokens.json` and `dist/tokens.d.ts` (literal-typed declarations).
- `validate.ts` and `schema/format-2025.10.json`: validation against the official 2025.10 JSON Schema,
  copied from <https://www.designtokens.org/schemas/2025.10/format.json> (draft-07, one bundled file).
- `consumer/use-tokens.ts` and `consumer/dialog.css`: a TypeScript consumer of the emitted JSON and
  declarations, and a CSS consumer of the emitted variables.

## Pinned versions and profile

Style Dictionary 5.8.1, Ajv 8.20.0, TypeScript 6.0.3, Vitest 5.1.2, Node 24.18.1, as in ADR-0001
("Versoes fixadas"). Profile: DTCG Format Module 2025.10, no Resolver Module, no custom extensions,
validated against the 2025.10 schema.

## Limits found with Style Dictionary 5.8.1

- Structured colors are supported for `usesDtcg: true`, but every color is converted to sRGB for
  output: `oklch` and `display-p3` come out as gamut-mapped sRGB (`#4f84ba`, `rgba(...)`), so wide
  gamut is lost in CSS, JSON and types.
- Color component `"none"` is not honored: `[none, 0.5, 0.5]` in sRGB came out as `#000000`.
- The optional `hex` fallback of a color object is not used for output.
- A token written with `$ref` (JSON Pointer) instead of a `{curly}` alias is dropped silently from the
  output, with no error. The profile must keep to curly aliases until this is retested.
- The `js` transform group writes alpha colors as 8-digit hex (`#1a1a1a80`, alpha quantized to 1/255),
  while the `css` group writes `rgba(26, 26, 26, 0.5)`. This rehearsal uses the `css` group for all
  three outputs, and the equivalence test compares colors with a 1/255 alpha tolerance.
- There is no built-in declaration format that carries values: `typescript/es6-declarations` types
  every token as `string`. `build.ts` registers a small custom format that writes literal types.
- Alias errors are raised (circular and missing target both fail the build), but the default message
  only says "Some token references (1) could not be found". The token names appear only with
  `log.verbosity: 'verbose'`, which the build sets. The cycle is reported as
  `Circular definition cycle for {a} => {a}, {b}, {c}, {a}`, the missing target as
  `{a} tries to reference {nope.target}, which is not defined`.
- Style Dictionary does not validate against the DTCG schema. Validation is a separate step
  (`validate.ts`), which also checks color component ranges and `colorSpace`.

## Running

From the repository root:

```powershell
corepack pnpm vitest run spike/dtcg-rehearsal
corepack pnpm --filter spike-dtcg-rehearsal run build
corepack pnpm --filter spike-dtcg-rehearsal run typecheck
```

`dist/` is generated and ignored by git.
