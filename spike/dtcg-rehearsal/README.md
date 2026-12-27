# DTCG rehearsal

Throwaway rehearsal of the future tokens pipeline (F1); private package (`package.json`), not published.
Token values are neutral examples.

Labels used below: **A** = measured case with the test that demonstrates it; **B** = observed in review
or by manual probe, NOT covered by a test; **C** = requirement for Task 13. Test references are to
`rehearsal.test.ts` unless another file is named.

## Files

| File | Content |
| --- | --- |
| `tokens/primitive.json`, `tokens/semantic.json`, `tokens/component.json` | eight tokens in three layers |
| `build.ts` | `buildTokens`: schema check, then `assertProfile`, then Style Dictionary; writes `tokens.css`, `tokens.json`, `tokens.d.ts` |
| `validate.ts`, `schema/format-2025.10.json` | Ajv check against the 2025.10 format schema, copied from <https://www.designtokens.org/schemas/2025.10/format.json> |
| `profile.ts` | `assertProfile` |
| `consumer/use-tokens.ts`, `consumer/dialog.css` | TypeScript and CSS consumers |

## Pinned versions

Style Dictionary 5.8.1, Ajv 8.20.0, TypeScript 6.0.3 (`package.json`); Vitest 5.1.2 and Node 24.18.1 as
in ADR-0001 ("Versoes fixadas").

## Build configuration (`build.ts`)

| Output | Format | Name transform | Value transforms |
| --- | --- | --- | --- |
| `tokens.css` | `css/variables` | `name/kebab` | `valueTransforms` (`build.ts:17`) |
| `tokens.json` | `json/nested` | `name/kebab` | `valueTransforms` |
| `tokens.d.ts` | `typescript/es6-declarations`, `outputStringLiterals: true` | `name/pascal` | `valueTransforms` |

`valueTransforms` is the Style Dictionary `css` transform group without the `attribute/` and `name/`
transforms (`build.ts:17`); `buildTokens` sets `log.verbosity` to `verbose` (`build.ts:51-52`).

## A. Measured cases: Style Dictionary 5.8.1 called directly (no gate, `log.verbosity` `silent`)

These tests build with `rawBuild` (`rehearsal.test.ts:308-318`) or, for the last row, an equivalent
inline call (`:376-391`); both set `log.verbosity` to `silent` (`:313`, `:384`). Each row's result is
the exact string the test asserts with `toContain`, the regular expression it asserts with `toMatch`,
or the object where the row says so.

| Input token | Transforms, format | Exact result | Test and what it checks |
| --- | --- | --- | --- |
| oklch `[0.6, 0.1, 250]`, no alpha | `color/css`, `css/variables` | `--c: #4f84ba;` | `:323-328`, the CSS line |
| oklch `[0.6, 0.1, 250]`, alpha 0.5 | `color/css`, `css/variables` | `--c: rgba(79, 132, 186, 0.5);` | `:323-328`, the CSS line |
| Display P3 `[1, 0, 0]`, alpha 0.5, no `hex` | `color/css`, `css/variables` | `--c: rgba(255, 11, 12, 0.5);` | `:330-333`, the CSS line |
| Display P3 `[1, 0, 0]`, alpha 0.5, `hex: '#123456'` | `color/css`, `css/variables` | `--c: #123456;` | `:343-352`, the CSS line |
| sRGB `[1, 0, 0]`, `hex: '#123456'` | `color/css`, `css/variables` | `--c: #ff0000;`, and `123456` absent | `:343-352`, the CSS text |
| sRGB `[none, 0.5, 0.5]` | `color/css`, `css/variables` | `--c: #000000;` | `:354-359`, the CSS line |
| Display P3 `[none, 0.5, 0.5]` | `color/css`, `css/variables` | `--c: #00807f;` | `:354-359`, the CSS line |
| Display P3 `[1, 0, 0]`, alpha 0.5 | `color/hex`, `css/variables` | `--c: #ff0b0c80;` | `:335-341`, the CSS line |
| sRGB `[0.1, 0.1, 0.1]`, alpha 0.5 | `color/hex`, `css/variables` | `--c: #1a1a1a80;` | `:335-341`, the CSS line |
| Display P3 `[1, 0, 0]`, alpha 0.5 | `attribute/cti` only, `json/nested` | object equal to the input `$value` | `:361-368`, the parsed JSON |
| same input | `color/css`, `css/variables` | text without `display-p3` | `:361-368`, the CSS text |
| `a` dimension 1px, `b` with `$ref: '#/a/$value'` | `size/rem`, `css/variables` | `--a:` present, `--b` absent, build resolves | `:370-374`, the CSS text |
| dimension `{ value: 4, unit: px }` | `size/rem`, `typescript/es6-declarations`, `outputStringLiterals: true` | `/export const D\s*:\s*"4px";/` | `:376-391`, the declaration line |
| same input | same, `outputStringLiterals: false` | `/export const D\s*:\s*string;/` | `:376-391`, the declaration line |

