#!/usr/bin/env bash
# Deploy a released version to the hosted instance (the Mac mini). Pulls images; never builds.
#
#   pnpm hosted:deploy 0.1.0      # deploy (deploy/hosted/deploy.sh 0.1.0)
#   pnpm hosted:rollback          # redeploy the previously verified version (deploy.sh --rollback)
#
# Steps: resolve the tag's commit → pull → migrate (before new code takes traffic) → start → verify
# every component's /health reports status ok and that commit. Any failure exits non-zero, and the
# version is not recorded as deployed. Release procedure: docs/system-docs/operations/release-strategy.md.
set -euo pipefail

cd "$(dirname "$0")/../.."
HOSTED=deploy/hosted
ENV_FILE="$HOSTED/.env"

fail() { echo "deploy: FAIL: $*" >&2; exit 1; }
field() { sed -nE "s/.*\"$1\": *\"([^\"]*)\".*/\1/p" | head -1; }

VERSION="${1:?usage: deploy.sh <version, e.g. 0.1.0> | --rollback}"
if [[ "$VERSION" == --rollback ]]; then
  [[ -s "$HOSTED/.deployed.previous" ]] || fail "no previous verified version recorded in $HOSTED/.deployed.previous"
  VERSION=$(cat "$HOSTED/.deployed.previous")
  echo "deploy: rolling back to $VERSION"
fi
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "version must look like 1.2.3 (no leading v)"
[[ -f "$ENV_FILE" ]] || fail "missing $ENV_FILE (copy $HOSTED/.env.example)"

# The commit the tag points at, from the repo itself: independent of what the images claim.
SHA=$(git ls-remote origin "refs/tags/v$VERSION^{}" | cut -f1)
[[ -n "$SHA" ]] || SHA=$(git ls-remote origin "refs/tags/v$VERSION" | cut -f1)
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || fail "tag v$VERSION not found on origin"
echo "deploy: v$VERSION is $SHA"

PORT=$(sed -nE 's/^STREUSEL_PORT=([0-9]+).*/\1/p' "$ENV_FILE")
PORT="${PORT:-8080}"
export STREUSEL_TAG="$VERSION"
COMPOSE="docker compose --env-file $ENV_FILE -f docker-compose.yml"

# Each step checks its own failure: `set -e` does not apply inside a `{ …; } || …` group.
ROLLBACK_HINT="the previous version may still be partly running; roll back with deploy.sh <previous>"
# shellcheck disable=SC2086
$COMPOSE pull --quiet || fail "image pull failed (is v$VERSION published to GHCR, and is docker logged in?)"
# shellcheck disable=SC2086
$COMPOSE up -d --wait --no-build postgres || fail "postgres did not become healthy"
echo "deploy: running migrations"
# shellcheck disable=SC2086
$COMPOSE run --rm --no-deps migrate || fail "migrations failed; nothing was restarted"
echo "deploy: starting v$VERSION"
# shellcheck disable=SC2086
$COMPOSE up -d --wait --no-build --remove-orphans || fail "services did not become healthy; $ROLLBACK_HINT"

check() { # name, body
  local status release
  status=$(echo "$2" | field status)
  release=$(echo "$2" | field release)
  [[ "$status" == ok ]] || fail "$1 status=${status:-<none>}"
  [[ "$release" == "$SHA" ]] || fail "$1 reports release ${release:-<none>}, expected $SHA"
  echo "deploy: $1 ok at $SHA"
}

check web "$(curl -fsS "http://127.0.0.1:$PORT/health" || true)"
check api "$(curl -fsS "http://127.0.0.1:$PORT/api/health" || true)"
# shellcheck disable=SC2086
check worker "$($COMPOSE exec -T worker python -m streusel_convert health || true)"

if [[ -f "$HOSTED/.deployed" && "$(cat "$HOSTED/.deployed")" != "$VERSION" ]]; then
  cp "$HOSTED/.deployed" "$HOSTED/.deployed.previous"
fi
echo "$VERSION" > "$HOSTED/.deployed"
echo "deploy: v$VERSION live and verified"
