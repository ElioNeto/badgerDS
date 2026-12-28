# @teamcode/badgerds-contract

Private test-support package: the framework-neutral contract of each component, the scenario harness, the parity runner, the DOM helpers the adapters share and the visual snapshot runner. It is never published and no component package depends on it at run time.

## Adding a component

The icon (`src/components/icon.contract.ts`) is the reference; copy its layout.

1. **Contract.** Write `src/components/<name>.contract.ts` exporting `contract: ComponentContract`: props, events, every visual and accessibility state, the keyboard map with its APG pattern, and neutral scenarios. Each scenario lists the states it reaches, and every state needs at least one scenario. `test/contract.test.ts` validates every contract file (`validateContract`); run `corepack pnpm exec vitest run packages/contract` from the root.
2. **Tests first.** In `packages/react/test/` and `packages/angular/test/`, register the component at the end of `adapter.ts` (`new ReactAdapter(Component, contract, { parts })` and `new AngularAdapter(BdsComponent, contract, { parts })`, with a CSS selector per part). Then add `<name>.browser.ts`, a copy of `icon.browser.ts` in both packages that differs only in the import block: every scenario through `runScenario`, axe in every scenario, the keyboard map and `.bds-focus-room`, plus what is specific to the component. Run `corepack pnpm --dir packages/react run test:browser` and the same for Angular, and see them fail because the component does not exist.
3. **Implementation.** React in `packages/react/src/<name>/` (`<Name>.tsx`, `<name>.css`, `index.ts`), Angular in `packages/angular/src/<name>/` (`<name>.component.ts`, standalone, selector `bds-<name>`, signal inputs). Re-export both from the package `src/index.ts`. Styles use tokens only (the literal-color lint fails otherwise); a stylesheet shared by both packages is kept identical and loaded globally in Angular (`ViewEncapsulation.None`). Every visible or announced text comes from a prop.
4. **Parity.** Add `test/<name>.parity.browser.ts` here, a copy of `icon.parity.browser.ts`: `runParity(contract, { react, angular })` must return `[]`. An idiomatic difference passes only as a `divergences` entry with a reason that names where it is documented; one that stops happening fails as stale. Run `corepack pnpm --dir packages/contract run test:browser`.
5. **Stories.** Add `packages/stories/src/<name>.stories.tsx` with one story per contract state, the React component next to the Angular one through `AngularComponent` (`src/angular.tsx`). `corepack pnpm run stories:build` builds the packages and the static Storybook.
6. **Visual snapshot.** Add `visual/tests/<name>.visual.ts` in both packages (mounted through the adapter). With Docker running, `corepack pnpm --dir packages/react run visual:update` writes the Linux baseline in the pinned image and `visual` compares against it; the same for Angular. Commit the PNGs under `visual/__screenshots__/`.

Before asking for review, from the root: `corepack pnpm install --frozen-lockfile`, `lint`, `typecheck` (builds the packages), `test` (runs the three browser suites) and `licenses`.
