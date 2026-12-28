# badgerDS

A dark-first design system for React and Angular, built for agent-orchestration interfaces.

[Leia em português](README.pt-BR.md)

Documentation site: <https://elioneto.github.io/badgerDS/>. Component examples, React and Angular
side by side: <https://elioneto.github.io/badgerDS/storybook/>.

## Status

Pre-alpha. The repository is under construction: phase F0 (delivery decision) and phase F1
(tokens) are in progress. Nothing is published to npm yet. The planned package name is
`@teamcode/badgerds`. There is no release schedule.

## Goals

- One set of tokens and components with a single look, dark first, usable in React and in Angular.
- Components for agent-orchestration tools: session list, transcript, account chip, approval card,
  diff, live terminal, kanban and agent state indicator.
- Accessibility with a WCAG 2.2 AA target, checked by automated tests and by manual passes with
  screen readers.
- Supply-chain security as a first-class goal: locked dependencies, audits, license checks and
  verifiable provenance at release.

How React and Angular are delivered (shared Web Components with wrappers, or two native
libraries) is being decided by measurement in phase F0.

## Planned packages

These are planned, not published, and may change with the phase F0 decision:

- `tokens`: design tokens (DTCG format, built with Style Dictionary).
- `core`: shared component implementation, only if the Web Components approach is chosen.
- `react`: React components.
- `angular`: Angular components.
- `docs`: Storybook and guides.

## Principles

- **Accessibility.** The state of an agent is never conveyed by color alone. Visible focus,
  keyboard operation, minimum target size and alternatives to dragging are requirements, not
  extras.
- **Tokens.** Tokens are the only source of color, typography and spacing. Token names are
  semantic, never based on the value. A contrast helper (WCAG ratio with alpha compositing) and
  its tests exist today; per-pair validation of the published tokens is planned.
- **Security.** Content received by components (transcripts, diffs, terminal output) is treated
  as data, not markup. In place today: lockfile with frozen installs, license check, local hooks
  for commit identity, secret scanning (gitleaks) and the forbidden-terms scan, and local tests
  including a contrast helper. Planned, not active yet: a release workflow with provenance, remote
  CI enforcement after the bootstrap, contrast validation of published tokens, and publication.

## Development

Requirements: the Node version in `.nvmrc`, and gitleaks on your PATH (the hook tests and the
pre-push hook call it; the CI pins 8.30.1). pnpm is not assumed to be on your PATH; run it
through Corepack.

```sh
corepack pnpm install --frozen-lockfile
node scripts/install-hooks.mjs
corepack pnpm test
corepack pnpm typecheck
corepack pnpm lint
```

See [CONTRIBUTING.md](CONTRIBUTING.md) before opening an issue or a pull request.

## Documentation

- Design: [docs/superpowers/specs/2026-12-26-badgerds-design.md](docs/superpowers/specs/2026-12-26-badgerds-design.md)
- Architecture decision records: [docs/adr/](docs/adr/)

The design document and the ADRs are currently written in Portuguese.

A documentation site (VitePress) is in `site/`. Its planned address is
`https://elioneto.github.io/badgerDS/` (not published yet; publishing is off until the repository
is opened).

## Security

Report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md). Do not open a
public issue for a vulnerability.

## License

[MIT](LICENSE)
