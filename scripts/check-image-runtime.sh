#!/usr/bin/env bash
# Test the compiled server with the Node and SQLite binaries in the release image.
set -euo pipefail
cd "$(dirname "$0")/.."
image=${1:?Pass the local image tag or ID}
expected=$(sed -nE 's/^FROM node:([0-9.]+)-alpine@sha256:[0-9a-f]{64} AS runtime$/\1/p' Dockerfile)
test -n "$expected"
image=$(docker image inspect --format '{{.Id}}' "$image")
stage=$(mktemp -d)
trap 'rm -rf -- "$stage"' EXIT
mkdir "$stage/tests"
cp package.json package-lock.json vitest.config.ts "$stage/"
cp tests/{helpers.ts,gaps-crm-inbox.test.ts,mcp-sweep.test.ts} "$stage/tests/"

# Install test tools outside /app. Never mount the checkout, secrets or live data.
run=(docker run --rm --user "$(id -u):$(id -g)" --tmpfs /data --env HOME=/tmp
     --volume "$stage:/verify" --workdir /verify)
"${run[@]}" "$image" npm ci --include=dev --ignore-scripts --no-audit --no-fund
"${run[@]}" --network none --env EXPECT_NODE="$expected" --env NODE_ENV=test "$image" sh -eu -c '
  node -e "console.log(process.version, \"SQLite\", process.versions.sqlite);
           require(\"node:assert/strict\").equal(process.versions.node, process.env.EXPECT_NODE)"
  ln -s /app/dist-server/server server
  node node_modules/vitest/vitest.mjs run --maxWorkers=1 tests/gaps-crm-inbox.test.ts tests/mcp-sweep.test.ts
'
