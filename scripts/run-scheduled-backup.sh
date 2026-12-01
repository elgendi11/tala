#!/usr/bin/env bash
set -euo pipefail

# Unattended scheduled wrapper for TALA ERP production encrypted PostgreSQL backups.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${REPO_ROOT}/.env.production"

if [ ! -f "${ENV_FILE}" ]; then
  echo "ERROR: ${ENV_FILE} not found." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

export PG_CONTAINER="${PG_CONTAINER:-tala-erp-postgres-prod}"
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:${PATH}"

exec "${SCRIPT_DIR}/backup-postgres.sh" "${1:-${REPO_ROOT}/backups/pilot}"

