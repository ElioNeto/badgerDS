# Security

Supply-chain security is a first-class goal. The repository is private until an explicit opening
gate is cleared. This page separates what is in place today from what is planned.

## In place today

- **Local pre-push hooks.** Before a push, a hook checks commit identity (only the maintainer's
  noreply identity is accepted as author), runs gitleaks for secrets, and runs a terms scan against
  a list that is kept outside the repository.
- **Lockfile.** The lockfile is versioned and installs use `--frozen-lockfile`. Dependency build
  scripts are disabled unless explicitly listed.
- **License allowlist.** A script checks installed dependencies against a permissive license
  allowlist, and the documentation build runs it over the site's dependencies.
- **Dependency audit job.** The audit job exists in the CI configuration; remote enforcement
  follows the bootstrap described below.
- **Local tests.** The repository's own scripts and hooks have automated tests.
- **Actions pinned by SHA.** Workflows pin actions by commit SHA and default to `contents: read`.

## Planned

- **Remote enforcement.** The CI and terms workflows exist in the repository, but the bootstrap
  of their trusted base and the required checks on the protected branch are not finished yet.
- **Release-time audit.** Dependency audits and an SBOM at release.
- **Accessibility checks in CI.** Automated axe-core checks.
- **Scanning of the published artifact.** The terms scan on the exact artifacts to be published,
  tied to their digests.
- **Provenance at release.** Publication only from a protected GitHub Actions workflow, with
  trusted publishing, provenance and no long-lived token (phase F5). Nothing has been released.
- **Opening gate.** The repository becomes public only after the history, all refs and the built
  artifacts have been scanned, and the other conditions of the gate are met.

## Documentation publishing

The workflow that builds this site is guarded and publishing is off. On every change it only
builds the site and checks its dependency licenses. The deploy job runs only on a manual trigger
from `main`, only when the repository variable `PAGES_DEPLOY_ENABLED` is exactly `true`, and only
when the digest supplied by the maintainer equals the digest recomputed from the stored artifact,
checked in an unprivileged job and again right before deployment.

## Reporting a vulnerability

Report vulnerabilities privately, as described in `SECURITY.md`. Do not open a public issue.
