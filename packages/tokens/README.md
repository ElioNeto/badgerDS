# @teamcode/badgerds-tokens

Design tokens for badgerDS, written in the DTCG 2025.10 format and built with Style Dictionary 5.8.1 into CSS custom properties, a JSON tree and TypeScript declarations.

Status: pre-alpha. The package is private (`"private": true`, version `0.0.0`) and nothing is published to any registry. Names and values can still change.

## Layers

Tokens live in three layers, one source file each, under [`src/tokens/`](./src/tokens/):

| Layer | File | What it holds |
| --- | --- | --- |
| Primitive | [`primitive.json`](./src/tokens/primitive.json) | Raw values: the color ramps, spacing and stroke scales, font families. No meaning attached. |
| Semantic | [`semantic.json`](./src/tokens/semantic.json) | What a value is for (`color.surface.base`, `color.text.primary`, `color.state.running`, `focus.ring.on-surface`, ...). Aliases to primitives. |
| Component | [`component.json`](./src/tokens/component.json) | What a component uses (`button.primary.background`, `input.border`, `dialog.padding`, ...). Aliases to semantic tokens. |

Each layer refers only to the layer below it. In the generated CSS the references are kept as `var(--token)`, so a theme overrides the semantic layer and everything above it follows.

### Naming rule

Semantic names describe a role, never a value. `color.surface.raised` is correct; `color.gray.800` is a primitive and must not be used by a component, and a semantic token is never named after the color it currently holds (no `color.dark-gray`). A value can change in a theme or in a later version without the name becoming false.

The `agent-state.*` tokens are ids (an icon id and a label id per agent state), not style values.

## Build

