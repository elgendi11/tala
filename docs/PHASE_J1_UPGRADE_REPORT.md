# TALA ERP — Phase J.1 Dependency Security Remediation & NestJS v12 Upgrade Report

**Date**: 2026-11-26  
**Runtime**: Node.js `v24.15.0` | npm `11.12.1`  
**Audit Companion**: [`PHASE_J1_DEPENDENCY_AUDIT.md`](./PHASE_J1_DEPENDENCY_AUDIT.md)  
**Parent Report**: [`PHASE_J_REMEDIATION_REPORT.md`](./PHASE_J_REMEDIATION_REPORT.md) (`SEC-08` closed by this upgrade)

---

## 1. Upgrade Summary (Before vs. After)

| Verification Metric | Pre-Upgrade Baseline (`NestJS v10`) | Post-Upgrade Result (`NestJS v12`) |
|---|---|---|
| `npm audit --omit=dev` (Production) | **11 vulnerabilities** (`7 high, 4 moderate, 0 critical`) | **0 vulnerabilities** (`0 critical, 0 high, 0 moderate`) |
| `npm audit` (Full Workspace incl. Dev) | **12 vulnerabilities** (`7 high, 5 moderate, 0 critical`) | **0 vulnerabilities** (`0 critical, 0 high, 0 moderate`) |
| Install Method | Legacy `10.4.22` | Standard `npm install` + `npm dedupe` (**zero `--force`, zero `--legacy-peer-deps`**) |
| Node Runtime Requirement | Node `>= 18` | Node `>= 20.19` / `>= 22.12` (`v24.15.0` verified with native `require(esm)`) |

---

## 2. Package Version Changes Applied

Updated [`apps/api/package.json`](../apps/api/package.json) and regenerated lockfile cleanly:

| Package | Pre-Upgrade | Post-Upgrade (`npm ls`) | Notes |
|---|---|---|---|
| `@nestjs/common` | `10.4.22` | **`12.6.2`** | Pulls patched `file-type@22.3.0` |
| `@nestjs/core` | `10.4.22` | **`12.6.2`** | Resolves `GHSA-36xv-jgw5-4q75` (`<=11.1.17`) |
| `@nestjs/platform-express` | `10.4.22` | **`12.6.2`** | Pulls `express@5.3.0` (`body-parser@2.4.0`, `qs@6.17.1`), `multer@2.5.0` |
| `@nestjs/config` | `3.3.0` | **`12.1.1`** | Replaces `lodash` completely with `es-toolkit` |
| `@nestjs/swagger` | `7.4.2` | **`12.1.2`** | Pulls `js-yaml@5.5.0`, `@nestjs/mapped-types@12.0.1`, replaces `lodash` |
| `@nestjs/jwt` | `10.2.0` | **`12.0.5`** | Stricter `JwtSignOptions['expiresIn']` typing |
| `@nestjs/passport` | `10.0.3` | **`12.0.2`** | Compatible with `@nestjs/common@12.6.2` & `passport@0.7.0` |
| `@nestjs/throttler` | `6.8.0` (range `^6.2.1`) | **`6.8.0`** (range `^6.8.0`) | Explicit NestJS v12 peer alignment |
| `@nestjs/testing` *(dev)* | `10.4.22` | **`12.6.2`** | Matches runtime `@nestjs/core` & `@nestjs/platform-express` |
| `@types/express` *(dev)* | `4.17.25` (range `^4.17.21`) | **`5.0.6`** (range `^5.0.6`) | Matches `express@5.3.0` request/response types |

> Notice: A stale dev copy of `js-yaml@3.15.2` nested deeply under `ts-jest` -> `@jest/transform` -> `babel-plugin-istanbul` -> `@istanbuljs/load-nyc-config` remains only as an internal dev/coverage config parser and reports `0` advisories under `npm audit`. No `lodash` remains in production runtime trees.

---

## 3. Code & Test Configuration Changes Required for NestJS v12 / Express 5

1. **`@nestjs/jwt@12` Option Typing** ([`auth.module.ts`](../apps/api/src/auth/auth.module.ts), [`auth.service.ts`](../apps/api/src/auth/auth.service.ts)): Typed `expiresIn` values cleanly as `JwtSignOptions['expiresIn']` to satisfy `@nestjs/jwt@12`'s `ms.StringValue | number` signature without altering runtime `15m` expiration behavior.
2. **CORS Callback Typing** ([`main.ts`](../apps/api/src/main.ts)): Added explicit `(origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void)` parameter types for `app.enableCors(...)`.
3. **NestJS v12 Pure-ESM Compatibility with Jest VM** ([`jest.config.js`](../apps/api/jest.config.js), [`jest-esm.transformer.js`](../apps/api/jest-esm.transformer.js)):
   - NestJS v12 publishes `"type": "module"` ESM packages containing `createRequire(import.meta.url)`.
   - Verified production CJS build (`apps/api/dist/app.module.js` and all NestJS v12 packages) loads cleanly in Node `v24.15.0` via native `require(esm)` without modifying `tsconfig.json` `module: "CommonJS"` or application business logic.
   - Configured Jest `transformIgnorePatterns` and [`jest-esm.transformer.js`](../apps/api/jest-esm.transformer.js) (for test execution only) to compile ESM `@nestjs/*` and `file-type`/`es-toolkit` `.js` files cleanly under `ts-jest` while preserving file-relative `require()` resolution.

