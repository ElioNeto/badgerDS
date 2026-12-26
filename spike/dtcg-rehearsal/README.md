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

Ajv validates the format only. The schema accepts a `$ref` token, `$extends` and any `$extensions`
key, so the additional profile rules are checked by `assertProfile` in `profile.ts`, which `build.ts`
runs before Style Dictionary and which names the offending token path (`$root` included). It rejects:

- the root names `resolutionOrder`, `sets` and `modifiers`. They are Resolver Module names, reserved
  by the profile at the root on purpose (the profile has no Resolver), even though Format would allow
  a group with such a name;
- `$ref` (JSON Pointer) anywhere, including inside a value such as a color: aliases use only
  `{group.token}`;
- `$extends` in any form (`#/base` or `{base}`), at the root and in groups. Group inheritance is not
  supported by the profile until the pipeline supports it: Style Dictionary 5.8.1 builds the group
  without the inherited tokens;
- custom extensions at every node, `$root` included: the allowed `$extensions` key list is empty;
- a control character or line break in a name or in a string value. The native TypeScript literal
  serializer escapes only double quotes, so a font family with a line break would break the
  `.d.ts` output. This is a known limit of that serializer, kept out by the profile.

Not covered by this gate (known gaps for F1): pointer-like text (for example `#/a`) in the string
value of a token with no `$type`, and a string that embeds an alias after other text
(`prefix-{a}`), which Style Dictionary interpolates.

## Transforms per output

All three outputs use the same value transforms, taken from the Style Dictionary `css` transform
group (everything except the attribute and name transforms, for example `time/seconds`, `size/rem`,
`color/css`, `fontFamily/css`). Only the name transform differs: `name/kebab` for the CSS and JSON
outputs, `name/pascal` for the declarations.

| Output | Format | Color transform | Result for a color |
| --- | --- | --- | --- |
| `tokens.css` | `css/variables` | `color/css` | hex when opaque, `rgba()` with alpha |
| `tokens.json` | `json/nested` | `color/css` | the same string as the CSS |
| `tokens.d.ts` | `typescript/es6-declarations` with `outputStringLiterals: true` | `color/css` | the same string as a literal type |

A test builds a duration (`250ms`, written `0.25s`) and a font list and checks that the CSS, JSON and
declaration values agree.

## Behavior of Style Dictionary 5.8.1 (each statement has a test, for the cases named)

- `color/css`, oklch `[0.6, 0.1, 250]`: opaque gives `#4f84ba`, with alpha 0.5 gives
  `rgba(79, 132, 186, 0.5)`. Other color spaces were not measured.
- `color/css`, out-of-gamut Display P3 `[1, 0, 0]` with alpha 0.5 and no `hex`: gamut-mapped to
  `rgba(255, 11, 12, 0.5)`. With `hex: '#123456'` the same color is written `#123456`: the `hex`
  fallback is used only when the color is out of the sRGB gamut, and the alpha is lost. With an in-gamut
  sRGB `[1, 0, 0]` the `hex` is ignored (`#ff0000`).
- `color/css`, a `none` component: sRGB `[none, 0.5, 0.5]` gives `#000000`, Display P3
  `[none, 0.5, 0.5]` gives `#00807f`. The result depends on the color space; only these two cases
  were measured.
- `color/hex` (used by the `js` transform group, not by this rehearsal) writes alpha colors as 8-digit
  hex with the alpha quantized to 1/255: Display P3 `[1, 0, 0]` alpha 0.5 gives `#ff0b0c80`, sRGB
  `[0.1, 0.1, 0.1]` alpha 0.5 gives `#1a1a1a80`. The equivalence test compares colors with a 1/255
  alpha tolerance.
- JSON built with no color transform keeps the structured value and the original gamut, so the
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
  names, so no custom format is needed. For string values, without that option the type is `string`.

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