From the repository root:

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm --filter @teamcode/badgerds-tokens run build
```

Related scripts of this package: `test` (Vitest), `typecheck`, `manifest` (digest of `dist/`) and `contrast-table` (regenerates [`docs/contrast-table.md`](./docs/contrast-table.md)). `dist/` is generated and ignored by git.

### Outputs

| File | Content |
| --- | --- |
| `dist/tokens.css` | Custom properties. Primitives in `:root`; semantic and component tokens in the theme selector. Comments are never emitted. |
| `dist/tokens.json` | The resolved token tree of the default theme (Style Dictionary `json/nested`). |
| `dist/tokens.d.ts` | Native TypeScript declarations with literal types, one constant per token, for the default theme. |

## Themes

The dark theme is the default. Its scope is `:root, [data-theme="dark"]`, which also sets `color-scheme: dark`. The theme list is a plain array in [`style-dictionary.config.mjs`](./style-dictionary.config.mjs), and the build reads each theme from its own source files.

A light theme is added without reworking the other layers:

1. Add a `semantic.light.json` that overrides only the semantic tokens that differ.
2. Add one entry to the `themes` list: a name, the selector (for example `[data-theme="light"]`), `colorScheme: 'light'` and its files.

A non-default theme emits only its own semantic tokens, plus the component aliases again, inside its own selector. The component tokens are `var()` references, so declaring them per scope makes them follow the theme without a second component file. Primitives are emitted once, in `:root`. `dist/tokens.json` and `dist/tokens.d.ts` describe the default theme only. A test in [`test/build.test.ts`](./test/build.test.ts) exercises a second theme.

## Focus tokens

| Token | Role |
| --- | --- |
| `focus.width` | Ring width (2px). |
| `focus.offset` | Gap between the control and the ring (2px). |
| `focus.ring.on-surface` | Ring on the five surfaces. Uses the accent color. |
| `focus.ring.on-state` | Ring on controls that have a state fill. White. |

Author decision recorded for F1: the on-state ring stays white and is measured against the adjacent surface seen through the 2px gap, not against the state fill. The ring is never inset and never clippable: the gap must always expose the surface behind the control. The accent color is never used for the on-state ring. The contrast of the ring against the state fills is listed in the contrast table as information only; 3:1 against the state fill is not claimed.

## Contrast guarantees

[`src/contrast-pairs.json`](./src/contrast-pairs.json) declares the foreground and background pairs that are asserted, each with a kind (text, ui or focus). The minimums are 4.5 for text, 3 for UI components and 3 for focus indicators. The ratio is the WCAG relative luminance ratio, with alpha composed over the background in sRGB first (see [`src/contrast.ts`](./src/contrast.ts)). A declared pair below its minimum fails the tests, so a change to a token that breaks a pair does not pass.

The generated report is [`docs/contrast-table.md`](./docs/contrast-table.md). Read it as follows:

- Declared pairs: one row per asserted pair, with the resolved foreground and background values, the ratio, the minimum for its kind and the result.
- Negative cases: combinations that are deliberately not declared, kept as evidence of why (for example, white on the accent color is not used for button text).
- Focus ring against the state fills: information only, not asserted. It shows why the on-state ring is judged against the adjacent surface.
- Known gaps: what the table does not cover (below).

The table is generated by `scripts/contrast-table.mjs` from the pair list and `dist/tokens.json`. Do not edit it by hand and do not copy its numbers into other documents; link to it. A token change that moves a ratio regenerates the table in the same change.

## Known gaps

- Placeholder text and disabled text have no token and no declared pair yet. Disabled components are exempt from WCAG 1.4.3 as inactive components, but placeholder text is not exempt and needs its own token and pair before a form component uses it.
- The glyph names in `agent-state.*.icon` are placeholders pending the author confirmation. Distinguishing the agent states without relying on color (WCAG 1.4.1) needs a real glyph mapping and rendered labels. Some state colors are close in luminance, so they must be paired with the icon and the label.
- The criterion for telling the state colors apart under color-vision deficiencies is not part of this package yet.
- Components and their CSS are out of scope here. The package ships tokens only.

## Deprecation policy

This section is policy text of the maintainer, not a statement about past releases. No token is deprecated at the time of writing and no version has been published.

- A token to be removed or renamed is first marked in its source file with `$deprecated`: `true`, or a short single-line string that names the replacement token. The token keeps its value and keeps working.
- The deprecation is announced in a minor version, with a changeset entry that names the token and its replacement. Removal happens in a later minor version, never in the same version as the announcement. While the package is 0.x, a removal is also stated as a breaking change in its changeset.
- Every token change carries a changeset and passes the contrast tests (see [`.changeset/`](../../.changeset/)).
- `$deprecated` is validated like the other metadata (boolean or string, see below). Style Dictionary does not turn it into a warning or into CSS output: it stays in the source, so the changeset and the review are where it is communicated.

## Determinism

The build is meant to give the same bytes everywhere: key order follows the source order, output files use LF line endings with a single trailing newline on every platform, and the CSS carries no comments or timestamps. Tests check that a second run is byte-identical. In CI, the `tokens` job builds on ubuntu-24.04 and windows-2025, computes a manifest of `dist/` (sha256 of each file, sorted by path, LF), and `tokens-compare` fails if the two manifests differ by a single byte or if a leg did not succeed. See [`scripts/manifest.mjs`](./scripts/manifest.mjs) and [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml).

## Validation profile

Before Style Dictionary runs, every source file goes through three gates, and nothing is written unless all pass:

1. A repeated JSON key is rejected ([`scripts/json-duplicates.mjs`](./scripts/json-duplicates.mjs)).
2. The file must validate against the vendored DTCG Format Module 2025.10 JSON Schema ([`schema/format-2025.10.json`](./schema/format-2025.10.json), checked by [`scripts/validate.mjs`](./scripts/validate.mjs)).
3. The project profile ([`scripts/profile.mjs`](./scripts/profile.mjs)), which covers what the schema does not. Among its rules: aliases are written as `{group.token}` and must be the whole string; `$ref` and `$extends` are rejected; `$extensions` must be absent or empty; a missing alias target or a circular alias is rejected naming the token; and the Resolver Module root names are reserved.

Metadata policy: `$description` is a string and `$deprecated` is a boolean or a string. Each text is a single line of at most 400 characters, with no control or separator characters and no `*/`. Names and string values cannot contain a backslash or control characters, because they are written into the TypeScript output.

## Decisions

The delivery architecture and the tokens pipeline follow [ADR-0001](../../docs/adr/0001-delivery-architecture.md). The F1 scope and the accessibility rules are in the [design document](../../docs/superpowers/specs/2026-12-26-badgerds-design.md).
