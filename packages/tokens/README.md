# @teamcode/badgerds-tokens

Design tokens for badgerDS, written in the DTCG 2025.10 format and built with Style Dictionary 5.8.1 into CSS custom properties, a JSON tree and TypeScript declarations. It also ships one static stylesheet, `a11y.css`, with focus, reduced-motion and forced-colors support.

Status: pre-alpha. The package is private (`"private": true`, version `0.0.0`) and nothing is published to any registry. Names and values can still change.

## Layers

Tokens live in three layers, one source file each, under [`src/tokens/`](./src/tokens/):

| Layer | File | What it holds |
| --- | --- | --- |
| Primitive | [`primitive.json`](./src/tokens/primitive.json) | Raw values: the color ramps, spacing and stroke scales, font families. No meaning attached. |
| Semantic | [`semantic.json`](./src/tokens/semantic.json) | What a value is for (`color.surface.base`, `color.text.primary`, `color.state.running`, `focus.ring.on-surface`, ...). Aliases to primitives. |
| Component | [`component.json`](./src/tokens/component.json) | What a component uses (`button.primary.background`, `input.border`, `dialog.padding`, ...). Aliases to semantic tokens. |

Each layer refers only to the layer below it, with two exceptions that are in the sources today: the semantic token `focus.ring.on-surface` is an alias to another semantic token (`color.accent.default`), and the semantic layer also holds literal ids that are not aliases (the `agent-state.*` icon and label ids). In the generated CSS the references are kept as `var(--token)`, so a theme overrides the semantic layer and everything above it follows.

### Naming rule

Semantic names describe a role, never a value. `color.surface.raised` is correct; `color.gray.800` is a primitive and must not be used by a component, and a semantic token is never named after the color it currently holds (no `color.dark-gray`). A value can change in a theme or in a later version without the name becoming false.

The `agent-state.*` tokens are ids (an icon id and a label id per agent state), not style values.

## Build

