#!/usr/bin/env bash
set -Eeuo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT
MOCK_BIN="$TEMP_DIR/bin"
mkdir -p "$MOCK_BIN" "$TEMP_DIR/backups"

cat > "$MOCK_BIN/pg_dump" <<'MOCK'
#!/usr/bin/env bash
[[ "${MOCK_PG_DUMP_FAIL:-0}" != "1" ]] || exit 42
printf 'fake-postgres-dump\n'
MOCK
cat > "$MOCK_BIN/openssl" <<'MOCK'
#!/usr/bin/env bash
input=''
output=''
while (($#)); do
  case "$1" in
    -in) input="$2"; shift 2 ;;
    -out) output="$2"; shift 2 ;;
    *) shift ;;
  esac
done
if [[ -n "$input" ]]; then
  cp "$input" "$output"
else
  cat > "$output"
fi
MOCK
cat > "$MOCK_BIN/pg_restore" <<'MOCK'
#!/usr/bin/env bash
if [[ "${1:-}" == "--list" ]]; then
  [[ -s "${2:-}" ]]
  exit
fi
printf 'restored\n' >> "$MOCK_RESTORE_CALLS"
MOCK
cat > "$MOCK_BIN/psql" <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "${MOCK_TABLE_COUNT:-0}"
MOCK
chmod +x "$MOCK_BIN/"*

export PATH="$MOCK_BIN:$PATH"
export MOCK_RESTORE_CALLS="$TEMP_DIR/restore-calls"
export BACKUP_SOURCE_DATABASE_URL='postgresql://backup-user:secret@backup.example.test/school'
export BACKUP_ENCRYPTION_KEY='test-only-encryption-key'
export BACKUP_DIR="$TEMP_DIR/backups"
export RESTORE_DATABASE_URL='postgresql://restore-user:secret@isolated.example.test/school_restore'
export PRODUCTION_DATABASE_URL='postgresql://prod-user:secret@prod.example.test/school'
unset RESTORE_TARGET_APPROVED || true

# The backup script must create an encrypted artifact and its checksum.
bash "$ROOT_DIR/scripts/backup-postgres.sh"
BACKUP_FILE="$(find "$BACKUP_DIR" -maxdepth 1 -name '*.dump.enc' -print -quit)"
[[ -n "$BACKUP_FILE" && -s "$BACKUP_FILE" && -s "${BACKUP_FILE}.sha256" ]]

# Restore must fail closed without explicit operator approval.
if BACKUP_FILE="$BACKUP_FILE" bash "$ROOT_DIR/scripts/restore-postgres.sh" >/dev/null 2>&1; then
  echo 'Restore unexpectedly accepted missing operator approval.' >&2
  exit 1
fi

# A production-identical URL must be rejected before psql/pg_restore.
if BACKUP_FILE="$BACKUP_FILE" RESTORE_TARGET_APPROVED=YES RESTORE_DATABASE_URL="$PRODUCTION_DATABASE_URL" bash "$ROOT_DIR/scripts/restore-postgres.sh" >/dev/null 2>&1; then
  echo 'Restore unexpectedly accepted the production URL.' >&2
  exit 1
fi

# A non-empty target must be rejected and no restore command may run.
if BACKUP_FILE="$BACKUP_FILE" RESTORE_TARGET_APPROVED=YES MOCK_TABLE_COUNT=1 bash "$ROOT_DIR/scripts/restore-postgres.sh" >/dev/null 2>&1; then
  echo 'Restore unexpectedly accepted a non-empty target.' >&2
  exit 1
fi
[[ ! -e "$MOCK_RESTORE_CALLS" ]]

# A fresh, explicitly approved isolated target reaches pg_restore.
BACKUP_FILE="$BACKUP_FILE" RESTORE_TARGET_APPROVED=YES MOCK_TABLE_COUNT=0 bash "$ROOT_DIR/scripts/restore-postgres.sh"
[[ "$(cat "$MOCK_RESTORE_CALLS")" == 'restored' ]]

# Corrupted backup bytes must be rejected by the checksum before restore.
cp "$BACKUP_FILE" "$TEMP_DIR/original.dump.enc"
printf 'tamper' >> "$BACKUP_FILE"
if BACKUP_FILE="$BACKUP_FILE" RESTORE_TARGET_APPROVED=YES bash "$ROOT_DIR/scripts/restore-postgres.sh" >/dev/null 2>&1; then
  echo 'Restore unexpectedly accepted a checksum mismatch.' >&2
  exit 1
fi
[[ "$(cat "$MOCK_RESTORE_CALLS")" == 'restored' ]]
mv "$TEMP_DIR/original.dump.enc" "$BACKUP_FILE"

# A failed pg_dump must not leave a partial or apparently complete backup.
mkdir -p "$TEMP_DIR/failed-backups"
if MOCK_PG_DUMP_FAIL=1 BACKUP_DIR="$TEMP_DIR/failed-backups" bash "$ROOT_DIR/scripts/backup-postgres.sh" >/dev/null 2>&1; then
  echo 'Backup unexpectedly succeeded after pg_dump failed.' >&2
  exit 1
fi
if find "$TEMP_DIR/failed-backups" -type f | grep -q .; then
  echo 'Failed backup left an artifact behind.' >&2
  exit 1
fi

echo 'PostgreSQL backup/restore safety smoke tests passed (mocked PostgreSQL; no real database touched).'
