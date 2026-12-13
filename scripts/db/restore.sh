#!/bin/sh
# Restore a dump made by backup.sh, replacing what the target database holds.
#
#   DATABASE_URL=postgres://user:pass@host:5432/nocturne scripts/db/restore.sh backups/nocturne-....dump
#
# Stop the API first so nothing writes while the restore runs. Pass --yes
# to skip the confirmation prompt (for scripts).
set -eu

: "${DATABASE_URL:?set DATABASE_URL to the database to restore into}"
dump="${1:?usage: restore.sh <dump file> [--yes]}"
[ -f "$dump" ] || { echo "[restore] no such file: $dump" >&2; exit 1; }

if [ "${2:-}" != "--yes" ]; then
  printf '[restore] This replaces every table in %s. Type "restore" to go on: ' "${DATABASE_URL##*/}"
  read -r answer
  [ "$answer" = "restore" ] || { echo "[restore] cancelled"; exit 1; }
fi

pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction --dbname="$DATABASE_URL" "$dump"
echo "[restore] restored $dump"
