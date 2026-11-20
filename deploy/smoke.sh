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
TRACK_NAME="smoke-$(date +%s)"
RENAMED_TRACK="$TRACK_NAME-renamed"
PATTERN_NAME="$TRACK_NAME-pattern"
RENAMED_PATTERN="$PATTERN_NAME-renamed"
track_created=false
pattern_created=false
cleanup() {
  if [[ "$track_created" == true ]]; then
    curl -fsS ${AUTH[@]+"${AUTH[@]}"} -X DELETE "$BASE/api/tracks/library/$TRACK_NAME" >/dev/null 2>&1 || true
    curl -fsS ${AUTH[@]+"${AUTH[@]}"} -X DELETE "$BASE/api/tracks/library/$RENAMED_TRACK" >/dev/null 2>&1 || true
  fi
  if [[ "$pattern_created" == true ]]; then
    curl -fsS ${AUTH[@]+"${AUTH[@]}"} -X DELETE "$BASE/api/tracks/patterns/$PATTERN_NAME" >/dev/null 2>&1 || true
    curl -fsS ${AUTH[@]+"${AUTH[@]}"} -X DELETE "$BASE/api/tracks/patterns/$RENAMED_PATTERN" >/dev/null 2>&1 || true
  fi
  rm -rf "$WORK"
}
trap cleanup EXIT
AUDIO="$WORK/fixture.wav"

created_track=$(curl -fsS ${AUTH[@]+"${AUTH[@]}"} -H 'content-type: application/json' \
  -d "{\"name\":\"$TRACK_NAME\",\"code\":\"s(\\\"bd\\\")\"}" "$BASE/api/tracks/library") \
  || fail "POST /api/tracks/library failed"
[[ "$(echo "$created_track" | field name)" == "$TRACK_NAME" ]] || fail "track create returned wrong name"
track_created=true
curl -fsS ${AUTH[@]+"${AUTH[@]}"} "$BASE/api/tracks/library/$TRACK_NAME" | grep -q 's(\\"bd\\")' \
  || fail "GET track did not return its code"
renamed_track=$(curl -fsS ${AUTH[@]+"${AUTH[@]}"} -X PATCH -H 'content-type: application/json' \
  -d "{\"name\":\"$RENAMED_TRACK\"}" "$BASE/api/tracks/library/$TRACK_NAME") \
  || fail "PATCH track failed"
[[ "$(echo "$renamed_track" | field name)" == "$RENAMED_TRACK" ]] || fail "track rename returned wrong name"
curl -fsS ${AUTH[@]+"${AUTH[@]}"} -X DELETE "$BASE/api/tracks/library/$RENAMED_TRACK" >/dev/null \
  || fail "DELETE track failed"
track_created=false
curl -fsS ${AUTH[@]+"${AUTH[@]}"} "$BASE/api/tracks/library" | grep -q "$RENAMED_TRACK" \
  && fail "deleted track remains in list"
echo "smoke: track round-trip ok"

# Patterns (#46): create, list with preview, read, write-once, rename, delete.
created_pattern=$(curl -fsS ${AUTH[@]+"${AUTH[@]}"} -H 'content-type: application/json' \
  -d "{\"name\":\"$PATTERN_NAME\",\"code\":\"s(\\\"hh*8\\\")\"}" "$BASE/api/tracks/patterns") \
  || fail "POST /api/tracks/patterns failed"
[[ "$(echo "$created_pattern" | field name)" == "$PATTERN_NAME" ]] || fail "pattern create returned wrong name"
pattern_created=true
curl -fsS ${AUTH[@]+"${AUTH[@]}"} "$BASE/api/tracks/patterns" | grep -q '"preview":"s(\\"hh\*8\\")"' \
  || fail "pattern list has no preview"
curl -fsS ${AUTH[@]+"${AUTH[@]}"} "$BASE/api/tracks/patterns/$PATTERN_NAME" | grep -q 's(\\"hh\*8\\")' \
  || fail "GET pattern did not return its code"
put_status=$(curl -sS -o /dev/null -w '%{http_code}' ${AUTH[@]+"${AUTH[@]}"} -X PUT \
  -H 'content-type: application/json' -d '{"code":"x"}' "$BASE/api/tracks/patterns/$PATTERN_NAME")
[[ "$put_status" == 405 ]] || fail "pattern overwrite returned $put_status, expected 405"
renamed_pattern=$(curl -fsS ${AUTH[@]+"${AUTH[@]}"} -X PATCH -H 'content-type: application/json' \
  -d "{\"name\":\"$RENAMED_PATTERN\"}" "$BASE/api/tracks/patterns/$PATTERN_NAME") \
  || fail "PATCH pattern failed"
[[ "$(echo "$renamed_pattern" | field name)" == "$RENAMED_PATTERN" ]] || fail "pattern rename returned wrong name"
curl -fsS ${AUTH[@]+"${AUTH[@]}"} -X DELETE "$BASE/api/tracks/patterns/$RENAMED_PATTERN" >/dev/null \
  || fail "DELETE pattern failed"
pattern_created=false
curl -fsS ${AUTH[@]+"${AUTH[@]}"} "$BASE/api/tracks/patterns" | grep -q "$RENAMED_PATTERN" \
  && fail "deleted pattern remains in list"
echo "smoke: pattern round-trip ok"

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
