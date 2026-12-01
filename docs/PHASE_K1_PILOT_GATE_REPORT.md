# TALA ERP — Phase K.1: Pilot Gate & Production Readiness Audit Report

**Audit Type:** Independent ERP Production Readiness & Pilot Gate Audit  
**Initial K.1 Audit:** 2026-11-26  
**Post-Simplification Reassessment:** 2026-11-26  
**Target Store Configuration:** `CAI-01` (`tala_erp` DB: `defaultTaxRate = 0.1400` pre-simplification row awaiting authorized `PATCH /v1/settings` confirmation; `users = 0`, `products = 0`, `sales_invoices = 0`)  
**Final Pilot Gate Decision:** **NO-GO**

---

## 1. Executive Summary

Phase K produced production Dockerfiles, Nginx templates, backup/restore scripts, and hardening controls, and the subsequent **Simplified Retail Business Model** remediation **fully resolved** the Phase K.1 application/accounting defects (`GET /api/v1/reports/sales` Ex-VAT return deduction bug, net return tax calculation, optional `0%` default tax, real `SettingsModule` backend API, removal of hardcoded `14%` & fictional tax ID `310948271600003`, `AuditService` `Decimal` JSON serialization fix, and monorepo `ExpressAdapter` boot fix). Automated verification now passes **`9/9` API unit suites (`64/64` tests)**, **`6/6` real PostgreSQL 16 E2E suites (`41/41` tests)**, API build, and web TypeScript/Vite builds.

