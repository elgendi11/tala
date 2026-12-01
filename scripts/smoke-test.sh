#!/usr/bin/env bash
set -euo pipefail

# TALA ERP Non-Destructive Post-Deployment Smoke Verification Script
# Usage:
#   BASE_URL="https://erp.example.com" SMOKE_EMAIL="..." SMOKE_PASSWORD="..." ./scripts/smoke-test.sh
# Optional:
#   EXPECT_SWAGGER_DISABLED=true (checks /api/docs returns 404 in production)

BASE_URL="${BASE_URL:-http://127.0.0.1:4000}"
BASE_URL="${BASE_URL%/}"
SMOKE_EMAIL="${SMOKE_EMAIL:-}"
SMOKE_PASSWORD="${SMOKE_PASSWORD:-}"
EXPECT_SWAGGER_DISABLED="${EXPECT_SWAGGER_DISABLED:-false}"
CURL_CA_CERT="${CURL_CA_CERT:-}"

CURL_CA_ARGS=()
if [ -n "${CURL_CA_CERT}" ]; then
  CURL_CA_ARGS=(--cacert "${CURL_CA_CERT}")
fi

REQ_ID="smoke-$(date -u +%Y%m%d%H%M%S)"
HDR_FILE="$(mktemp /tmp/tala_smoke_hdr_XXXXXX)"
COOKIE_FILE="$(mktemp /tmp/tala_smoke_cookie_XXXXXX)"
trap 'rm -f "${HDR_FILE}" "${COOKIE_FILE}"' EXIT

echo "1. Checking API liveness (/api/v1/health)..."
curl -fsS "${CURL_CA_ARGS[@]}" -D "${HDR_FILE}" -H "X-Request-Id: ${REQ_ID}" "${BASE_URL}/api/v1/health" | grep -q '"status":"ok"'
grep -qi "x-request-id: ${REQ_ID}" "${HDR_FILE}"
grep -qi "x-app-version:" "${HDR_FILE}"

echo "2. Checking PostgreSQL readiness (/api/v1/health/db)..."
curl -fsS "${CURL_CA_ARGS[@]}" -H "X-Request-Id: ${REQ_ID}" "${BASE_URL}/api/v1/health/db" | grep -q '"database":"up"'

if [ "${EXPECT_SWAGGER_DISABLED}" = "true" ]; then
  echo "3. Verifying Swagger /api/docs is disabled in production..."
  DOCS_CODE="$(curl -s "${CURL_CA_ARGS[@]}" -o /dev/null -w '%{http_code}' "${BASE_URL}/api/docs")"
  if [ "${DOCS_CODE}" != "404" ]; then
    echo "ERROR: Expected /api/docs HTTP 404 in production, got ${DOCS_CODE}" >&2
    exit 1
  fi
fi

echo "4. Verifying unauthenticated API request returns 401..."
UNAUTH_CODE="$(curl -s "${CURL_CA_ARGS[@]}" -o /dev/null -w '%{http_code}' "${BASE_URL}/api/v1/auth/me")"
if [ "${UNAUTH_CODE}" != "401" ]; then
  echo "ERROR: Expected unauthenticated /api/v1/auth/me HTTP 401, got ${UNAUTH_CODE}" >&2
  exit 1
fi

if [ -n "${SMOKE_EMAIL}" ] && [ -n "${SMOKE_PASSWORD}" ]; then
  echo "5. Running non-destructive authenticated smoke flow (login -> me -> pos/products -> dashboard -> logout)..."
  LOGIN_BODY="$(node -e "process.stdout.write(JSON.stringify({ email: process.env.SMOKE_EMAIL, password: process.env.SMOKE_PASSWORD }))")"
  LOGIN_JSON="$(curl -fsS "${CURL_CA_ARGS[@]}" -c "${COOKIE_FILE}" -H "Content-Type: application/json" -H "X-Request-Id: ${REQ_ID}" \
    -d "${LOGIN_BODY}" \
    "${BASE_URL}/api/v1/auth/login")"

  TOKEN="$(node -e "const d = JSON.parse(process.argv[1]); if (!d.accessToken) process.exit(1); process.stdout.write(d.accessToken);" "${LOGIN_JSON}")"

  curl -fsS "${CURL_CA_ARGS[@]}" -H "Authorization: Bearer ${TOKEN}" -H "X-Request-Id: ${REQ_ID}" "${BASE_URL}/api/v1/auth/me" | grep -q "${SMOKE_EMAIL}"
  curl -fsS "${CURL_CA_ARGS[@]}" -H "Authorization: Bearer ${TOKEN}" -H "X-Request-Id: ${REQ_ID}" "${BASE_URL}/api/v1/pos/products" >/dev/null
  curl -fsS "${CURL_CA_ARGS[@]}" -H "Authorization: Bearer ${TOKEN}" -H "X-Request-Id: ${REQ_ID}" "${BASE_URL}/api/v1/dashboard/control-center" >/dev/null
  curl -fsS "${CURL_CA_ARGS[@]}" -b "${COOKIE_FILE}" -H "Authorization: Bearer ${TOKEN}" -H "Content-Type: application/json" -d '{}' "${BASE_URL}/api/v1/auth/logout" >/dev/null
fi

echo "SMOKE_TEST_OK base_url=${BASE_URL} request_id=${REQ_ID}"