`color/hex` is not in `valueTransforms` (`build.ts:17`).

## A. Measured cases: `buildTokens` (gate, then Style Dictionary, `log.verbosity` `verbose`)

| Input | Exact result | Test and what it checks |
| --- | --- | --- |
| the three token files | `dialog.backdrop.color` and `color.overlay.scrim` keep their alias in `original.$value`; `color.neutral.translucent` (sRGB `[0.1, 0.1, 0.1]`, alpha 0.5) and both aliases resolve to `rgba(26, 26, 26, 0.5)` | `:41-57`, the resolved flat tokens returned by `buildTokens`, not the output files |
| the three token files | the files `tokens.css`, `tokens.json`, `tokens.d.ts` exist in the fresh directory with mtime at least the build start minus 2 s; the JSON has at least 8 entries; CSS and `.d.ts` have the same count as the JSON; each JSON value equals the CSS and `.d.ts` value (colors parsed, alpha tolerance 1/255) | `:104-131`, a comparison between the three files |
| the three token files | `consumer/dialog.css` references exactly `--dialog-backdrop-color` and `--dialog-padding`, both present in the CSS file | `:133-137` |
| the three token files | `consumer/use-tokens.ts` run against the built files returns the two values it reads from the JSON (`dialog.backdrop.color`, `dialog.padding`), equal to the two CSS variables; `tsc --noEmit` passes on it plus `tokens.d.ts` (it references two declaration types) | `:139-155` |
| circular alias `a -> b -> c -> a` | rejection matching `Circular definition cycle for {a} => {a}, {b}, {c}, {a}` | `:60-69` |
| `a` aliasing `{nope.target}` | rejection matching `{a} tries to reference {nope.target}, which is not defined` | `:71-76` |
| duration `{ value: 250, unit: ms }` | JSON `"0.25s"` (a string), CSS value equal to it, `.d.ts` literal `"0.25s"` | `:283-304` |
| fontFamily `["Example Sans", "sans-serif"]` | JSON value is a string, CSS value equal to it, `.d.ts` literal equal to its `JSON.stringify` | `:283-304` |

The test setup builds into a new directory under `os.tmpdir()` and asserts it is empty before the
build (`:20-38`).

## A. Measured cases: the gate (Ajv schema check, then `assertProfile`)

