# Security

Supply-chain security is a first-class goal. The repository is private until an explicit opening
gate is cleared.

## Controls in place or planned

- **Identity guard.** Commit authorship is checked locally by a hook and in CI against the real
  commit objects. Only the maintainer's noreply identity is accepted as author.
- **Terms scan.** A scan against a list that is kept outside the repository runs locally before
  every push, in CI before merge, and again on the exact artifacts to be published.
- **Secret scanning.** gitleaks runs in the local hook and in CI.
- **Lockfile and audit.** The lockfile is versioned, installs use `--frozen-lockfile`, dependency
  build scripts are disabled unless explicitly listed, and dependencies are audited and checked
  against a permissive license allowlist.
- **Provenance at release.** Publication happens only from a protected GitHub Actions workflow,
  with trusted publishing and provenance, and no long-lived token. This is planned for phase F5;
  nothing has been released.
- **Private until the gate.** The repository becomes public only after the history, all refs and
  the built artifacts have been scanned, and the other conditions of the opening gate are met.
- **Actions pinned by SHA.** Workflows use minimal permissions, `contents: read` by default.

## Documentation publishing

The workflow that builds this site is guarded. It builds and checks on every change, but the deploy
job is off by default: it runs only on a manual trigger from `main`, only when the repository
variable `PAGES_DEPLOY_ENABLED` is set to `true`, and only when the artifact digest supplied by the
maintainer equals the digest computed by the build.

## Reporting a vulnerability

Report vulnerabilities privately, as described in `SECURITY.md`. Do not open a public issue.
