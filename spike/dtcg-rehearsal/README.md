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
  supported by the profile until the pipeline supports it. A code review reproduced that Style
  Dictionary 5.8.1 builds the group without the inherited tokens; no test in this suite covers that;
- custom extensions at every node, `$root` included: the allowed `$extensions` key list is empty;
- a backslash, a control character (C0, U+007F, C1) or U+2028/U+2029 in a name or in a string value,
  including strings inside font lists. The native TypeScript literal serializer escapes only double
  quotes. Only two cases were reproduced as a problem: a line feed breaks the `.d.ts` output
  (unterminated string literal) and a backslash breaks it or changes the literal's meaning. The other
  characters (tab, U+007F, C1 controls, U+2028, U+2029) did not break the formatter in the probes; the
  profile rejects them as a conservative choice, not because a failure was shown.

Metadata fields (`$description`, `$deprecated`) are not checked. Other gaps of the gate are listed under
"Requirements for Task 13".

## Transforms per output

All three outputs use the same value transforms, taken from the Style Dictionary `css` transform
group (everything except the attribute and name transforms, for example `time/seconds`, `size/rem`,
`color/css`, `fontFamily/css`). Only the name transform differs: `name/kebab` for the CSS and JSON
outputs, `name/pascal` for the declarations.

| Output | Format | Color transform |
| --- | --- | --- |
| `tokens.css` | `css/variables` | `color/css` |
| `tokens.json` | `json/nested` | `color/css` |
| `tokens.d.ts` | `typescript/es6-declarations` with `outputStringLiterals: true` | `color/css` |

## Measured cases

This table covers: color conversion by transform, the `hex` fallback, `none` components, JSON without a
color transform, shared value transforms for a duration and a font list, a dropped `$ref` token, the
declaration literal option, and alias error messages. Anything not in it and not in the list below
was not measured. Every row is demonstrated by the test named in the last column (all in
`rehearsal.test.ts`); results are the exact strings found.

| Input token | Transform and output | Measured result | Test |
| --- | --- | --- | --- |
| oklch `[0.6, 0.1, 250]`, opaque | `color/css`, CSS | `#4f84ba` | color/css writes oklch ... |
| oklch `[0.6, 0.1, 250]`, alpha 0.5 | `color/css`, CSS | `rgba(79, 132, 186, 0.5)` | color/css writes oklch ... |
| sRGB `[0.1, 0.1, 0.1]`, alpha 0.5 (`color.neutral.translucent`) | `color/css`, the resolved token (the test checks the flat token, not the three outputs) | `rgba(26, 26, 26, 0.5)` | alias chain resolves ... |
| Display P3 `[1, 0, 0]`, alpha 0.5, no `hex`, out of sRGB gamut | `color/css`, CSS | `rgba(255, 11, 12, 0.5)` | color/css on an out-of-gamut Display P3 ... |
| Display P3 `[1, 0, 0]`, alpha 0.5, `hex: '#123456'` | `color/css`, CSS | `#123456` (alpha lost) | color/css uses the hex fallback only ... |
| sRGB `[1, 0, 0]`, `hex: '#123456'`, in gamut | `color/css`, CSS | `#ff0000` (`hex` ignored) | color/css uses the hex fallback only ... |
| sRGB `[none, 0.5, 0.5]` | `color/css`, CSS | `#000000` | color/css with a "none" component ... |
| Display P3 `[none, 0.5, 0.5]` | `color/css`, CSS | `#00807f` | color/css with a "none" component ... |
| Display P3 `[1, 0, 0]`, alpha 0.5 | `color/hex` (not used by this rehearsal), CSS | `#ff0b0c80` | color/hex (the js group transform) ... |
| sRGB `[0.1, 0.1, 0.1]`, alpha 0.5 | `color/hex`, CSS | `#1a1a1a80` | color/hex (the js group transform) ... |
| Display P3 `[1, 0, 0]`, alpha 0.5 | no color transform, `json/nested` | the structured object, unchanged | JSON built without a color transform ... |
| duration `{ value: 250, unit: ms }` | shared transforms, CSS, JSON, `.d.ts` | `0.25s` in CSS and JSON, the same string as a literal type in `.d.ts` | a duration and a font list read the same ... |
| fontFamily `["Example Sans", "sans-serif"]` | shared transforms, CSS, JSON, `.d.ts` | one identical string in CSS and JSON, the same string as a literal type in `.d.ts` | a duration and a font list read the same ... |
| token with `$ref: '#/a/$value'` | Style Dictionary directly, CSS | token dropped, no error | a $ref token is dropped ... |
| `dimension` `{ value: 4, unit: px }` | `typescript/es6-declarations`, `outputStringLiterals` true or false | `"4px"` literal or `string` | typescript/es6-declarations with outputStringLiterals ... |
| circular alias, missing alias target | build, verbose log | errors naming `{a}` and `{nope.target}` | circular alias fails ..., missing alias target fails ... |

Measured outside the table, one test each: the CSS, JSON and declaration values of the eight tokens of
the three layers agree (`css, json and d.ts carry equivalent values ...`, with a 1/255 alpha
tolerance, which also checks that the TypeScript consumer compiles and reads them); the `4px`
dimension of the table row is the only dimension measured by itself; the `typescript/es6-declarations`
literal row is in the table. The message of the default (non-verbose) log, which does not name the
token, was seen in a manual probe and is not covered by any test: the tests run only with verbose
logging (`build.ts` sets it).

## Requirements for Task 13

The rehearsal gate is deliberately not widened. The real pipeline must close these points; for each,
the evidence here and whether the current tests cover it. The evidence for the points below that say "not covered" comes from reproductions made in code review, not from tests in this suite:

- Duplicate JSON keys must be detected before `JSON.parse`, which keeps only the last one: an
  extension or `$ref` that is overwritten by a later duplicate key passes the gates and never reaches
  Style Dictionary. Use a streaming parser or a dedicated duplicate-key check. Not covered by tests.
- `assertProfile` alone does not traverse arrays outside `$value`, nor `$extensions` inside objects or
  arrays held by `$value`. The gate relies on the Ajv schema for those places (it rejected the samples
  tried). Not covered by a test here.
- Metadata fields (`$description`, `$deprecated`) are not checked by the gate; a line break in
  `$description` passes. Covered by a test that shows it passes.
- An alias to a token that has a non-empty `$extensions` is rejected at the target, not at the alias.
  Not covered by a test.
- Pointer-like text (for example `#/a`) in the string value of a token with no `$type` stays literal.
  Not covered by a test.
- A string with an alias embedded after other text (`prefix-{a}`) is interpolated by Style Dictionary.
  Not covered by a test.
- Strings: the profile rejects a backslash, C0 controls, U+007F, C1 controls (U+0080 to U+009F),
  U+2028 and U+2029 in names and in string values, including strings inside font lists. This is a
  known limit of the native TypeScript literal serializer, which only escapes double quotes. Covered by
  tests (one-item list ending in a backslash, a backslash followed by `n`, U+0085, U+009F, U+2028,
  U+2029, a name, and a clean list equal across the outputs).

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
