# Security policy

## Supported versions

None yet. The project is pre-alpha and nothing has been published to npm.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub private vulnerability reporting: open the
Security tab of this repository and choose "Report a vulnerability". Do not open a public issue,
pull request or discussion for a vulnerability.

Include what you found, how to reproduce it, and the affected files or versions. This is a
best-effort project maintained by one person; there is no guaranteed response time.

## Supply-chain controls

At a high level, the project uses:

- a versioned lockfile and frozen installs;
- dependency audits and license checks;
- secret scanning in hooks and in the CI;
- pinned workflow actions and least-privilege workflow permissions;
- npm publication only from a protected workflow, with verifiable provenance, and no long-lived
  publishing token.

Some of these controls are still being put in place during the early phases.
