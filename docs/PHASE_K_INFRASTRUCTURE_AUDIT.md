# TALA ERP — Phase K Production Infrastructure & Reliability Audit

**Scope**: Full inspection of TALA ERP runtime infrastructure, database reliability, observability, container/proxy packaging, deployment lifecycle, and retail pilot readiness after Phases A–J.1 (NestJS `12.6.2` + Express `5.3.0` + Prisma `5.22.0` + PostgreSQL `16` + React `19` / Vite `6`).  
**Date**: 2026-11-26

---

## 1. Existing Controls Verified vs. Phase K Gaps Identified

| Domain | Current State | Status | Evidence & Gap Analysis |
|---|---|---|---|
| **Env & Secrets Validation** | `validateProductionConfig()` & `resolveJwtAccessSecret()` in [`env-validation.ts`](../apps/api/src/common/env-validation.ts) | **Implemented** | Fails fast in `production`/`staging` on missing `DATABASE_URL`, weak/placeholder JWT secrets (`<32` chars or `CHANGE_ME`/`dev-only`/`secret-change-me`), or `CORS_ORIGIN=*`. Missing: runtime `APP_VERSION` resolution & DB `connection_limit` validation/guidance. |
| **CORS, Cookies & CSRF** | [`main.ts`](../apps/api/src/main.ts), [`auth.controller.ts`](../apps/api/src/auth/auth.controller.ts) | **Implemented** | Multi-origin strict allowlist, `credentials: true`, `HttpOnly; Secure` (`NODE_ENV=production`), `SameSite=strict` default, `Origin` + `Sec-Fetch-Site: cross-site` CSRF check on `/refresh`, `/logout`, `/logout-all`. |
| **TLS & Reverse Proxy** | `expressApp.set('trust proxy', 1)` in [`main.ts`](../apps/api/src/main.ts) | **Partial / Missing Artifacts** | API assumes external TLS termination (`X-Forwarded-For`, `X-Forwarded-Proto`), but repo has no checked-in Nginx reverse-proxy config (`nginx.conf` / TLS template) enforcing HTTPS 301 redirect, HSTS, or body size caps. |
| **Database Network Isolation & Pooling** | [`docker-compose.yml`](../docker-compose.yml) (dev-only) & live PostgreSQL `16` (`SHOW` inspected) | **Partial / Missing Prod Config** | Dev Compose publishes `${POSTGRES_PORT:-5433}:5432` to host. Live DB settings: `max_connections=100`, `shared_buffers=128MB`, `work_mem=4MB`, `wal_level=replica`, `11 MB` DB size. Missing: isolated internal-network `docker-compose.prod.yml` with zero host DB port exposure and explicit Prisma `connection_limit` / `pool_timeout` configuration in `.env.example`. |
| **Container & Build Architecture** | `npm --workspace=@tala/api run build` & `npm run build:web` | **Partial / Missing Containers** | Static Vite SPA builds cleanly (`sourcemap: false`, zero `.map` files) and NestJS compiles cleanly to `dist/main.js`, but repo has no `.dockerignore`, multi-stage `Dockerfile.api`, or `Dockerfile.web`. |
| **Health, Readiness & Shutdown** | [`health.controller.ts`](../apps/api/src/health/health.controller.ts), [`prisma.service.ts`](../apps/api/src/prisma/prisma.service.ts), [`main.ts`](../apps/api/src/main.ts) | **Partial** | `GET /api/v1/health` and `GET /api/v1/health/db` (`SELECT 1`), `app.enableShutdownHooks()`, and `PrismaService.onModuleDestroy` (`$disconnect()`) work cleanly. Missing: `APP_VERSION` / `environment` build tags in health payloads and `X-App-Version` header. |
| **Observability & Correlation IDs** | [`global-exception.filter.ts`](../apps/api/src/common/global-exception.filter.ts), [`audit.service.ts`](../apps/api/src/audit/audit.service.ts) | **Partial / Gaps Found** | `GlobalExceptionFilter` sanitizes DB/internal 500 errors and masks sensitive JSON fields; `AuditService` logs `AUDIT_LOG_PERSIST_FAILED`. **Missing**: `X-Request-Id` correlation IDs end-to-end, structured Auth (`401`) / RBAC (`403`) rejection logs, explicit `POS_CHECKOUT_FAILED` telemetry, and `requestId` attached to error responses/logs. |
| **Background Jobs** | Inspected `apps/api/src/` & `prisma/` | **Verified N/A (Synchronous)** | Zero `@Cron`, `ScheduleModule`, or `BullMQ` workers exist inside `@tala/api`. Recurring expense generation (`POST /api/v1/recurring-expenses/generate`) runs synchronously on request; scheduled DB backups execute externally via OS cron. |
| **Backup Reliability & Alerts** | [`backup-postgres.sh`](../scripts/backup-postgres.sh), [`restore-postgres.sh`](../scripts/restore-postgres.sh) | **Partial** | AES-256-CBC + PBKDF2 encryption, SHA-256 manifests, 14d local retention, and `--verify-isolated` non-destructive drill work cleanly. **Missing**: atomic lock guard against overlapping runs, off-site replication hook (`BACKUP_OFFSITE_TARGET`), and failure webhook alerting (`ALERT_WEBHOOK_URL`). |
| **Migrations & Rollback** | `3` Prisma SQL migrations in `prisma/migrations/` | **Implemented (Docs Expanded)** | `init_tala_erp`, `phase_g_finance`, `phase_h_bi_indexes` use non-destructive forward migrations. Requires documented forward-fix policy and automated pre-deploy backup hook in deployment runbook. |
| **Post-Deploy Smoke Verification** | Manual ad-hoc checks only | **Missing** | No reproducible post-deploy HTTP smoke test script validating live endpoints, headers, login, POS read, dashboard, and logout cleanly. |

