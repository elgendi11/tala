#!/usr/bin/env bash
set -euo pipefail

# TALA ERP Encrypted PostgreSQL Backup Script
# Usage: BACKUP_ENCRYPTION_KEY="..." ./scripts/backup-postgres.sh [backup_dir]
# Optional env:
#   BACKUP_OFFSITE_CMD="aws s3 cp %FILE% s3://bucket/tala/ && aws s3 cp %SHA% s3://bucket/tala/"
#   ALERT_WEBHOOK_URL="https://hooks.example.com/alerts"

BACKUP_DIR="${1:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
CONTAINER_NAME="${PG_CONTAINER:-tala-erp-postgres}"
PG_DB="${POSTGRES_DB:-tala_erp}"
PG_USER="${POSTGRES_USER:-tala_user}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_BASE="${BACKUP_DIR}/tala_erp_${TIMESTAMP}"
TMP_DUMP="${OUT_BASE}.dump.tmp"
ENC_FILE="${OUT_BASE}.dump.enc"
SHA_FILE="${OUT_BASE}.sha256"
LOCK_DIR="${BACKUP_DIR}/.backup.lock"

notify_failure() {
  local exit_code="$1"
  local line_no="$2"
  echo "BACKUP_FAILED timestamp=${TIMESTAMP} exit_code=${exit_code} line=${line_no}" >&2
  if [ -n "${ALERT_WEBHOOK_URL:-}" ] && command -v curl >/dev/null 2>&1; then
    curl -fsS -m 5 -X POST "${ALERT_WEBHOOK_URL}" \
      -H "Content-Type: application/json" \
      -d "{\"event\":\"BACKUP_FAILED\",\"service\":\"tala-erp-postgres\",\"timestamp\":\"${TIMESTAMP}\",\"exitCode\":${exit_code}}" >/dev/null || true
  fi
}

notify_success() {
  local size_bytes="$1"
  local offsite_status="$2"
  if [ -n "${ALERT_WEBHOOK_URL:-}" ] && command -v curl >/dev/null 2>&1; then
    curl -fsS -m 5 -X POST "${ALERT_WEBHOOK_URL}" \
      -H "Content-Type: application/json" \
      -d "{\"event\":\"BACKUP_SUCCESS\",\"service\":\"tala-erp-postgres\",\"timestamp\":\"${TIMESTAMP}\",\"sizeBytes\":${size_bytes},\"offsite\":\"${offsite_status}\"}" >/dev/null || true
  fi
}

if [ -z "${BACKUP_ENCRYPTION_KEY:-}" ]; then
  echo "ERROR: BACKUP_ENCRYPTION_KEY must be set (never hardcode keys)." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

if ! mkdir "${LOCK_DIR}" 2>/dev/null; then
  echo "ERROR: Another backup process holds ${LOCK_DIR}." >&2
  exit 1
fi

cleanup() {
  rm -f "${TMP_DUMP}"
  rmdir "${LOCK_DIR}" 2>/dev/null || true
}
trap 'notify_failure $? $LINENO' ERR
trap cleanup EXIT

if command -v pg_dump >/dev/null 2>&1 && [ -n "${DATABASE_URL:-}" ]; then
  pg_dump "${DATABASE_URL}" --format=custom --no-owner --no-privileges -f "${TMP_DUMP}"
else
  docker exec -i "${CONTAINER_NAME}" pg_dump -U "${PG_USER}" -d "${PG_DB}" --format=custom --no-owner --no-privileges > "${TMP_DUMP}"
fi

# Encrypt dump using AES-256-CBC + PBKDF2
printf '%s' "${BACKUP_ENCRYPTION_KEY}" | openssl enc -aes-256-cbc -pbkdf2 -iter 100000 -salt -in "${TMP_DUMP}" -out "${ENC_FILE}" -pass stdin
rm -f "${TMP_DUMP}"
chmod 600 "${ENC_FILE}"

if [ ! -s "${ENC_FILE}" ]; then
  echo "ERROR: Encrypted backup archive is empty." >&2
  exit 1
fi

# Generate & self-verify SHA-256 checksum manifest (basename-only for portable off-site restore)
ENC_BASENAME="$(basename "${ENC_FILE}")"
if command -v sha256sum >/dev/null 2>&1; then
  (cd "${BACKUP_DIR}" && sha256sum "${ENC_BASENAME}" > "$(basename "${SHA_FILE}")" && sha256sum -c "$(basename "${SHA_FILE}")" >/dev/null)
else
  (cd "${BACKUP_DIR}" && shasum -a 256 "${ENC_BASENAME}" > "$(basename "${SHA_FILE}")" && shasum -a 256 -c "$(basename "${SHA_FILE}")" >/dev/null)
fi
chmod 600 "${SHA_FILE}"

# Optional off-site replication hook (reads $BACKUP_FILE and $BACKUP_SHA_FILE from environment)
OFFSITE_STATUS="local_only"
if [ -n "${BACKUP_OFFSITE_CMD:-}" ]; then
  BACKUP_FILE="${ENC_FILE}" BACKUP_SHA_FILE="${SHA_FILE}" sh -c "${BACKUP_OFFSITE_CMD}"
  OFFSITE_STATUS="synced"
fi

# Retention cleanup
find "${BACKUP_DIR}" -maxdepth 1 -type f \( -name 'tala_erp_*.dump.enc' -o -name 'tala_erp_*.sha256' \) -mtime +"${RETENTION_DAYS}" -delete

ARCHIVE_SIZE="$(wc -c < "${ENC_FILE}" | tr -d ' ')"
notify_success "${ARCHIVE_SIZE}" "${OFFSITE_STATUS}"

echo "BACKUP_OK file=${ENC_FILE} size_bytes=${ARCHIVE_SIZE} retention_days=${RETENTION_DAYS} offsite=${OFFSITE_STATUS}"
