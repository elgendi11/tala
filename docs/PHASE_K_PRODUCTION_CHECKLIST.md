# TALA ERP — Phase K: Production Go-Live Checklist

**Version:** 1.0.0  
**Last Updated:** 2026-11-26  
**Operator:** ___________________________  
**Date Completed:** ___________________________

---

> [!IMPORTANT]
> Complete every item before opening live retail pilot transactions. Mark **PASS** or **FAIL (with remediation note)**. Any **FAIL** in Sections A–E blocks Go-Live.

---

## Section A — Environment & Secrets

| # | Item | Verification Method | Status | Notes |
|---|---|---|---|---|
| A1 | `.env.production` created (`chmod 600`), not in Git, zero `CHANGE_ME` placeholders | `grep -q 'CHANGE_ME' .env.production` returns non-zero | ☐ | |
| A2 | `NODE_ENV=production` configured | `.env.production` + `GET /api/v1/health` `environment:"production"` | ☐ | |
| A3 | `DATABASE_URL` targets `postgres:5432` with `?schema=public&connection_limit=20&pool_timeout=10` | `.env.production` inspection | ☐ | |
| A4 | `ENABLE_SWAGGER=false` | `.env.production` inspection | ☐ | |
| A5 | `LOG_HTTP_ACCESS=false` (set `true` only during active diagnostics) | `.env.production` inspection | ☐ | |
| A6 | `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` unique, ≥64 hex chars (`openssl rand -hex 32`) | `.env.production` inspection | ☐ | |
| A7 | `CORS_ORIGIN` restricted to exact HTTPS domain (no wildcard `*`) | `.env.production` inspection | ☐ | |
| A8 | `COOKIE_SAMESITE=strict` configured | `.env.production` inspection | ☐ | |
| A9 | `APP_VERSION` set to deployed release tag | `.env.production` + `X-App-Version` header | ☐ | |
| A10 | `BACKUP_ENCRYPTION_KEY` stored outside repo (`chmod 600 /etc/tala/backup.key`) | Operator secrets store | ☐ | |
| A11 | `BACKUP_OFFSITE_CMD` and `ALERT_WEBHOOK_URL` configured for cron backups | Ops scheduler env | ☐ | |

---

## Section B — TLS & Network Security

| # | Item | Verification Method | Status | Notes |
|---|---|---|---|---|
| B1 | Valid TLS certificate provisioned on host Nginx (`fullchain.pem` + `privkey.pem`) | `sudo nginx -t` | ☐ | |
| B2 | [`host-tls.conf.template`](../infra/nginx/host-tls.conf.template) deployed for production domain | Nginx active site config | ☐ | |
| B3 | HTTP → HTTPS permanent redirect active (`curl -I http://<domain>`) | Returns `301` → `https://` | ☐ | |
| B4 | `Strict-Transport-Security` (`max-age=31536000; includeSubDomains`) active | `curl -sI https://<domain>` | ☐ | |
| B5 | Only TLSv1.2 / TLSv1.3 enabled | Host Nginx `ssl_protocols` | ☐ | |
| B6 | PostgreSQL (`tala-erp-postgres-prod`) isolated on `tala_internal` (`internal: true`), zero host ports published | `docker ps` + `ss -tulnp` shows no `:5432` / `:5433` public listener | ☐ | |
| B7 | `@tala/api` container (`tala-erp-api-prod`) exposes no host port; only accessible through `web` (`127.0.0.1:8080`) | `docker-compose.prod.yml` + `ss -tulnp` | ☐ | |
| B8 | Host firewall restricts public ingress to ports `80` and `443` only (plus admin SSH) | Host firewall status | ☐ | |
| B9 | Reverse proxy headers active (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, Helmet on API) | `curl -sI https://<domain>` | ☐ | |

---

## Section C — Application Security

| # | Item | Verification Method | Status | Notes |
|---|---|---|---|---|
| C1 | `npm audit --omit=dev` and `npm audit` report **0 vulnerabilities** | Command output | ☐ | |
| C2 | Swagger UI disabled: `GET https://<domain>/api/docs` returns `404` | `EXPECT_SWAGGER_DISABLED=true ./scripts/smoke-test.sh` | ☐ | |
| C3 | Unauthenticated `GET /api/v1/auth/me` returns `401` | `smoke-test.sh` step 4 | ☐ | |
| C4 | Non-admin user (`CASHIER`) receives `403` on admin endpoints (`/api/v1/users`) | Verified in Jest + pilot RBAC check | ☐ | |
| C5 | Refresh cookies issued with `HttpOnly; Secure; SameSite=strict` | Browser DevTools / `curl -i` on `/api/v1/auth/login` over HTTPS | ☐ | |
| C6 | CSRF protection rejects cross-site cookie refresh/logout (`Origin` / `Sec-Fetch-Site`) | Verified in `phase-j-security.spec.ts` | ☐ | |
| C7 | Containers run non-root (`node` user in API) with `no-new-privileges:true` and API `read_only: true` | `docker inspect tala-erp-api-prod` | ☐ | |
| C8 | No secrets, JWTs, or card fields appear in HTTP `500` error bodies or container logs | `docker compose logs api` + `phase-k-observability.spec.ts` | ☐ | |

