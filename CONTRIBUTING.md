# Contributing

badgerDS is pre-alpha and maintained by one person. Thank you for your interest.

## Pull requests from forks are not accepted

In the initial phase the project does not merge pull requests from forks. The author of every
commit is always the maintainer's GitHub noreply identity, and hooks and the CI enforce this. An
outside contribution therefore becomes a suggestion in an issue, and the maintainer reimplements
it in a commit of their own.

What helps most:

- Bug reports, using the bug report form.
- Feature requests that describe the problem first, using the feature request form.
- Accessibility findings, with the assistive technology and browser used.

Do not include personal data, credentials or private code in issues. Report vulnerabilities
privately, as described in [SECURITY.md](SECURITY.md).

If this policy changes, the attribution policy and the identity rule are reviewed before the first
fork pull request is accepted.

## Working on the repository (maintainer)

Commit identity: both author and committer must be the maintainer's noreply identity, with the
exceptions defined in the design document (GitHub merge identity and the restricted release
workflow). Do not add co-author trailers or tool signatures to commits.

pnpm is not assumed to be on PATH. Run it through Corepack:

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm test
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm licenses
```

Install the local git hooks once after cloning:

```sh
node scripts/install-hooks.mjs
```

Never skip the hooks with `--no-verify`. The hooks validate the effective commit identity, scan
for secrets and run the forbidden-terms scan before a push.

Keep files free of personal data, local absolute paths and references to third parties. Use
relative paths.

## Design and decisions

- Design: [docs/superpowers/specs/2026-12-26-badgerds-design.md](docs/superpowers/specs/2026-12-26-badgerds-design.md)
- Architecture decision records: [docs/adr/](docs/adr/)

Decisions are recorded as ADRs. Changes to tokens carry the contrast test result.

## Conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md).
