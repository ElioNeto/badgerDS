# Security policy

## Supported versions

None yet. The project is pre-alpha and nothing has been published to npm.

## Reporting a vulnerability

The repository is currently private and pre-alpha, and no public reporting channel exists yet.
When the repository is opened, the owner enables GitHub private vulnerability reporting (the
"Report a vulnerability" option in the Security tab). Do not use it before it is enabled. Until
then, contact the repository owner through the owner's GitHub profile page. Do not open a public
issue, pull request or discussion for a vulnerability.

Include what you found, how to reproduce it, and the affected files or versions. This is a
best-effort project maintained by one person; there is no guaranteed response time.

## Supply-chain controls

In place today:

- a versioned lockfile and frozen installs;
- license check of dependencies;
- local hooks for commit identity, secret scanning (gitleaks) and the forbidden-terms scan on
  push;
- local tests, including the contrast helper and its tests.

Planned, not active yet:

- a release workflow that publishes to npm only from a protected workflow, with verifiable
  provenance and no long-lived publishing token;
- remote CI enforcement of identity and scans, after the bootstrap recorded in
  [ADR 0001](docs/adr/0001-delivery-architecture.md);
- contrast validation of published tokens;
- dependency audits and an SBOM at release;
- publication to npm.
