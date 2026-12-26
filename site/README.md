# badgerDS documentation site

VitePress project. It is outside the root pnpm workspace: `site/pnpm-workspace.yaml` makes this
directory its own pnpm root, with its own `pnpm-lock.yaml`. Dependency build scripts are disabled
(`allowBuilds` lists `esbuild: false`).

From the repository root:

```sh
cd site
corepack pnpm install --frozen-lockfile
corepack pnpm run build
cd ..
```

Output: `site/.vitepress/dist` (ignored by git). Base path: `/badgerDS/`. The site is not published;
see `.github/workflows/docs.yml` for the guarded deploy.

## Pinned versions

Source: the npm registry (`npm view <package> version`), consulted on 2026-12-26.

| Package | Version | Note |
| --- | --- | --- |
| `vitepress` | 1.6.4 | `latest` dist-tag; the `next` tag is a 2.0 alpha and is not used |

The transitive versions are fixed by `site/pnpm-lock.yaml`. Licenses are checked from the
repository root (after the install above) with:

```sh
node scripts/check-licenses.mjs --dir site
```

GitHub Actions used by the workflow are pinned by commit SHA, resolved on 2026-12-26 from the
release tags in the official repositories: `actions/checkout` v7.0.1, `actions/setup-node` v7.2.0,
`actions/upload-artifact` v7.0.2, `actions/download-artifact` v8.0.2,
`actions/upload-pages-artifact` v5.0.1 and `actions/deploy-pages` v5.0.1.

## Artifact digest

The digest is the sha256 of the sorted per-file manifest of `site/.vitepress/dist` (lines
`<sha256>  <relative path>`, sorted with `LC_ALL=C`), so it does not depend on how files are packed.
To compute it locally, from the repository root:

```sh
cd site/.vitepress
find dist -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum | sha256sum
cd ../..
```

Fonts: the site uses the Inter font files bundled by the default theme and a system monospace
stack; it ships no other font.
