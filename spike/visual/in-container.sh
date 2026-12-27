#!/bin/sh
# Runs INSIDE the pinned Playwright image (CI job `visual` and update-baseline.mjs), from the repo root.
#   sh spike/visual/in-container.sh verify|update
# The image ships Node 26 and no corepack, so the Node of .nvmrc is fetched from nodejs.org and its
# SHA-256 is checked against the value pinned here (source: https://nodejs.org/dist/v24.18.1/SHASUMS256.txt,
# read 2026-12-27) before anything runs. With OUT_DIR set and mode update, the baseline is copied there.
set -eu

NODE_VERSION=24.18.1
NODE_SHA256=9f5eb6ac21845a66c493c91a253b1da32fd684e89e9b7202d4936982336be4ca

mode="${1:?usage: in-container.sh verify|update}"
case "$mode" in verify | update) ;; *) echo "unknown mode: $mode" >&2; exit 2 ;; esac
[ "$(cat .nvmrc)" = "$NODE_VERSION" ] || { echo ".nvmrc is not $NODE_VERSION" >&2; exit 2; }

archive="node-v${NODE_VERSION}-linux-x64.tar.gz"
dl="$(mktemp -d)"
curl -fsSL -o "$dl/$archive" "https://nodejs.org/dist/v${NODE_VERSION}/${archive}"
echo "${NODE_SHA256}  $dl/$archive" | sha256sum -c -
mkdir -p /opt/node
tar -xzf "$dl/$archive" -C /opt/node --strip-components=1
rm -rf "${dl:?}"
export PATH="/opt/node/bin:$PATH"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
export CI=1
node --version
corepack enable

corepack pnpm install --frozen-lockfile --ignore-scripts

export VISUAL_IN_CONTAINER=1
# VISUAL_VARIANTS (comma list, set by update-baseline.mjs --variants) limits the run to those variants.
variants_arg=""
if [ -n "${VISUAL_VARIANTS:-}" ]; then
  case "$VISUAL_VARIANTS" in *[!a-z,-]*) echo "bad VISUAL_VARIANTS" >&2; exit 2 ;; esac
  variants_arg="--variants $VISUAL_VARIANTS"
fi
if [ "$mode" = update ]; then
  if [ -n "$variants_arg" ]; then
    for v in $(echo "$VISUAL_VARIANTS" | tr ',' ' '); do rm -rf "spike/visual/__screenshots__/${v:?}"; done
  else
    rm -rf spike/visual/__screenshots__
  fi
  # shellcheck disable=SC2086
  node spike/visual/run.mjs --update $variants_arg
  if [ -n "${OUT_DIR:-}" ]; then
    if [ -n "$variants_arg" ]; then
      for v in $(echo "$VISUAL_VARIANTS" | tr ',' ' '); do
        rm -rf "${OUT_DIR:?}/${v:?}"
        cp -R "spike/visual/__screenshots__/$v" "$OUT_DIR"/
      done
    else
      find "${OUT_DIR:?}" -mindepth 1 -delete
      cp -R spike/visual/__screenshots__/. "$OUT_DIR"/
    fi
    echo "baseline copied to $OUT_DIR"
  fi
else
  # shellcheck disable=SC2086
  node spike/visual/run.mjs $variants_arg
fi
