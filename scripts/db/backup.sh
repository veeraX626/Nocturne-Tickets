#!/bin/sh
# Dump the Nocturne database to $BACKUP_DIR (default ./backups) in pg_dump's
# compressed custom format, then delete dumps older than $BACKUP_KEEP_DAYS.
#
#   DATABASE_URL=postgres://user:pass@host:5432/nocturne scripts/db/backup.sh
#
# The compose file's db-backup service runs this on a timer.
set -eu

: "${DATABASE_URL:?set DATABASE_URL to the database to back up}"
dir="${BACKUP_DIR:-./backups}"
keep="${BACKUP_KEEP_DAYS:-14}"
mkdir -p "$dir"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
target="$dir/nocturne-$stamp.dump"
partial="$target.partial"

pg_dump --format=custom --no-owner --no-privileges --file="$partial" "$DATABASE_URL"
mv "$partial" "$target"
echo "[backup] wrote $target ($(du -h "$target" | cut -f1))"

find "$dir" -name 'nocturne-*.dump' -type f -mtime +"$keep" -print -delete | sed 's/^/[backup] pruned /'
