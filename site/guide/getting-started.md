# Getting started

## Status

badgerDS is pre-alpha. The repository is private and under construction: phase F0 (delivery
decision) and phase F1 (tokens) are in progress. Nothing is published to npm, and there is no
release schedule. This page describes how the repository is developed today, not how to install
a package, because no package is published yet. A private tokens package manifest
(`packages/tokens`) exists in the repository; it is not published.

The planned package name is `@teamcode/badgerds`. It may change.

## Planned packages

These are planned and may change with the phase F0 decision:

- `tokens`: design tokens in the DTCG format, built with Style Dictionary.
- `core`: shared component implementation, only if the Web Components approach is chosen.
- `react`: React components.
- `angular`: Angular components.
- `docs`: Storybook and guides.

The component examples, with React and Angular side by side, are in the
[Storybook](../storybook/){target="_self"}.

## Developing in the repository

Requirements: the Node version pinned in `.nvmrc`. pnpm is not assumed to be on your PATH, so run
it through Corepack.

```sh
corepack pnpm install --frozen-lockfile
node scripts/install-hooks.mjs
corepack pnpm test
corepack pnpm typecheck
corepack pnpm lint
```

## Building this site

The site is a separate VitePress project in `site/`, outside the root workspace, with its own
lockfile.

```sh
cd site
corepack pnpm install --frozen-lockfile
corepack pnpm run build
```

The output is written to `site/.vitepress/dist`.

## Contributing

Read `CONTRIBUTING.md` in the repository before opening an issue or a pull request. Vulnerabilities
are reported privately, as described in `SECURITY.md`.
