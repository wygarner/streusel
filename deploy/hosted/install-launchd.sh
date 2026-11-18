#!/usr/bin/env bash
# Installs (or reinstalls) the hosted instance's launchd agents for the current user:
#   local.streusel.ngrok   - the ngrok tunnel with the OAuth policy, from login, restarted if it exits
#   local.streusel.backup  - nightly pg_dump (backup.sh)
# Reads NGROK_DOMAIN, STREUSEL_PORT and BACKUP_DIR from deploy/hosted/.env.
set -euo pipefail

cd "$(dirname "$0")/../.."
REPO=$(pwd)
HOSTED=deploy/hosted
ENV_FILE="$HOSTED/.env"
AGENTS="$HOME/Library/LaunchAgents"

fail() { echo "install-launchd: $*" >&2; exit 1; }
get() { sed -nE "s/^$1=(.*)$/\1/p" "$ENV_FILE"; }

[[ -f "$ENV_FILE" ]] || fail "missing $ENV_FILE"
[[ -f "$HOSTED/ngrok-policy.yml" ]] || fail "missing $HOSTED/ngrok-policy.yml (copy the .example and set your email)"
DOMAIN=$(get NGROK_DOMAIN); [[ -n "$DOMAIN" ]] || fail "NGROK_DOMAIN not set"
[[ -n "$(get BACKUP_DIR)" ]] || fail "BACKUP_DIR not set"
PORT=$(get STREUSEL_PORT); PORT="${PORT:-8080}"
NGROK=$(command -v ngrok) || fail "ngrok not on PATH (brew install ngrok, then ngrok config add-authtoken)"

mkdir -p "$AGENTS" "$HOME/Library/Logs"
for label in local.streusel.ngrok local.streusel.backup; do
  sed -e "s#__REPO__#$REPO#g" -e "s#__HOME__#$HOME#g" -e "s#__NGROK__#$NGROK#g" \
      -e "s#__NGROK_DOMAIN__#$DOMAIN#g" -e "s#__PORT__#$PORT#g" \
      "$HOSTED/launchd/$label.plist.template" > "$AGENTS/$label.plist"
  plutil -lint "$AGENTS/$label.plist" >/dev/null
  launchctl bootout "gui/$(id -u)/$label" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$AGENTS/$label.plist"
  echo "install-launchd: loaded $label"
done
