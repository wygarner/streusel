#!/usr/bin/env bash
# Nightly Postgres dump for the hosted instance (run by launchd; see install-launchd.sh).
# Writes BACKUP_DIR/streusel-YYYY-MM-DD.sql.gz and keeps 14 days. The database holds job metadata and
# note events only: no audio, and no filename column (job-queue.md).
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
