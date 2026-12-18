#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

: "${BACKUP_SOURCE_DATABASE_URL:?BACKUP_SOURCE_DATABASE_URL is required}"
: "${BACKUP_ENCRYPTION_KEY:?BACKUP_ENCRYPTION_KEY is required}"
: "${BACKUP_DIR:=./backups}"

for command in pg_dump openssl sha256sum; do
  command -v "$command" >/dev/null 2>&1 || { echo "Missing required command: $command" >&2; exit 127; }
done

mkdir -p "$BACKUP_DIR"
timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
filename="school-haiti-postgres-$timestamp.dump.enc"
output="$BACKUP_DIR/$filename"
temporary="${output}.partial"
trap 'rm -f "$temporary"' EXIT

pg_dump --format=custom --no-owner --no-acl "$BACKUP_SOURCE_DATABASE_URL" |
  openssl enc -aes-256-cbc -salt -pbkdf2 -iter 600000 \
    -pass env:BACKUP_ENCRYPTION_KEY -out "$temporary"

mv "$temporary" "$output"
(
  cd "$BACKUP_DIR"
  sha256sum "$filename" > "$filename.sha256"
)
chmod 600 "$output" "${output}.sha256"
trap - EXIT

echo "Encrypted PostgreSQL backup created: $output"
echo "Store the backup and checksum outside the application host. Keep the encryption key separately."
