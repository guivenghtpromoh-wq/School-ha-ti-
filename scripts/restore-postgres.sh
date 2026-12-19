#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

: "${BACKUP_FILE:?BACKUP_FILE is required}"
: "${BACKUP_ENCRYPTION_KEY:?BACKUP_ENCRYPTION_KEY is required}"
: "${RESTORE_DATABASE_URL:?RESTORE_DATABASE_URL is required}"
: "${PRODUCTION_DATABASE_URL:?PRODUCTION_DATABASE_URL is required}"
: "${RESTORE_TARGET_APPROVED:?Set RESTORE_TARGET_APPROVED=YES only after verifying the isolated target}"

if [[ "$RESTORE_TARGET_APPROVED" != "YES" ]]; then
  echo "Refusing restore: RESTORE_TARGET_APPROVED must be exactly YES." >&2
  exit 1
fi
if [[ "$RESTORE_DATABASE_URL" == "$PRODUCTION_DATABASE_URL" ]]; then
  echo "Refusing restore: target URL is identical to the production URL." >&2
  exit 1
fi
if [[ ! -f "$BACKUP_FILE" || ! -f "${BACKUP_FILE}.sha256" ]]; then
  echo "Backup file or checksum file is missing." >&2
  exit 1
fi

for command in pg_restore psql openssl sha256sum mktemp; do
  command -v "$command" >/dev/null 2>&1 || { echo "Missing required command: $command" >&2; exit 127; }
done

backup_dir="$(cd "$(dirname "$BACKUP_FILE")" && pwd)"
backup_name="$(basename "$BACKUP_FILE")"
(
  cd "$backup_dir"
  sha256sum --check "$backup_name.sha256"
)
temporary="$(mktemp)"
trap 'rm -f "$temporary"' EXIT

openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 \
  -pass env:BACKUP_ENCRYPTION_KEY -in "$BACKUP_FILE" -out "$temporary"
pg_restore --list "$temporary" >/dev/null

table_count="$(psql "$RESTORE_DATABASE_URL" -X -A -t -v ON_ERROR_STOP=1 \
  -c "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema');")"
if [[ "$table_count" =~ [^0-9] || "$table_count" != "0" ]]; then
  echo "Refusing restore: target database is not empty (user tables: $table_count)." >&2
  exit 1
fi

pg_restore --exit-on-error --no-owner --no-acl --dbname "$RESTORE_DATABASE_URL" "$temporary"
echo "Restore completed. Run application-level integrity checks before using this database."