However, **reassessment confirms all operational infrastructure blockers remain open**: **none of the production containers are deployed or running**, **TLS/reverse proxy is unconfigured**, **automated off-site backups do not exist**, **no `SUPER_ADMIN` user exists or has an automated/documented CLI bootstrap script** (preventing authorized update of `CAI-01`'s seeded `0.1400` rate and locking out login), and **all 30 manual pilot test cases remain blocked** (local Chrome DevTools MCP was also unavailable to execute live browser DOM verification).

Accordingly, the Pilot Gate verdict remains **NO-GO**.

---

## 2. Summary of Verification Domains (Reassessed 2026-11-26)

### 2.1 Actual Deployment Verification — **FAIL (NOT DEPLOYED)**
Full details: [`docs/PHASE_K1_DEPLOYMENT_EVIDENCE.md`](./PHASE_K1_DEPLOYMENT_EVIDENCE.md).
- Reassessed `docker ps -a` and `docker images`: only the **development** database container `tala-erp-postgres` (`0.0.0.0:5433->5432`) is running; zero `tala` API/web images exist (`tala-erp-postgres-prod`, `tala-erp-api-prod`, `tala-erp-migrate-prod`, `tala-erp-web-prod` not deployed); `.env.production` is still missing (`ls: .env.production: No such file or directory`).
- Active `.env` remains configured for `NODE_ENV=development` (`CORS_ORIGIN=http://localhost:5173`, `DEFAULT_VAT_RATE=0`).
- `tala_erp` DB holds structural seed plus migration `20261126080000_simplify_retail_tax_defaults` (`stores=1`, `roles=7`, `permissions=140`, **`users=0`, `products=0`, `sales_invoices=0`, `purchase_orders=0`, `audit_logs=0`**).
- **Important Boot Fix Verified (`2026-11-26`):** Compiled `node apps/api/dist/main.js` failed in npm-workspace layout until `apps/api/src/main.ts` was updated to pass `new ExpressAdapter()` explicitly; booted cleanly after fix.

### 2.2 Backup Automation & Restore Verification — **FAIL (NOT AUTOMATED / NO OFF-SITE)**
Full details: [`docs/PHASE_K1_BACKUP_VERIFICATION.md`](./PHASE_K1_BACKUP_VERIFICATION.md).
- Reassessed `crontab -l`: still empty (`crontab: no crontab for mahmoudelgendi`).
- `BACKUP_OFFSITE_CMD`, `ALERT_WEBHOOK_URL`, `BACKUP_ENCRYPTION_KEY`, and `PG_CONTAINER=tala-erp-postgres-prod` remain absent from `.env`.
- `./backups/` contains the 3 prior manual local encrypted archives (dev schema prior to migration `20261126080000_simplify_retail_tax_defaults`).
- **Non-destructive isolated restore drill (`2026-11-26`):** `restore-postgres.sh ./backups/tala_erp_20261125T214817Z.dump.enc --verify-isolated` passed earlier (`migrations=3`, `stores=1`, `roles=7`, `permissions=140`); not re-run since automation & off-site storage remain unconfigured.

---

## 3. SUPER_ADMIN Bootstrap Security Audit — **BLOCKED (Control Soundness Verified, Bootstrap Script Missing)**

| Security Control | Status | Observed Evidence |
|---|---|---|
| No hardcoded default password | **Verified** | `prisma/seed.ts` creates `0` users (`users = 0` confirmed in live `tala_erp`). |
| No public bootstrap endpoint | **Verified** | All `/api/v1/users*` and `/api/v1/settings` routes require JWT + permissions; no unauthenticated bootstrap endpoint exists. |
| Strong password hashing & policy | **Verified** | Argon2id (`memoryCost=65536`, `timeCost=3`, `parallelism=1`) + `PASSWORD_POLICY_REGEX`. |
| Privilege escalation & audit logging | **Verified** | `UsersService` enforces role escalation checks; `AuditService` fixed (`2026-11-26`) to serialize `Decimal` & `Date` fields cleanly. |
| **One-time controlled admin creation** | **BLOCKER (Missing)** | **No CLI bootstrap script** exists in `package.json` or `scripts/`, leaving `tala_erp` at `users = 0`. Without an initial `OWNER`/`SUPER_ADMIN`, nobody can log in or adjust `CAI-01.store_settings.defaultTaxRate` (`0.1400` → `0`) through `PATCH /api/v1/settings`. |

---

## 4. Tax Configuration & Retail Accounting Audit — **VERIFIED (Application Code Fixed & PG-Tested; `CAI-01` Row Pending Authorized Update)**

Full verification details: [`docs/TALA_FINAL_SIMPLIFICATION_VERIFICATION.md`](./TALA_FINAL_SIMPLIFICATION_VERIFICATION.md), [`docs/TALA_SIMPLIFICATION_AUDIT.md`](./TALA_SIMPLIFICATION_AUDIT.md), and [`docs/PHASE_K1_TAX_AUDIT.md`](./PHASE_K1_TAX_AUDIT.md).

- **Resolved Blocker #4 Issues:**
  1. `SalesReturnsService.getSalesReport()` (`GET /api/v1/reports/sales`) and `BiSalesProfitService` now calculate `returnsExVat` and `returnTax` proportionally, achieving exact parity across all 5 reporting/dashboard endpoints.
  2. Default tax disabled (`defaultTaxRate = 0`, `Product.isTaxable = false`, `Product.taxRate = 0`, `DEFAULT_VAT_RATE = 0`) across `prisma/schema.prisma`, non-destructive migration `20261126080000_simplify_retail_tax_defaults`, `prisma/seed.ts`, and `CreateProductDto`/`ProductsService` (inheriting store default only when configured `> 0`).
  3. Implemented real audited `SettingsModule` (`GET /v1/settings`, `GET /v1/settings/fiscal`, `PATCH /v1/settings`), wired `SettingsModule.tsx` & `ProductsModule.tsx` tax controls, and removed `310948271600003`, `(14%)` UI labels, and fake initial notifications (`apps/web/dist/` verified clean).
- **Remaining DB State Note:** Pre-existing `CAI-01` row in `tala_erp` still holds `defaultTaxRate = 0.1400` (`0` invoices/products untouched) until updated through the authorized Settings API once `SUPER_ADMIN` / `OWNER` exists and tax applicability is confirmed.

---

## 5. Pilot Test Plan Execution Status (30 Cases in `docs/PHASE_K_PILOT_TEST_PLAN.md`)

| Execution Bucket | Count | Test Case IDs | Evidence / Explanation |
|---|---:|---|---|
| **Executed and Passed** | **0** | *(None)* | Automated suites expanded (`9/9` unit = `64` tests; `6/6` real PG = `41` tests including product price edits, mixed taxable/non-taxable Cash+Card checkout, partial returns, and 5-engine report parity), **but zero manual UI/HTTPS pilot cases have been executed on a deployed pilot environment** (local Chrome DevTools MCP also failed with `DevToolsActivePort` `ENOENT`). |
| **Executed and Failed** | **0** | *(None)* | No deployed pilot stack available to run manual cases. |
| **Not Executed** *(unblocked)* | **0** | *(None)* | Prerequisite deployed pilot environment does not exist. |
| **Blocked** | **30** | **Sec 1 (5):** `TC-AUTH-01`..`05`<br>**Sec 2 (4):** `TC-INV-01`..`04`<br>**Sec 3 (9):** `TC-POS-01`..`09`<br>**Sec 4 (2):** `TC-RET-01`..`02`<br>**Sec 5 (3):** `TC-PUR-01`..`03`<br>**Sec 6 (2):** `TC-EXP-01`..`02`<br>**Sec 7 (2):** `TC-REP-01`, `TC-DASH-01`<br>**Sec 8 (3):** `TC-OPS-01`..`03` | Blocked by: (1) zero deployed production containers, (2) missing `.env.production` & HTTPS/TLS Nginx proxy, (3) zero user accounts (`users = 0`) & missing bootstrap CLI, (4) missing automated off-site backup cron (`tala-erp-postgres-prod`). |
| **TOTAL** | **30** | | |

---

## 6. Controlled Financial Reconciliation Verification (Updated After Simplification)

- **Live Environment (`tala_erp` DB):** **NOT EXECUTED** (`users = 0`, `products = 0`, `sales_invoices = 0`).
- **Latest Automated PostgreSQL 16 Cycle (`settings.postgres.e2e-spec.ts` Test 2 & Test 3, 2026-11-26):** **EXECUTED & 100% RECONCILED** across all 5 reporting/dashboard engines (`netSales = 670.00`, `taxCollected = 37.00`, `cogs = 310.00`, `grossProfit = 360.00`, shift drawer cash `701.00` & `410.00`, `bankBalance = 196.00 + 200.00`). No accounting discrepancies remain in code.

---

## 7. Final Pilot Gate Decision & Required Pre-Pilot Actions

# **FINAL VERDICT: `NO-GO`**

Code-level accounting and simplification blockers are **resolved and verified**, but **critical operational prerequisites remain unexecuted**:

1. **Deploy Production Stack on Target Host:** Create `.env.production` (`chmod 600`, `NODE_ENV=production`, `connection_limit=20&pool_timeout=10`, HTTPS `CORS_ORIGIN`, `ENABLE_SWAGGER=false`), build Docker images, provision host Nginx + valid TLS certificates, start `postgres`, `migrate`, `api`, and `web`, and verify `HTTPS` cookies + `/api/v1/health/db` + `./scripts/smoke-test.sh`.
2. **Add & Run Controlled `SUPER_ADMIN` Bootstrap + Confirm `CAI-01` Tax Setting:** Bootstrap the initial `SUPER_ADMIN` / `OWNER` cleanly (Argon2id, strong password policy, `AuditLog`), log in, and set `CAI-01` `defaultTaxRate = 0` via `PATCH /api/v1/settings` if tax is disabled for the store.
3. **Operationalize Automated Off-Site Backups:** Configure unattended daily cron for `./scripts/backup-postgres.sh` (`PG_CONTAINER=tala-erp-postgres-prod`), configure `BACKUP_OFFSITE_CMD` & `ALERT_WEBHOOK_URL`, and complete an isolated restore test from an off-site backup after the latest migration.
4. **Execute Live Browser UI & All 30 Pilot Test Cases (`TC-AUTH-01` .. `TC-OPS-03`):** Run interactive Chrome/browser verification (including print preview) and execute [`docs/PHASE_K_PILOT_TEST_PLAN.md`](./PHASE_K_PILOT_TEST_PLAN.md) on the deployed HTTPS pilot stack before opening store registers.
