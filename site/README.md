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

The digest is the sha256 of the manifest produced by `site/scripts/dist-manifest.mjs` (Node
built-ins only): one line per file, `<sha256 hex>  <relative posix path>` (two spaces), sorted by
code unit, LF line endings. It does not depend on the OS, the locale or any `sha256sum` flavor;
do not compute it with other tools, because their output format can differ. From the repository
root:

```sh
node site/scripts/dist-manifest.mjs site/.vitepress/dist
```

The command prints the digest (add `--out <file>` to also write the manifest). The workflow runs
the same script in the build, verify and deploy jobs.

The script accepts only regular, non-hidden files and directories and fails on dotfiles,
dot-directories, symlinks, hardlinked files and special files. This restriction is what makes the
verified set equal the set that the Pages packager includes.

Fonts: the site uses the Inter font files bundled by the default theme and a system monospace
stack; it ships no other font.
