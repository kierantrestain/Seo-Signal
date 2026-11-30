#!/usr/bin/env bash
set -euo pipefail

# Self-hosted SIGNAL PostgreSQL restore script with SHA-256 verification.
# Usage: ./scripts/pg-restore.sh <backup-file.sql.gz>
BACKUP_FILE="${1:-}"
if [[ -z "$BACKUP_FILE" || ! -f "$BACKUP_FILE" ]]; then
  echo "Usage: $0 <path/to/signal-pg-TIMESTAMP.sql.gz>" >&2
  exit 1
fi

if [[ -f "${BACKUP_FILE}.sha256" ]]; then
  sha256sum -c "${BACKUP_FILE}.sha256"
fi

if [[ -n "${DATABASE_URL:-}" ]]; then
  gunzip -c "$BACKUP_FILE" | psql -v ON_ERROR_STOP=1 "$DATABASE_URL"
else
  gunzip -c "$BACKUP_FILE" | docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U signal -d signal
fi

echo "Restore completed from ${BACKUP_FILE}"
