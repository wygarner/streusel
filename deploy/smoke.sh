#!/usr/bin/env bash
# End-to-end smoke test against a running stack: health, then a synthesized-audio conversion.
#
#   pnpm smoke                     # http://127.0.0.1:8080
#   pnpm smoke <base-url>
#
# Run from the repo root. Uses the stack's own worker image for ffmpeg, so it needs only bash, curl and
# docker. COMPOSE overrides the compose command (deploy.sh passes its --env-file). Sends
# x-operator-token when OPERATOR_TOKEN is set. Prints job ID, status and timings only.
set -euo pipefail

BASE="${1:-http://127.0.0.1:8080}"
COMPOSE="${COMPOSE:-docker compose}"
TIMEOUT_SEC="${SMOKE_TIMEOUT_SEC:-600}"

fail() { echo "smoke: FAIL: $*" >&2; exit 1; }
# Reads a top-level string field from flat JSON (health and job-status bodies).
field() { sed -nE "s/.*\"$1\": *\"([^\"]*)\".*/\1/p" | head -1; }

AUTH=()
if [[ -n "${OPERATOR_TOKEN:-}" ]]; then AUTH=(-H "x-operator-token: ${OPERATOR_TOKEN}"); fi

for path in /health /api/health; do
  status=$(curl -fsS "$BASE$path" | field status) || fail "$path unreachable"
  [[ "$status" == ok ]] || fail "$path status=$status"
  echo "smoke: $path ok"
done

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
AUDIO="$WORK/fixture.wav"

# 20 s of a gated 110 Hz tone (a note every 0.5 s), synthesized, so no real recording is involved.
# shellcheck disable=SC2086
$COMPOSE run --rm --no-deps -T --entrypoint ffmpeg worker \
  -hide_banner -loglevel error \
  -f lavfi -i "sine=frequency=110:duration=20:sample_rate=44100" \
  -af "volume='if(lt(mod(t,0.5),0.3),1,0)':eval=frame" \
  -ac 1 -f wav - > "$AUDIO"
[[ -s "$AUDIO" ]] || fail "could not synthesize the fixture"

started=$(date +%s)
created=$(curl -fsS ${AUTH[@]+"${AUTH[@]}"} -F "file=@$AUDIO;filename=audio;type=audio/wav" "$BASE/api/jobs") \
  || fail "POST /api/jobs failed"
job=$(echo "$created" | field jobId)
[[ -n "$job" ]] || fail "no jobId in response"
echo "smoke: job $job created"

while :; do
  body=$(curl -fsS ${AUTH[@]+"${AUTH[@]}"} "$BASE/api/jobs/$job") || fail "GET /api/jobs/$job failed"
  status=$(echo "$body" | field status)
  case "$status" in
    succeeded) break ;;
    failed | expired) fail "job $job $status ($(echo "$body" | field error))" ;;
  esac
  (( $(date +%s) - started < TIMEOUT_SEC )) || fail "job $job still $status after ${TIMEOUT_SEC}s"
  sleep 3
done
elapsed=$(( $(date +%s) - started ))

echo "$body" | grep -q '"notes":\[{' || fail "job $job succeeded with no note events"
echo "smoke: job $job succeeded in ${elapsed}s with note events"

# The upload must be gone (worker deletes it in `finally`).
# shellcheck disable=SC2086
left=$($COMPOSE exec -T api sh -c 'find /data/uploads -type f | wc -l' | tr -d '[:space:]')
[[ "$left" == 0 ]] || fail "$left file(s) still under /data/uploads"
echo "smoke: uploads volume empty"
echo "smoke: PASS"
