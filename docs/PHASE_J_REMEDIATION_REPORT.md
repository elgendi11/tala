# TALA ERP — Phase J Security Remediation & Production Readiness Report

**Phase**: Phase J — Full Security Audit & Production Readiness (Phases A–I)  
**Date**: 2026-11-26  
**Related Deliverables**:
- Security Audit: [`PHASE_J_SECURITY_AUDIT.md`](./PHASE_J_SECURITY_AUDIT.md)
- Production Deployment Runbook: [`PRODUCTION_DEPLOYMENT_RUNBOOK.md`](./PRODUCTION_DEPLOYMENT_RUNBOOK.md)
- Database Backup & Restore Runbook: [`DATABASE_BACKUP_RESTORE_RUNBOOK.md`](./DATABASE_BACKUP_RESTORE_RUNBOOK.md)

---

## 1. Executive Summary & Remediation Coverage

All **1 CRITICAL** (`SEC-01`) and **6 application/operational HIGH** findings (`SEC-02` through `SEC-07`), along with **3 MEDIUM** (`SEC-09`, `SEC-10`, `SEC-12`) and **1 LOW** (`SEC-13`) findings identified in [`PHASE_J_SECURITY_AUDIT.md`](./PHASE_J_SECURITY_AUDIT.md), were remediated in code, configuration, or operational scripts without rebuilding existing modules or compromising authentication/financial integrity.  

`SEC-08` (transitive NestJS v10 dependency advisories), `SEC-11` (shared global merchant directory scope), and `SEC-14` (frontend local settings state) are explicitly mitigated and documented below with honest boundaries rather than masked.

---

## 2. Finding-by-Finding Status & Evidence Matrix