---

## 2. Phase K Remediation Plan (Non-Invasive Infrastructure & Observability Hardening)

To close every verified operational gap without changing ERP domain rules or adding unnecessary business modules:
1. **Observability & Versioning (`Task 3` & `Task 4`)**:
   - Add `RequestContextMiddleware` propagating/generating `X-Request-Id` and `X-App-Version`, emitting structured JSON telemetry for `AUTH_FAILURE` (`401`), `RBAC_DENIED` (`403`), `POS_CHECKOUT_FAILED` (`/pos/checkout` `>=400`), and `SERVER_ERROR` (`>=500`) — strictly excluding passwords, tokens, `Authorization`, cookies, payment fields, and customer PII.
   - Include `requestId` cleanly in [`global-exception.filter.ts`](../apps/api/src/common/global-exception.filter.ts) logs and sanitized `500` client response JSON, plus `version` and `environment` in `/api/v1/health` and `/api/v1/health/db`.
2. **Production Packaging & Network Isolation (`Task 1` & `Task 2`)**:
   - Add [`.dockerignore`](../.dockerignore), `infra/Dockerfile.api`, `infra/Dockerfile.web`, hardened `infra/nginx/nginx.conf` (SPA + `/api/` reverse proxy + `client_max_body_size 1m` + security headers + TLS production server block), and `docker-compose.prod.yml` (internal-only PostgreSQL network, explicit `max_connections=100`, resource limits, log rotation, non-root API/Web containers).
   - Document Prisma `connection_limit` / `pool_timeout` settings in [`.env.example`](../.env.example).
3. **Backup Off-Site Replication, Locking & Alerting (`Task 2`)**:
   - Upgrade [`backup-postgres.sh`](../scripts/backup-postgres.sh) with atomic `mkdir` run lock, optional off-site sync (`BACKUP_OFFSITE_CMD`), empty/corrupt archive assertion, and `ALERT_WEBHOOK_URL` webhook notification on failure without exposing keys or credentials.
4. **Post-Deployment Smoke Test (`Task 4`)**:
   - Add `scripts/smoke-test.sh` executing non-destructive health, readiness, header, auth, POS read, dashboard, and logout verification against a live API/proxy target.

