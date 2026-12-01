#!/usr/bin/env bash
set -euo pipefail

# TALA ERP PostgreSQL Restore & Isolated Verification Script
# Usage:
#   BACKUP_ENCRYPTION_KEY="..." ./scripts/restore-postgres.sh <backup.dump.enc> --verify-isolated
#   BACKUP_ENCRYPTION_KEY="..." ./scripts/restore-postgres.sh <backup.dump.enc> --target-db <db> --confirm-restore
# Optional env:
#   RESTORE_OFFSITE_CMD="aws s3 cp s3://bucket/tala/latest.dump.enc \"$OUT_DIR/\" && aws s3 cp s3://bucket/tala/latest.sha256 \"$OUT_DIR/\""
#   ALERT_WEBHOOK_URL="https://hooks.example.com/alerts"

ENC_FILE="${1:-}"
MODE="${2:---verify-isolated}"
TARGET_ARG="${3:-}"
CONFIRM_ARG="${4:-}"

CONTAINER_NAME="${PG_CONTAINER:-tala-erp-postgres}"
PG_USER="${POSTGRES_USER:-tala_user}"
PG_ADMIN_DB="${POSTGRES_DB:-tala_erp}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"

RESTORE_SUCCEEDED=0
VERIFY_DB=""
PULL_DIR=""
TMP_DUMP=""

on_exit() {
  local exit_code=$?
  if [ -n "${VERIFY_DB}" ]; then
    docker exec -i "${CONTAINER_NAME}" psql -U "${PG_USER}" -d "${PG_ADMIN_DB}" -c "DROP DATABASE IF EXISTS \"${VERIFY_DB}\";" >/dev/null 2>&1 || true
  fi
  if [ -n "${TMP_DUMP}" ] && [ -f "${TMP_DUMP}" ]; then
    rm -f "${TMP_DUMP}"
  fi
  if [ -n "${PULL_DIR}" ] && [ -d "${PULL_DIR}" ]; then
    rm -rf "${PULL_DIR}"
  fi
  if [ "${exit_code}" -ne 0 ] || [ "${RESTORE_SUCCEEDED}" -ne 1 ]; then
    echo "RESTORE_FAILED timestamp=${TIMESTAMP} exit_code=${exit_code}" >&2
    if [ -n "${ALERT_WEBHOOK_URL:-}" ] && command -v curl >/dev/null 2>&1; then
      curl -fsS -m 5 -X POST "${ALERT_WEBHOOK_URL}" \
        -H "Content-Type: application/json" \
        -d "{\"event\":\"RESTORE_FAILED\",\"service\":\"tala-erp-postgres\",\"timestamp\":\"${TIMESTAMP}\",\"exitCode\":${exit_code}}" >/dev/null || true
    fi
  fi
}

trap on_exit EXIT

if [ "${ENC_FILE}" = "--from-offsite" ]; then
  if [ -z "${RESTORE_OFFSITE_CMD:-}" ]; then
    echo "ERROR: RESTORE_OFFSITE_CMD must be set when using --from-offsite." >&2
    exit 1
  fi
  PULL_DIR="$(mktemp -d /tmp/tala_offsite_pull_XXXXXX)"
  OUT_DIR="${PULL_DIR}" sh -c "${RESTORE_OFFSITE_CMD}"
  ENC_FILE="$(find "${PULL_DIR}" -maxdepth 1 -type f -name '*.dump.enc' | head -n 1)"
fi

if [ -z "${ENC_FILE}" ] || [ ! -f "${ENC_FILE}" ]; then
  echo "ERROR: Encrypted backup file not found." >&2
  exit 1
fi
if [ -z "${BACKUP_ENCRYPTION_KEY:-}" ]; then
  echo "ERROR: BACKUP_ENCRYPTION_KEY must be set." >&2
  exit 1
fi

SHA_FILE="${ENC_FILE%.dump.enc}.sha256"
if [ -f "${SHA_FILE}" ]; then
  ENC_DIR="$(dirname "${ENC_FILE}")"
  SHA_BASE="$(basename "${SHA_FILE}")"
  if command -v sha256sum >/dev/null 2>&1; then
    (cd "${ENC_DIR}" && sha256sum -c "${SHA_BASE}" >/dev/null)
  else
    (cd "${ENC_DIR}" && shasum -a 256 -c "${SHA_BASE}" >/dev/null)
  fi
fi

TMP_DUMP="$(mktemp /tmp/tala_restore_XXXXXX.dump)"

printf '%s' "${BACKUP_ENCRYPTION_KEY}" | openssl enc -d -aes-256-cbc -pbkdf2 -iter 100000 -in "${ENC_FILE}" -out "${TMP_DUMP}" -pass stdin

if [ "${MODE}" = "--verify-isolated" ]; then
  VERIFY_DB="tala_erp_restore_verify_$(date -u +%s)"
  docker exec -i "${CONTAINER_NAME}" psql -U "${PG_USER}" -d "${PG_ADMIN_DB}" -c "CREATE DATABASE \"${VERIFY_DB}\";" >/dev/null

  docker exec -i "${CONTAINER_NAME}" pg_restore -U "${PG_USER}" -d "${VERIFY_DB}" --no-owner --no-privileges < "${TMP_DUMP}"

  COUNTS=$(docker exec -i "${CONTAINER_NAME}" psql -U "${PG_USER}" -d "${VERIFY_DB}" -t -A -c \
    "SELECT 'migrations=' || count(*) FROM \"_prisma_migrations\" UNION ALL SELECT 'stores=' || count(*) FROM \"stores\" UNION ALL SELECT 'users=' || count(*) FROM \"users\" UNION ALL SELECT 'roles=' || count(*) FROM \"roles\" UNION ALL SELECT 'permissions=' || count(*) FROM \"permissions\";")

  RESTORE_SUCCEEDED=1
  echo "RESTORE_VERIFICATION_OK isolated_db=${VERIFY_DB}"
  echo "${COUNTS}"
elif [ "${MODE}" = "--target-db" ] && [ "${CONFIRM_ARG}" = "--confirm-restore" ] && [ -n "${TARGET_ARG}" ]; then
  docker exec -i "${CONTAINER_NAME}" pg_restore -U "${PG_USER}" -d "${TARGET_ARG}" --clean --if-exists --no-owner --no-privileges < "${TMP_DUMP}"
  RESTORE_SUCCEEDED=1
  echo "RESTORE_TARGET_OK target_db=${TARGET_ARG}"
else
  echo "ERROR: Invalid mode. Use '--verify-isolated' or '--target-db <db> --confirm-restore'." >&2
  exit 1
fi