| ID | Severity | Status | Fix / Mitigation Applied & File Evidence |
|---|---|---|---|
| **SEC-01** | **CRITICAL** | **Remediated** | Implemented [`env-validation.ts`](../apps/api/src/common/env-validation.ts) (`isWeakOrPlaceholderSecret`, `resolveJwtAccessSecret`, `validateProductionConfig`) rejecting missing secrets, `< 32` char strings, placeholders (`CHANGE_ME`, `dev-only`, `secret-change-me`), or `CORS_ORIGIN=*` in `production`/`staging`. Updated [`auth.module.ts`](../apps/api/src/auth/auth.module.ts), [`jwt.strategy.ts`](../apps/api/src/auth/strategies/jwt.strategy.ts), [`main.ts`](../apps/api/src/main.ts), and [`docker-compose.yml`](../docker-compose.yml) (`POSTGRES_PASSWORD:?POSTGRES_PASSWORD must be configured`). |
| **SEC-02** | **HIGH** | **Remediated** | Enforced `storeId: actor.storeId` on `purchaseInvoice` queries in `createPayment` and `createReturn` inside [`purchase-finance.service.ts`](../apps/api/src/purchasing/purchase-finance.service.ts), and validated `cashShift` (`storeId`, `status: 'OPEN'`, recording `performedById: actor.id`) on cash supplier payments. |
| **SEC-03** | **HIGH** | **Remediated** | Updated [`cash-shifts.service.ts`](../apps/api/src/cash-shifts/cash-shifts.service.ts) `recordMovement` to validate caller-supplied `dto.approvedById` against active users in `actor.storeId` holding `SUPER_ADMIN`, `OWNER`, `STORE_MANAGER`, `cash_shifts:approve_variance`, or `cash_shifts:edit` (`403 Forbidden` otherwise). |
| **SEC-04** | **HIGH** | **Remediated** | Added `SAFE_MEDIA_URL_REGEX` (`/^(https?:\/\/[^\s"'<>]+|\/uploads\/[^\s"'<>]+)$/i`, max length 512) to `attachmentUrl` / `imageUrl` / `url` DTOs in [`finance.dto.ts`](../apps/api/src/finance/dto/finance.dto.ts) and [`products.dto.ts`](../apps/api/src/products/dto/products.dto.ts), blocking `javascript:` and `data:` XSS URI injections at `ValidationPipe`. |
| **SEC-05** | **HIGH** | **Remediated** | Added `assertSameOriginCookieSafety` checking `Sec-Fetch-Site === 'cross-site'` and strict `Origin` allowlist on cookie endpoints (`/refresh`, `/logout`, `/logout-all`) in [`auth.controller.ts`](../apps/api/src/auth/auth.controller.ts); set production default `COOKIE_SAMESITE=strict` with `HttpOnly; Secure; path=/api/v1/auth`; cleared refresh cookies on `changePassword`; removed `refreshTokenStore` from JS memory in [`apiClient.ts`](../apps/web/src/services/apiClient.ts) (browser relies strictly on `credentials: 'include'`). *(Note: `/login` and `/refresh` continue returning JSON `refreshToken` for API/CLI test clients; browser code never reads or persists it.)* |
| **SEC-06** | **HIGH** | **Remediated** | Enabled `expressApp.set('trust proxy', 1)` in [`main.ts`](../apps/api/src/main.ts) for proxy-forwarded rate-limiting/audit IPs, and added per-account brute-force lockout (`MAX_FAILED_LOGIN_ATTEMPTS = 5`, `LOGIN_LOCKOUT_MS = 15 * 60 * 1000`, `AUTH_ACCOUNT_LOCKED` audit log + `429`) in [`auth.service.ts`](../apps/api/src/auth/auth.service.ts). *(Note: lockout map is in-memory per API instance; single-replica safe today, Redis recommended before horizontal API scaling.)* |
| **SEC-07** | **HIGH** | **Remediated** | Added public liveness (`GET /api/v1/health`) and PostgreSQL readiness (`GET /api/v1/health/db` -> `SELECT 1`, `200`/`503`) in [`health.controller.ts`](../apps/api/src/health/health.controller.ts), global error sanitizer & secret-redacting structured logger in [`global-exception.filter.ts`](../apps/api/src/common/global-exception.filter.ts), graceful shutdown hooks, and encrypted PostgreSQL backup + isolated restore scripts ([`backup-postgres.sh`](../scripts/backup-postgres.sh), [`restore-postgres.sh`](../scripts/restore-postgres.sh)). |
| **SEC-08** | **HIGH** | **Mitigated (Open Upgrade)** | Enforced `1mb` Express body limits (`json` and `urlencoded`) in [`main.ts`](../apps/api/src/main.ts) and confirmed zero `multer` upload routes exist in `@tala/api`; disabled Swagger in `NODE_ENV=production`. Remaining NestJS v10 transitive advisories require a semver-major upgrade to NestJS v12 (`npm audit` details in Section 4). |
| **SEC-09** | **MEDIUM** | **Remediated** | Gated Swagger `/api/docs` in [`main.ts`](../apps/api/src/main.ts) to `NODE_ENV !== 'production' \|\| ENABLE_SWAGGER === 'true'`. |
| **SEC-10** | **MEDIUM** | **Remediated** | Explicitly set `build: { sourcemap: false }` in [`vite.config.ts`](../apps/web/vite.config.ts) (verified zero `.map` files emitted) and hardened `helmet` (`referrerPolicy: 'no-referrer'`, `crossOriginResourcePolicy: 'same-origin'`) + strict origin-array CORS callback in [`main.ts`](../apps/api/src/main.ts). |
| **SEC-11** | **MEDIUM** | **Documented Scope** | `Product`, `Supplier`, and `Customer` act as shared merchant catalogs while operational/financial entities scope strictly by `storeId`. Documented single-merchant DB cluster requirement in [`PRODUCTION_DEPLOYMENT_RUNBOOK.md`](./PRODUCTION_DEPLOYMENT_RUNBOOK.md). |
| **SEC-12** | **MEDIUM** | **Remediated** | Validated optional `supplierId` existence in `ExpensesService.createExpense` ([`expenses.service.ts`](../apps/api/src/finance/expenses.service.ts)) and added structured `AUDIT_LOG_PERSIST_FAILED` logging in [`audit.service.ts`](../apps/api/src/audit/audit.service.ts). |
| **SEC-13** | **LOW** | **Remediated** | Replaced `Math.random()` reference suffixes with `crypto.randomInt`. |
| **SEC-14** | **LOW** | **Documented Open** | [`SettingsModule.tsx`](../apps/web/src/modules/SettingsModule.tsx) edits boutique preferences in React local state pending a future persisted `StoreSettings` endpoint. Authoritative POS tax/pricing calculation remains backend-enforced in PostgreSQL (`TaxRule` / `Store`). |
| **SEC-15** | **INFO** | **Verified** | Preserved Argon2id password hashing, SHA-256 single-use refresh token rotation & reuse revocation, global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`, parameterized `Prisma.sql`, `decimal.js`, `FOR UPDATE` inventory/payment locking, CSV formula sanitization, and zero `dangerouslySetInnerHTML`/`localStorage` tokens. |

---

## 3. Automated Security, Regression & Real PostgreSQL Verification Results

All checks below executed cleanly after the final code/script changes:

1. **Prisma Schema Validation (`npm run prisma:validate`)**: Exit `0` — `prisma/schema.prisma` valid.
2. **Backend Build (`npm --workspace=@tala/api run build`)**: Exit `0` — TypeScript compilation clean.
3. **Frontend Typecheck & Production Build (`npm run typecheck:web && npm run build:web`)**: Exit `0` — `1615 modules transformed`, `dist/index.html 0.78 kB`, `dist/assets/index-Cwym1_e8.css 16.70 kB`, `dist/assets/index-DQ3TDOgb.js 427.09 kB` (`2.86s`); verified `apps/web/dist/assets` contains zero `.map` files.
4. **Unit & Security Control Suite (`npm --workspace=@tala/api test`)**:
   - **8 suites passed, 62 tests passed, 0 failed** (`12.933 s`):
     `phase-j-security.spec.ts` (`6.55 s`), `dashboard.spec.ts`, `auth.spec.ts`, `finance.spec.ts`, `sales.spec.ts`, `purchasing.spec.ts`, `reports.spec.ts`, `inventory.spec.ts`.
   - Verified SEC-01 fatal production startup guards, SEC-02 cross-store supplier payment rejection (`404`), SEC-03 spoofed `approvedById` rejection (`403`), SEC-04 `javascript:`/`data:` URI rejection (`400`), SEC-05 cross-origin cookie refresh block (`403`), SEC-06 5-attempt login lockout (`429`), SEC-07 internal SQL error redaction (`500` -> generic message) and `/api/v1/health` + `/api/v1/health/db` (`200`/`503`).
5. **Real PostgreSQL 16 Integration & Concurrent Load Suite (`npm --workspace=@tala/api run test:pg`)**:
   - **5 suites passed, 38 tests passed, 0 failed** (`23.78 s`):
     `phase-j-load.postgres.e2e-spec.ts` (`13.495 s`), `dashboard.postgres.e2e-spec.ts`, `reports.postgres.e2e-spec.ts`, `finance.postgres.e2e-spec.ts`, `sales.postgres.e2e-spec.ts`.

### Measured Concurrency Benchmark Results (`phase-j-load.postgres.e2e-spec.ts` on Local PostgreSQL 16)

| Scenario | Concurrent Requests | Succeeded | Failed | Total Time (ms) | Avg (ms) | P95 (ms) | Max (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `POS_CHECKOUT_CONCURRENT_20` | 20 | 20 | 0 | 819 | 757.40 | 818 | 818 |
| `POS_PRODUCT_SEARCH_25` | 25 | 25 | 0 | 297 | 276.16 | 296 | 297 |
| `INVENTORY_BI_QUERY_20` | 20 | 20 | 0 | 486 | 430.45 | 486 | 486 |
| `FINANCIAL_PROFITABILITY_15` | 15 | 15 | 0 | 208 | 174.73 | 208 | 208 |
| `DASHBOARD_CONTROL_CENTER_15` | 15 | 15 | 0 | 1214 | 1142.67 | 1214 | 1214 |

*(Measured on single-node macOS host + Docker `postgres:16-alpine` over `localhost:5433`; demonstrates zero deadlocks/errors under 15–25 concurrent in-flight requests.)*

6. **Encrypted PostgreSQL Backup & Non-Destructive Isolated Restore Verification**:
   - Executed `./scripts/backup-postgres.sh ./backups` followed by `./scripts/restore-postgres.sh <latest>.dump.enc --verify-isolated`:
   - `BACKUP_OK file=./backups/tala_erp_20261125T210611Z.dump.enc size_bytes=163920 retention_days=14`
   - `RESTORE_VERIFICATION_OK isolated_db=tala_erp_restore_verify_1795640772`
   - Restored table verification counts: `migrations=3`, `stores=1`, `roles=7`, `permissions=140`. Production `tala_erp` untouched.

---

## 4. Dependency Security Audit (`npm audit`)

- `npm audit --omit=dev` (production dependencies across `@tala/api` and `@tala/web`):
  - **11 vulnerabilities (`0 critical, 7 high, 4 moderate`)**.
- `npm audit` (all workspace dependencies including dev tooling):
  - **12 vulnerabilities (`0 critical, 7 high, 5 moderate`)** (`@nestjs/testing` adds the 5th moderate).
- `npm audit fix` (without `--force`) reported `up to date, audited 517 packages`. Resolving the transitive advisories (`@nestjs/core <=11.1.17`, `@nestjs/platform-express <=11.1.14`, `@nestjs/swagger <=11.2.6`, `@nestjs/config <=4.0.3`, `body-parser <=1.20.8`, `multer <=2.4.0`, `lodash <=4.17.23`, `js-yaml 4.0.0-4.3.1`, `qs 2.2.5-6.16.0`, `file-type 13.0.0-21.3.1`) automatically requires `npm audit fix --force`, upgrading NestJS to `@nestjs/*@12.x` (breaking major version change).
- **Risk Exposure Assessment**:
  - `multer` (high): **Not reachable** — TALA API has zero multipart/file upload controllers.
  - `js-yaml` (high): Reduced exposure — Swagger `/api/docs` is disabled when `NODE_ENV=production` (`ENABLE_SWAGGER=false`).
  - `body-parser` (high) & `qs` (moderate): Bounded by explicit `1mb` JSON/URL request limits in [`main.ts`](../apps/api/src/main.ts) and reverse-proxy `client_max_body_size 1m`; plan dedicated NestJS v11/v12 maintenance window post-launch.

---

## 5. Production Readiness Verdict

### Verdict: **CONDITIONAL GO — Production-Ready with Enforced Infrastructure Prerequisites**

TALA ERP Phases A–J pass all functional, financial integrity, RBAC, concurrency, error sanitization, and backup/restore verification gates for **single-merchant multi-branch luxury retail deployment** once the deployment operator enforces these mandatory pre-cutover controls:

1. **TLS Reverse Proxy**: Terminate HTTPS (`TLS 1.2/1.3`, HTTP->HTTPS redirect, HSTS, `1m` body cap, `X-Forwarded-For` / `X-Forwarded-Proto`) in front of `@tala/api` (`trust proxy = 1`) and isolate PostgreSQL (`5432`/`5433`) from public networks.
2. **Production Secrets & CORS**: Provision distinct 64-byte secrets for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, strong `POSTGRES_PASSWORD`, `BACKUP_ENCRYPTION_KEY`, and exact origin URL(s) in `CORS_ORIGIN` (no placeholders, no `*`, `ENABLE_SWAGGER=false`).
3. **Automated Off-Site Backups & Monitoring**: Schedule daily `scripts/backup-postgres.sh` with off-site replication, weekly `scripts/restore-postgres.sh --verify-isolated` drills, and active alerts on `/api/v1/health/db`, `UNHANDLED_API_ERROR`, and `AUDIT_LOG_PERSIST_FAILED`.
4. **Tracked Post-Launch Roadmap**:
   - Schedule breaking NestJS v10 -> v12 dependency upgrade (`SEC-08`).
   - Move `AuthService` brute-force lockout state from in-memory map to Redis before scaling beyond 1 API instance (`SEC-06`).
   - Add persisted `StoreSettings` API if runtime VAT/boutique-profile editing from [`SettingsModule.tsx`](../apps/web/src/modules/SettingsModule.tsx) is needed (`SEC-14`).