From the repository root:

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm --filter @teamcode/badgerds-tokens run build
```

Related scripts of this package: `test` (Vitest), `typecheck`, `manifest` (digest of `dist/`) and `contrast-table` (regenerates [`docs/contrast-table.md`](./docs/contrast-table.md)). The literal-color lint (see below) runs from the repository root as part of `corepack pnpm lint`. `dist/` is generated and ignored by git.

### Outputs

The build publishes exactly these four files and no other:

| File | Content |
| --- | --- |
| `dist/a11y.css` | Focus, reduced-motion and forced-colors support, see [Accessibility CSS](#accessibility-css). A copy of [`src/css/a11y.css`](./src/css/a11y.css) behind the generated-file header line. |
| `dist/tokens.css` | Custom properties. Primitives in `:root`; the full set of semantic and component tokens in each theme selector. Apart from one fixed header line, no comment is emitted. |
| `dist/tokens.json` | The resolved token tree of the default theme, every value a string. |
| `dist/tokens.d.ts` | TypeScript declarations with literal types, one constant per token, for the default theme. |

The build refuses to run when the output directory already holds any file other than these four names (for example a file from an older layout such as `old-tokens.css`, or an editor leftover): it fails with a message that lists the files and writes nothing. A regular file that has one of the four names is a valid output and is overwritten. A directory-level error (the directory cannot be used, an entry with an output name is not a regular file, an unlisted file is present) names the directory or the files, not a token or a theme. Remove the unlisted files, or build into an empty or new directory.

### Package exports

`package.json` has an `exports` map with exactly these entries: `./build` (the `buildTokens` function), `./dist/a11y.css`, `./dist/tokens.css`, `./dist/tokens.json`, `./dist/tokens.d.ts` and `./package.json`. Any other subpath, including the internal pipeline, the oracle, the test hooks and `src/`, is not resolvable by a consumer (`ERR_PACKAGE_PATH_NOT_EXPORTED`). The `dist` entries exist after a build. The package is private and not published, so the map describes the intended public surface, not a release.

### Build limits

The build fails closed: anything it cannot verify in the sources is rejected. A rule about a token names the token (and the theme); a source file that is not valid JSON, or that repeats a key, is reported with its file name and the parse error or the key, not a token or a theme. Validation and the in-memory output oracle run before the first file is written, so a rejected source writes nothing. The four files are then written one after the other: a later write error, or an unlisted file that appears while the build runs (a sidecar, checked after the last write), can leave output in place and fails the build. The output directory of a failed build must not be reused as it is. The limits are deliberate:

- Supported value types are color (sRGB only), dimension (`px` and `rem`), duration, fontFamily, number, and untyped strings and numbers. Composite types (shadow, gradient, border, typography and the like), colors in a space other than sRGB, and any composite value fail the build as unsupported.
- Themes are limited to the dark default (`:root, [data-theme="dark"]`) and additional themes with the selector `[data-theme="name"]`. Other selectors are rejected. The default theme is a fixed concept: `dark` is the default of this package, and nothing else is supported as the default.
- A non-default theme can only override existing semantic or component tokens. It cannot add a token, override a primitive or name a primitive file of its own.
- Every theme scope redeclares the full set of semantic and component custom properties, resolved against that theme, and the default scope does the same. Primitives are emitted once, in `:root`.
- CSS-wide keywords (`inherit`, `initial`, `unset`, `revert`, `revert-layer`) are not accepted as token values. Each token must give a valid TypeScript identifier for `tokens.d.ts`, and a token named like an `Object.prototype` member (for example `toString`) is rejected.

## Themes

The dark theme is the default. Its scope is `:root, [data-theme="dark"]`, which also sets `color-scheme: dark`. The theme list is the `defaultThemes` array in [`style-dictionary.config.mjs`](./style-dictionary.config.mjs), and the build reads each theme from its own source files.

A light theme is added without reworking the other layers:

1. Add a `semantic.light.json` that overrides only the semantic tokens that differ.
2. Add one entry to `defaultThemes`: a name, the selector (for example `[data-theme="light"]`), `colorScheme: 'light'` and its files.

A non-default theme redeclares the full set of semantic and component tokens inside its own selector, resolved against that theme, so a theme scope nested in another one gets all of its values back. Primitives are emitted once, in `:root`. The component tokens are `var()` references, so they follow the theme without a second component file. `dist/tokens.json` and `dist/tokens.d.ts` describe the default theme only. The limits on themes are listed under [Build limits](#build-limits). No light theme is shipped: [`test/themes.test.ts`](./test/themes.test.ts) and [`test/oracle.test.ts`](./test/oracle.test.ts) exercise a second theme with a fixture.

## Focus tokens

| Token | Role |
| --- | --- |
| `focus.width` | Ring width (2px). |
| `focus.offset` | Gap between the control and the ring (2px). |
| `focus.ring.on-surface` | Ring on the five surfaces. Uses the accent color. |
| `focus.ring.on-state` | Ring on controls that have a state fill. White. |

Author decision recorded for F1: the on-state ring stays white and is measured against the adjacent surface seen through the 2px gap, not against the state fill. The ring is never inset and never clippable: the gap must always expose the surface behind the control. That holds for the supported composition of `a11y.css` (see [Accessibility CSS](#accessibility-css)); outside it there is no guarantee. The accent color is never used for the on-state ring. The contrast of the ring against the state fills is listed in the contrast table as information only; 3:1 against the state fill is not claimed.

## Accessibility CSS

`dist/a11y.css` is static: it contains no color literal, only `var(--token)` references, system colors and the `transparent` keyword (used by `.bds-state-fill`), and it is meant to be loaded after `tokens.css`. Its source is [`src/css/a11y.css`](./src/css/a11y.css), which documents each class. What it provides:

- Focus ring: `.bds-focus` draws an outline on `:focus-visible` with `--focus-width`, `--focus-offset` and `--focus-ring-on-surface`. `.bds-state-fill` (a control filled with a state color, chosen by `data-state`) switches the ring to `--focus-ring-on-state`. The ring is an offset outline, never inset.
- Supported composition: `.bds-focus-room` is a transparent wrapper that reserves `--bds-focus-room` (focus offset plus focus width, 4px) as its own padding on every side of a focusable control, so the ring and its gap fall inside the wrapper's box and the gap shows the surface behind it. The contract is exactly this: the wrapper is the unit that must not be clipped, so an ancestor with `overflow: hidden` must be at least as large as the wrapper; a smaller ancestor clips the ring and nothing in the CSS prevents it. A focusable control outside this composition has no guarantee.
- Reduced motion: under `prefers-reduced-motion: reduce`, transition durations are `0s` and `.bds-spin` has no animation.
- Forced colors: under `forced-colors: active`, the ring is drawn with the `Highlight` system color and control and state-fill boundaries use `ButtonBorder` and `CanvasText`, so none of them depends on a token color.

Tests in [`test/forced-colors.test.ts`](./test/forced-colors.test.ts) check these rules against the packaged CSS in Chromium: the composition on the five surfaces with the six state fills, a clipping host exactly the size of the wrapper, and the detection of a host 2px smaller, of a control without the wrapper and of an inset ring. They are tests of this stylesheet, not of any component: there are no components yet.

## Literal-color lint

Product code takes every color from a token (`var(--token)`) or from a system color. [`lint/no-literal-color.mjs`](./lint/no-literal-color.mjs) reports a color literal (hex, `rgb()`, `hsl()` and the other color functions, a `color-mix()` with a literal, a named color in a color context) in the CSS, TypeScript, TSX and HTML files under `packages/` (the roots are set in [`scripts/lint.mjs`](../../scripts/lint.mjs)), so it also reads source such as [`src/contrast.ts`](./src/contrast.ts), not only stylesheets. It runs as part of `corepack pnpm lint`, which the CI `lint` job runs. The token sources, `dist/`, the lint fixtures and the package tests are exempt, and `spike/` is not scanned.

The findings are best effort: a guard against accidentally hard-coded colors in a single-maintainer project, not proof that no literal color exists, and not a defence against deliberate obfuscation. Its Known limits are listed at the top of the module. Among them: colors built at run time are not seen, stylesheets and style elements are recognized only through same-file bindings, a free-standing `'#add'` string or a bare named-color string is not read, and, in Lit templates, only an unresolved runtime value bound to an attribute is opaque: a literal in a color-bearing binding (`fill=${'red'}`) or a literal fallback inside a directive (`fill=${ifDefined(x ?? 'red')}`) is reported. There are no components yet, so the lint has only the package's own CSS and TypeScript to read; the F2 phase must run it over the first real components and fix what it misses.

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
- Color-vision deficiencies: the criterion and method are in [ADR-0002](../../docs/adr/0002-token-accessibility-criteria.md) (written in Portuguese) and are checked by [`test/color-blind.test.ts`](./test/color-blind.test.ts). The CIEDE2000 threshold of 10 is a hypothesis without a source. Five state-color pairs (8 of 63 measurements) fall below it under a simulated deficiency, and the colors were not changed. One of the five is accent / account-switched. The author accepted them as documented exceptions on three conditions: each state keeps its own icon and label; the component phase (F2) must prove that this is rendered, with a distinct real glyph silhouette per state, a visible label, and verification under simulated protanopia, deuteranopia and tritanopia; and the glyph names are still placeholders pending the author confirmation.
- Components and their CSS are out of scope here. The package ships tokens and the `a11y.css` stylesheet, no component code.

## Deprecation policy

This section is policy text of the maintainer, not a statement about past releases. No token is deprecated at the time of writing and no version has been published.

- A token to be removed or renamed is first marked in its source file with `$deprecated`: `true`, or a short single-line string that names the replacement token. The token keeps its value and keeps working.
- The deprecation is announced in a minor version, with a changeset file that names the token and its replacement. Removal happens in a later minor version, never in the same version as the announcement. While the package is 0.x, a removal is also stated as a breaking change in its changeset.
- Every token change carries a changeset file and passes the contrast tests. The files in [`.changeset/`](../../.changeset/) are the record of intent. `scripts/check-changesets.mjs` (CI job `changesets`, plain Node, no install) checks them against a strict line grammar, the workspace package names and the config, not whether a change has a changeset. No versioning or publishing tool is installed: that tooling will be chosen and reviewed in the release phase (F5).
- `$deprecated` is validated like the other metadata (boolean or string, see below). Style Dictionary does not turn it into a warning or into CSS output: it stays in the source, so the changeset and the review are where it is communicated.

## Determinism

The build is meant to give the same bytes everywhere: key order follows the source order, output files use LF line endings with a single trailing newline on every platform, and `tokens.css` carries no timestamps and its only comment is the fixed header line (`a11y.css` keeps the comments of its source file). Tests check that a second run is byte-identical. In CI, the `tokens` job builds on ubuntu-24.04 and windows-2025, computes a manifest of `dist/` (sha256 of each file, sorted by path, LF), and `tokens-compare` fails if the two manifests differ by a single byte or if a leg did not succeed. See [`scripts/manifest.mjs`](./scripts/manifest.mjs) and [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml).

## Validation profile

Before Style Dictionary runs, every source file goes through three gates, and nothing is written unless all pass:

1. A repeated JSON key is rejected ([`scripts/json-duplicates.mjs`](./scripts/json-duplicates.mjs)).
2. The file must validate against the vendored DTCG Format Module 2025.10 JSON Schema ([`schema/format-2025.10.json`](./schema/format-2025.10.json), checked by [`scripts/validate.mjs`](./scripts/validate.mjs)).
3. The project profile ([`scripts/profile.mjs`](./scripts/profile.mjs)), which covers what the schema does not. Among its rules: aliases are written as `{group.token}` and must be the whole string; `$ref` and `$extends` are rejected; `$extensions` must be absent or empty; a missing alias target or a circular alias is rejected naming the token; and the Resolver Module root names are reserved.

After formatting, an output oracle ([`scripts/oracle.mjs`](./scripts/oracle.mjs)) recomputes the exact text of all four files with a resolver that does not use Style Dictionary (for `a11y.css`, from its source file) and compares them line by line; any difference, an extra or a missing file, fails the build before anything is written.

Metadata policy: `$description` is a string and `$deprecated` is a boolean or a string. Each text is a single line of at most 400 characters, with no control or separator characters and no `*/`. Names and string values cannot contain a backslash or control characters, because they are written into the TypeScript output.

## Decisions

The delivery architecture and the tokens pipeline follow [ADR-0001](../../docs/adr/0001-delivery-architecture.md). The color-vision criterion and the accepted exceptions are in [ADR-0002](../../docs/adr/0002-token-accessibility-criteria.md). The F1 scope and the accessibility rules are in the [design document](../../docs/superpowers/specs/2026-12-26-badgerds-design.md).