---

## Section D — Database & Migrations

| # | Item | Verification Method | Status | Notes |
|---|---|---|---|---|
| D1 | Schema valid & all migrations applied (`migrate status` reports up to date) | `docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate npx prisma migrate status --schema=prisma/schema.prisma` | ☐ | |
| D2 | `GET https://<domain>/api/v1/health/db` returns `200 {"status":"ok","database":"up"}` | `curl` / `smoke-test.sh` | ☐ | |
| D3 | PostgreSQL `max_connections=100`, `shared_buffers=256MB`, `log_min_duration_statement=500` active | `SHOW` query or `docker-compose.prod.yml` | ☐ | |

---

## Section E — Backup & Recovery

| # | Item | Verification Method | Status | Notes |
|---|---|---|---|---|
| E1 | Pre-launch encrypted backup succeeded (`PG_CONTAINER=tala-erp-postgres-prod`) | `./scripts/backup-postgres.sh` returns `BACKUP_OK` | ☐ | File: |
| E2 | Isolated non-destructive restore drill succeeded on production backup | `./scripts/restore-postgres.sh <file> --verify-isolated` | ☐ | |
| E3 | Daily automated cron/systemd backup scheduled (e.g., `02:00 UTC`) | Cron / scheduler check | ☐ | |
| E4 | Off-site backup replication tested (`BACKUP_OFFSITE_CMD`) | Remote bucket/host verification | ☐ | |
| E5 | Failure alert webhook tested (`ALERT_WEBHOOK_URL`) | Test notification received | ☐ | |

---

## Section F — Engineering Verification Evidence (Pre-Deploy)

| # | Check | Verified Baseline Result | Current Release Status |
|---|---|---|---|
| F1 | Unit test suite (`npm --workspace=@tala/api test -- --forceExit`) | **9 suites, 64 tests passed, 0 failed** | ☐ |
| F2 | PostgreSQL integration suite (`npm --workspace=@tala/api run test:pg`) | **5 suites, 38 tests passed, 0 failed** | ☐ |
| F3 | Web typecheck + build (`npm run typecheck:web && npm run build:web`) | **0 TS errors, 1615 modules built, 0 `.map` files** | ☐ |
| F4 | API build (`npm --workspace=@tala/api run build`) | **0 TS errors** | ☐ |
| F5 | Post-deploy live smoke test (`./scripts/smoke-test.sh`) | Must return `SMOKE_TEST_OK` on target host | ☐ |

---

## Section G — Initial Boutique Data & Operations Setup

> [!NOTE]
> `prisma/seed.ts` seeds store `CAI-01` (`EGP`, `ar`, `0.14` VAT), `7` roles, `140` permissions, `4` payment methods, `11` luxury accessory categories, discount rules, expense/revenue categories, and `Main Boutique Register #1`. It does **not** seed default user passwords — operator must provision initial staff accounts securely. Additionally, UI edits in `SettingsModule` currently manage client-side preferences only; backend tax/currency configuration lives in `Product.taxRate` and `StoreSettings`.

| # | Item | Status | Notes |
|---|---|---|---|
| G1 | Initial `SUPER_ADMIN` / `OWNER` account provisioned via secure bootstrap script/API and tested | ☐ | |
| G2 | Staff accounts created (`STORE_MANAGER`, `CASHIER`, `ACCOUNTANT`, `INVENTORY_MANAGER`) with minimum required roles | ☐ | |
| G3 | Opening SKU catalog, barcodes, variants, suppliers, and opening inventory (or initial GRNs) entered | ☐ | |
| G4 | Tax applicability (`isTaxable`, `taxRate = 0.14`) confirmed on pilot SKUs | ☐ | |
| G5 | Expense & revenue categories reviewed for boutique operations | ☐ | |
| G6 | Receipt thermal/A4 browser printing verified from boutique POS workstation | ☐ | |

---

## Section H — Observability

| # | Item | Verification Method | Status | Notes |
|---|---|---|---|---|
| H1 | `X-Request-Id` header returned and echoed when supplied | ☐ | |
| H2 | `X-App-Version` header and `/api/v1/health` body match deployed `APP_VERSION` | ☐ | |
| H3 | Container log rotation (`20m` x `5`) verified in `docker-compose.prod.yml` | ☐ | |
| H4 | `AUTH_FAILURE`, `RBAC_DENIED`, `POS_CHECKOUT_FAILED`, `DATABASE_ERROR` JSON logs observable via `docker compose logs api` | ☐ | |

---

## Final Operator Sign-Off

| Role | Name | Signature | Date |
|---|---|---|---|
| Technical / DevOps Lead | | | |
| Boutique Operations Lead | | | |

**Verdict:** ☐ **GO** &nbsp;|&nbsp; ☐ **CONDITIONAL GO** &nbsp;|&nbsp; ☐ **NO-GO**
