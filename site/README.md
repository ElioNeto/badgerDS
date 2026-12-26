# badgerDS documentation site

VitePress project. It is outside the root pnpm workspace: `site/pnpm-workspace.yaml` makes this
directory its own pnpm root, with its own `pnpm-lock.yaml`. Dependency build scripts are disabled
(`allowBuilds` lists `esbuild: false`).

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm run build
```

Output: `.vitepress/dist` (ignored by git). Base path: `/badgerDS/`. The site is not published;
see `.github/workflows/docs.yml` for the guarded deploy.

## Pinned versions

Source: the npm registry (`npm view <package> version`), consulted on 2026-12-26.

| Package | Version | Note |
| --- | --- | --- |
| `vitepress` | 1.6.4 | `latest` dist-tag; the `next` tag is a 2.0 alpha and is not used |

The transitive versions are fixed by `pnpm-lock.yaml`. Licenses are checked with
`node scripts/check-licenses.mjs --dir site` against `.license-allowlist.json`.

GitHub Actions used by the workflow are pinned by commit SHA, resolved on 2026-12-26 from the
release tags in the official repositories: `actions/checkout` v7.0.1, `actions/setup-node` v7.2.0,
`actions/upload-pages-artifact` v5.0.1 and `actions/deploy-pages` v5.0.1.