---

## 4. Full Post-Upgrade Verification Results

All checks below ran after the final dependency and test-config changes:

1. **Dependency & Secret Verification**:
   - `npm audit --omit=dev`: **`found 0 vulnerabilities`** (exit `0`).
   - `npm audit`: **`found 0 vulnerabilities`** (exit `0`).
   - Dependency tree (`npm ls ... --all`): Single deduplicated `@nestjs/*@12.6.2`, `express@5.3.0`, `body-parser@2.4.0`, `multer@2.5.0`, `qs@6.17.1`, `js-yaml@5.5.0`, `file-type@22.3.0` (`0` duplicate `@nestjs/common@10.x`/`core@10.x`).
   - Secret scan across `apps/api/src`, `apps/web/src`, `scripts/`: `NO_HARDCODED_SECRETS_FOUND`.
2. **Schema & Build Verification**:
   - `npm run prisma:validate`: **Passed** (`prisma/schema.prisma` valid).
   - `npm --workspace=@tala/api run build`: **Passed** (`0` TS errors; verified `apps/api/dist` contains only compiled `src/` JS modules).
   - `npm run typecheck:web && npm run build:web`: **Passed** (`1615` modules built in `2.50s`, `dist/assets/index-DQ3TDOgb.js 427.09 kB`, zero `.map` files in `apps/web/dist/assets`).
   - Node `v24.15.0` CJS module load check via `createRequire`: Loaded `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `@nestjs/config`, `@nestjs/swagger`, `@nestjs/jwt`, `@nestjs/passport`, `@nestjs/throttler`, `@nestjs/testing`, and compiled `./dist/app.module.js` cleanly.
3. **API Unit, Auth, RBAC & Security Suites (`npm --workspace=@tala/api test`)**:
   - **8 suites passed, 62 tests passed, 0 failed** (`16.323 s`):
     `sales.spec.ts`, `purchasing.spec.ts`, `finance.spec.ts`, `inventory.spec.ts`, `auth.spec.ts`, `dashboard.spec.ts`, `reports.spec.ts`, `phase-j-security.spec.ts`.
4. **Real PostgreSQL 16 Integration & Concurrency Suites (`npm --workspace=@tala/api run test:pg`)**:
   - **5 suites passed, 38 tests passed, 0 failed** (`23.918 s`):
     `finance.postgres.e2e-spec.ts`, `reports.postgres.e2e-spec.ts`, `sales.postgres.e2e-spec.ts`, `dashboard.postgres.e2e-spec.ts`, `phase-j-load.postgres.e2e-spec.ts`.

### Post-Upgrade Concurrency Benchmark (`phase-j-load.postgres.e2e-spec.ts`)

| Scenario | Concurrent Requests | Succeeded | Failed | Total Time (ms) | Avg (ms) | P95 (ms) | Max (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `POS_CHECKOUT_CONCURRENT_20` | 20 | 20 | 0 | 561 | 539.65 | 561 | 561 |
| `POS_PRODUCT_SEARCH_25` | 25 | 25 | 0 | 178 | 156.88 | 177 | 177 |
| `INVENTORY_BI_QUERY_20` | 20 | 20 | 0 | 144 | 131.10 | 144 | 144 |
| `FINANCIAL_PROFITABILITY_15` | 15 | 15 | 0 | 124 | 94.40 | 124 | 124 |
| `DASHBOARD_CONTROL_CENTER_15` | 15 | 15 | 0 | 884 | 843.67 | 883 | 883 |

5. **Post-Upgrade Backup & Isolated Restore Verification**:
   - `BACKUP_OK file=./backups/tala_erp_20261125T211950Z.dump.enc size_bytes=163920 retention_days=14`
   - `RESTORE_VERIFICATION_OK isolated_db=tala_erp_restore_verify_1795641591` (`migrations=3`, `stores=1`, `roles=7`, `permissions=140`; live `tala_erp` untouched).

---

## 5. Acceptance Criteria Sign-Off

- Zero HIGH/CRITICAL/MODERATE production or dev dependency vulnerabilities remain (`npm audit --omit=dev` = `0`, `npm audit` = `0`).
- Zero `--force` or `--legacy-peer-deps` flags used; single clean deduplicated dependency graph.
- Security hardening settings, auth/refresh rotation, CSRF checks, RBAC/cross-store isolation, and validation rules preserved without weakening.
- Production builds (`@tala/api` + `@tala/web`), all 62 unit/security tests, all 38 PostgreSQL integration/concurrency tests, and encrypted backup/restore drills passed after upgrade.
- **Deployment prerequisite note**: Target Node.js runtime must be `>= 20.19.0` or `>= 22.12.0` (verified on `v24.15.0`) to support `@nestjs/swagger@12.1.2` engines and native CommonJS `require(esm)` loading of NestJS v12 ESM packages alongside the TLS reverse proxy and secret requirements in [`PRODUCTION_DEPLOYMENT_RUNBOOK.md`](./PRODUCTION_DEPLOYMENT_RUNBOOK.md).

