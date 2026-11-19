#!/usr/bin/env bash
# Nightly Postgres dump for the hosted instance (run by launchd; see install-launchd.sh).
# Writes separate database and saved-track archives and keeps 14 days. Neither contains audio.
set -euo pipefail

cd "$(dirname "$0")/../.."
ENV_FILE=deploy/hosted/.env
BACKUP_DIR=$(sed -nE 's/^BACKUP_DIR=(.*)$/\1/p' "$ENV_FILE")
[[ -n "$BACKUP_DIR" ]] || { echo "backup: BACKUP_DIR not set in $ENV_FILE" >&2; exit 1; }
mkdir -p "$BACKUP_DIR"

out="$BACKUP_DIR/streusel-$(date +%F).sql.gz"
tmp="$out.partial"
docker compose --env-file "$ENV_FILE" -f docker-compose.yml exec -T postgres \
  pg_dump -U streusel streusel | gzip > "$tmp"
mv "$tmp" "$out"
find "$BACKUP_DIR" -name 'streusel-*.sql.gz' -mtime +14 -delete
echo "backup: $(date -u +%FT%TZ) wrote $(basename "$out") ($(wc -c < "$out" | tr -d ' ') bytes)"

TRACKS_HOST_DIR=$(sed -nE 's/^TRACKS_HOST_DIR=(.*)$/\1/p' "$ENV_FILE")
TRACKS_HOST_DIR=${TRACKS_HOST_DIR:-./tracks}
[[ -d "$TRACKS_HOST_DIR" ]] || { echo "backup: tracks folder unavailable" >&2; exit 1; }
tracks_out="$BACKUP_DIR/streusel-tracks-$(date +%F).tar.gz"
tracks_tmp="$tracks_out.partial"
tar -czf "$tracks_tmp" -C "$(dirname "$TRACKS_HOST_DIR")" "$(basename "$TRACKS_HOST_DIR")"
mv "$tracks_tmp" "$tracks_out"
find "$BACKUP_DIR" -name 'streusel-tracks-*.tar.gz' -mtime +14 -delete
echo "backup: $(date -u +%FT%TZ) wrote tracks archive ($(wc -c < "$tracks_out" | tr -d ' ') bytes)"
