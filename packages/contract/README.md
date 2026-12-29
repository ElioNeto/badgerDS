# @teamcode/badgerds-contract

Private test-support package: the framework-neutral contract of each component, the scenario harness, the parity runner, the DOM helpers the adapters share and the visual snapshot runner. It is never published and no component package depends on it at run time.

## Adding a component

The icon (`src/components/icon.contract.ts`) is the reference; copy its layout.

1. **Contract.** Write `src/components/<name>.contract.ts` exporting `contract: ComponentContract`: props, events, every visual and accessibility state, the keyboard map with its APG pattern, and neutral scenarios. Each scenario lists the states it reaches, and every state needs at least one scenario. `test/contract.test.ts` validates every contract file (`validateContract`); run `corepack pnpm exec vitest run packages/contract` from the root.
2. **Tests first.** In `packages/react/test/` and `packages/angular/test/`, register the component at the end of `adapter.ts` (`new ReactAdapter(Component, contract, { parts })` and `new AngularAdapter(BdsComponent, contract, { parts })`, with a CSS selector per part). Then add `<name>.browser.ts`, a copy of `icon.browser.ts` in both packages that differs only in the import block: every scenario through `runScenario`, axe in every scenario, the keyboard map and `.bds-focus-room`, plus what is specific to the component. Run `corepack pnpm --dir packages/react run test:browser` and the same for Angular, and see them fail because the component does not exist. A new runtime dependency of the component or its tests goes into `optimizeDeps.include` of every browser config that loads it (`test/vitest.config.ts` and `visual/vitest.config.ts` of the package, and `test/vitest.config.ts` here); otherwise Vite discovers it mid-run, reloads the page and the run fails.
3. **Implementation.** React in `packages/react/src/<name>/` (`<Name>.tsx`, `<name>.css`, `index.ts`), Angular in `packages/angular/src/<name>/` (`<name>.component.ts`, standalone, selector `bds-<name>`, signal inputs). Re-export both from the package `src/index.ts`. Styles use tokens only (the literal-color lint fails otherwise); a stylesheet shared by both packages is kept identical and loaded globally in Angular (`ViewEncapsulation.None`). Every visible or announced text comes from a prop.
4. **Parity.** Add `test/<name>.parity.browser.ts` here, a copy of `icon.parity.browser.ts`: `runParity(contract, { react, angular })` must return `[]`. The observation compares every `role`, `tabindex` and `aria-*` attribute on each part and on any other element of the component, expected by a scenario or not. Whatever the observation cannot see and the two packages keep as copies (a shared stylesheet, glyph or other data) gets a source-equality check in the same file, as `icon.parity.browser.ts` does for `glyphs.ts` and `icon.css`. An idiomatic difference passes only as a `divergences` entry with a reason that names where it is documented; one that stops happening fails as stale. Run `corepack pnpm --dir packages/contract run test:browser`.
5. **Stories.** Add `packages/stories/src/<name>.stories.tsx` with one story per contract state, the React component next to the Angular one through `AngularComponent` (`src/angular.tsx`). `corepack pnpm run stories:build` builds the packages and the static Storybook.
6. **Visual snapshot.** Add `visual/tests/<name>.visual.ts` in both packages (mounted through the adapter). With Docker running, `corepack pnpm --dir packages/react run visual:update` writes the Linux baseline in the pinned image and `visual` compares against it; the same for Angular. Commit the PNGs under `visual/__screenshots__/`.

## Tables

Table renders native table elements and preserves the supplied row order. The
consumer applies sorting and updates `sort` after receiving `sortChange`; a
header activation requests ascending order for a new column and toggles an
ascending column to descending. Column keys and row IDs must be unique. The
scroll region has an accessible name from the caption, becomes keyboard-focusable
when it overflows, and uses inline-size container queries to keep long sortable
headings and their focus ring visible.

## Timed notifications

ToastRegion is persistent by default. If the consumer enables `autoDismiss`, the
`--toast-min-duration` token sets a minimum of five seconds; longer durations are
allowed and `durationMs: null` makes an individual toast persistent. Focus or
pointer hover pauses dismissal, and leaving restarts the full interval. The
consumer owns the toast list and handles the dismissal event. The live region
must remain mounted while notifications are added. Applications must provide a
persistent alternative for information or actions that need more time; the
timeout alone does not establish WCAG 2.2.1 conformance.

## Form controls

A component that holds a form value follows the steps above and adds the form scenarios below. The checkbox is the reference (`checkbox.contract.ts`, `Checkbox.tsx`, `checkbox.component.ts`). The switch also represents a boolean. The radio group represents the selected option’s string value, or `null` when no option is selected.

**Contract.** Besides `scenarios`, the contract has `formScenarios` that cover the value, validation (`required`), submit, reset, disabled and touched. In a form scenario the value prop (`checked`, `value`) is the initial value of the form and `disabled` disables the form control; the steps may include `submit` and `reset`, and the expectation may include `form`: `touched`, `valid` and `submitted`, the native form data at the last submit. Because `submitted` is read from the native `<form>`, the control always renders a native element with `name`, in both packages.

**React.** The value prop is controlled (`checked` with `onChanged`) or uncontrolled (`defaultChecked`): an uncontrolled value lives in the DOM, not in React state, so the native form reset restores it with no code. The control forwards `onBlur` (a group calls it only when focus leaves the group), which is what a form library reads as touched, and validates with native attributes (`required`). In `test/adapter.ts` the plain adapter gets `model: { prop, event }`, so the scenario owner keeps the value as a parent with state would, and the form adapter is `new ReactFormAdapter(Component, contract, { parts, value, model: { prop, defaultProp, event } }, mode)` from `test/forms.ts`.

**Angular.** In a plain HTML form, the component input supplies the reset default and the browser keeps the user’s selection. If the same checked radio changes its value, `FormData` contains the new value and the radio stays checked. Changing the group’s `value` input explicitly updates the selection. A native reset restores the default without emitting `changed`.

With `formControlName`, `formControl` or `ngModel`, the component provides `NG_VALUE_ACCESSOR` and `NG_VALIDATORS`. The first `writeValue` supplies the form model. A radio checks whether its current option value matches that model whenever either value changes. If the selected value disappears and an enabled radio remains, a required group becomes invalid. User changes call `onChange` and emit `changed`. Blur calls `onTouched` when focus leaves the control or the whole group. The native disabled state combines the component input with `setDisabledState`.

The Angular form adapter in `test/forms.ts` mounts a reactive or template-driven form. Template-driven scenarios that restore an initial value use `resetForm({ [name]: initial })`, since a bare reset sets the control to null. Keep `@angular/forms` in `optimizeDeps.include` for browser configs that load these controls.

**Tests.** `<name>.browser.ts` runs every form scenario through each binding in `formModes` of the package (`controlled`, `uncontrolled`; `reactive`, `template`) and axe in a form. What only one framework does goes into `test/forms.browser.ts` of the package: in React the controlled undo, the uncontrolled reset, native validity and `onBlur`; in Angular `dirty` and `touched` cleared by `reset()`, the disabled control left out of `form.value` (with another enabled control: a group whose controls are all disabled reports them all), no `changed` for a written value, the `required` error and `ngModel`. The parity file adds a second `runParity` over the four form adapters with `{ scenarios: contract.formScenarios }`. A control drawn with `appearance: none` needs the tokens imported in the parity file, or it has no size and the pointer cannot reach it.

Before asking for review, from the root: `corepack pnpm install --frozen-lockfile`, `lint`, `typecheck` (builds the packages), `test` (runs the three browser suites) and `licenses`.