| Input | Exact result | Test |
| --- | --- | --- |
| the three token files | schema: no errors; `assertProfile`: no throw | `:162-166` |
| color `srgb` `[0.1, 0.1, 0.1]`, alpha 0.5 | schema: no errors | `:168-170` |
| component 1.5; colorSpace `cmyk`; alpha 1.5; string `'#1a1a1a'` | schema: errors (each) | `:172-176` |
| token with `$ref`; token with `$extensions` `com.example.tool` | schema: no errors (each) | `:179-184` |
| `$ref` token at `group.b` | `buildTokens` rejects with `profile violation at token "group.b": uses $ref`; no output directory | `:186-191` |
| `$extensions` `com.example.tool` at `x.y` | rejects naming `x.y`; no output directory | `:193-198` |
| `$ref` inside a color component | `assertProfile` throws naming `c` | `:200-202` |
| root keys `sets` and `resolutionOrder` | `assertProfile` throws (reserved at the root) | `:203` |
| `$extensions` `com.example.tool` at `outer.group.$root` | schema: no errors; `buildTokens` rejects naming `outer.group.$root` | `:208-215` |
| `$ref` at `g.$root` | `assertProfile` throws naming `g.$root` | `:213` |
| `$extends: '#/base'` at the root; `$extends: '{base}'` in group `derived` | schema: no errors; `buildTokens` rejects naming `(root)` and `derived` | `:217-224` |
| `$extends: '#/base'` in group `derived` | `assertProfile` throws naming `derived` | `:225` |
| fontFamily string with LF | schema: no errors; `buildTokens` rejects naming `font.body` | `:229-233` |
| font list item with U+0007 | rejects naming `font.body` | `:234-235` |
| name with LF | rejects (name rule) | `:236-237` |
| font lists: one item ending in a backslash; backslash followed by `n`; U+0085; U+009F; U+2028; U+2029 | schema: no errors (each); `buildTokens` rejects naming `font.body` (each) | `:241-256` |
| name with U+2028 | rejects (name rule) | `:257` |
| font list `["Example Sans", "sans-serif"]` | builds; CSS value equals the JSON value; `.d.ts` literal equals its `JSON.stringify` | `:260-266` |
| `$description` with LF | `assertProfile`: no throw (the character rule is not applied to `$description`) | `:269-272` |
| `$root` without extensions, a font list, a duration | schema: no errors; `assertProfile`: no throw | `:274-277` |
| `$root` with empty `$extensions` | `assertProfile`: no throw | `:278` |

## B. Observed in review or by manual probe, NOT covered by a test

- Code reading: the rule in `profile.ts:105-107` also rejects the root name `modifiers` and, by code
  point, U+007F and the C0 controls other than LF and U+0007 (TAB and CR included); no test feeds these
  inputs to the gate.
- Manual probe of the native `typescript/es6-declarations` output with `outputStringLiterals: true`,
  without the gate: a font list item with LF or with CR (U+000D) and a one-item list ending in a
  backslash failed with `Unterminated string literal`; the items `bad\name` and `bad\nname` (each with
  one backslash) were written unescaped, and the parsed literal held a line feed in both. These are the
  reproduced breakages. TAB, U+007F, U+0085, U+009F, U+2028, U+2029, U+0000, U+0007 and U+001F did not
  make the formatter fail in the probes; the profile rejects them as a conservative choice.
- Manual probe with the default log level: both alias errors (circular, missing target) reported
  `Some token references (1) could not be found.` without naming the token. The tests use `verbose`.
- Manual probe and code review: with `$extends: '#/base'` or `$extends: '{base}'` on group `derived`,
  Style Dictionary 5.8.1 built only `--base-a`, with no inherited token under `derived`. The tests check
  only that the gate rejects both spellings (`:217-227`).
- Code review (round 1): `schema/format-2025.10.json` is byte-identical to the official file.
- Code review (round 2): `assertProfile` does not traverse arrays outside `$value` nor `$extensions`
  inside objects or arrays held by `$value`; Ajv rejected the samples tried there.

## C. Requirements for Task 13

- Detect duplicate JSON keys before `JSON.parse`, which keeps the last one (review reproduced an
  overwritten extension passing the gate).
- Cover the traversal places listed in B (arrays outside `$value`, `$extensions` inside `$value`) in the
  pipeline's own check or by test.
- Decide and check a policy for metadata fields (`$description`, `$deprecated`).
- Handle an alias to a token with a non-empty `$extensions` (review: rejected at the target, not at the
  alias).
- Handle pointer-like text (for example `#/a`) in the string value of a token with no `$type` (review:
  stays literal).
- Handle an alias embedded after other text (`prefix-{a}`) (review: interpolated by Style Dictionary).
- Add an explicit test for U+007F (DEL) and the other B-listed characters if the character rule is kept.

## Commands

From the repository root:

```powershell
corepack pnpm vitest run spike/dtcg-rehearsal
corepack pnpm --filter spike-dtcg-rehearsal run build
corepack pnpm --filter spike-dtcg-rehearsal run typecheck
```

`dist/` is generated and ignored by git.
