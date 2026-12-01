# TALA ERP — Pilot Test Execution Results & Browser Verification Matrix

**Date:** 2026-11-26  
**Deployed Pilot URL:** `https://localhost:8443` (`tala-erp-prod`, `APP_VERSION=1.0.0`)  
**Browser Tool Attempted:** Chrome DevTools MCP (`browser` subagent)  
**Pilot Plan Source:** [`docs/PHASE_K_PILOT_TEST_PLAN.md`](./PHASE_K_PILOT_TEST_PLAN.md) (`30` scenarios)

---

## 1. Step 5 — Real Browser Verification Status (`Chrome DevTools`)

Attempted direct connection to `https://localhost:8443/` via Chrome DevTools MCP (`browser` subagent). Connection failed without launching or bypassing Chrome controls:

```text
Could not connect to Chrome. Check if Chrome is running and remote debugging is enabled by going to chrome://inspect/#remote-debugging.
Cause: Could not find DevToolsActivePort for chrome at /Users/mahmoudelgendi/Library/Application Support/Google/Chrome/DevToolsActivePort
Cause: ENOENT: no such file or directory
```

| Interactive Browser Workflow (Step 5) | Live Chrome Status | Automated Backend / PG E2E Equivalent Status |
|---|---|---|
| Login | ❌ **BLOCKED** (`DevToolsActivePort` missing) | ✅ Verified via `smoke-test.sh` over HTTPS (`https://localhost:8443`) + `Set-Cookie: Secure; HttpOnly; SameSite=Strict` |
| Product creation | ❌ **BLOCKED** | ✅ Verified in `settings.postgres.e2e-spec.ts` (PG 16) |
| Product editing | ❌ **BLOCKED** | ✅ Verified price update + `isTaxable=false` persistence + `AuditLog` (`PRODUCT_UPDATED`) in `settings.postgres.e2e-spec.ts` |
| POS checkout | ❌ **BLOCKED** | ✅ Verified in `sales.postgres.e2e-spec.ts` & `settings.postgres.e2e-spec.ts` |
| Mixed payment (`CASH` + `CARD`) | ❌ **BLOCKED** | ✅ Verified (`220 CASH + 200 CARD = 420`) in `settings.postgres.e2e-spec.ts` Test 3 |
| Partial return | ❌ **BLOCKED** | ✅ Verified (`1` unit returned, `110 CASH` refund, ex-tax + tax reversal) in `settings.postgres.e2e-spec.ts` Test 3 |
| Receipt preview and printing | ❌ **BLOCKED** (visual print dialog untested) | ⚠️ React bundle (`apps/web/dist`) verified clean (`0` fictional VAT ID, `0` `(14%)` strings); dynamic `storeName` & `InvoicePreviewModal` prop wiring verified in code |
| Arabic & English switching (RTL/LTR) | ❌ **BLOCKED** (visual layout untested) | ⚠️ `AppContext.tsx` verified setting `lang='ar'` / `dir='rtl'` default & toggling `'en'` / `'ltr'` |
| Cash shift closing | ❌ **BLOCKED** | ✅ Verified (`expectedCash=410, cashDifference=0`) in `settings.postgres.e2e-spec.ts` |

---

## 2. Step 6 — 30 Manual Pilot Test Cases Status (`TC-AUTH-01` .. `TC-OPS-03`)

Strict evidence standard: unexecuted browser tests are **never** marked Passed. Only tests directly executed against the running `tala-erp-prod` HTTPS pilot stack are marked **PASSED**.

### Execution Totals

| Bucket | Count | Scenarios |
|---|---:|---|
| **Executed and Passed** | **3** | `TC-OPS-01`, `TC-OPS-02`, `TC-OPS-03` |
| **Executed and Failed** | **0** | *(None)* |
| **Blocked** | **27** | `TC-AUTH-01`..`05`, `TC-INV-01`..`04`, `TC-POS-01`..`09`, `TC-RET-01`..`02`, `TC-PUR-01`..`03`, `TC-EXP-01`..`02`, `TC-REP-01`, `TC-DASH-01` |
| **TOTAL** | **30** | |

---

### 2.1 Executed & Passed Scenarios (`3 / 30`)

| Test ID | Scenario | Observed Evidence on Live `tala-erp-prod` Stack | Status |
|---|---|---|---|
| **TC-OPS-01** | Liveness, Readiness & Version Headers | Ran `./scripts/smoke-test.sh` against `BASE_URL=https://localhost:8443` with `--cacert infra/nginx/certs/localhost.crt` & `EXPECT_SWAGGER_DISABLED=true`. Verified `/api/v1/health` (`status: ok`, `X-Request-Id`, `X-App-Version: 1.0.0`), `/api/v1/health/db` (`database: up`), `/api/docs` (`HTTP 404`), unauthenticated `/api/v1/auth/me` (`HTTP 401`), and authenticated `login -> me -> pos/products -> dashboard -> logout` (`SMOKE_TEST_OK`). | ✅ **PASSED** |
| **TC-OPS-02** | Audit Trail & Structured Operational Logs (No Secrets) | Inspected `tala-erp-api-prod` logs (`OperationalTelemetry` JSON with `requestId`, `version: 1.0.0`, zero leaked tokens/passwords) and queried `tala-erp-postgres-prod` `audit_logs` confirming `SUPER_ADMIN_BOOTSTRAPPED`, `AUTH_LOGIN_SUCCESS`, `AUTH_LOGOUT`, `AUTH_LOGIN_SUCCESS`, and `SETTINGS_UPDATED` (`storeName="TALA Accessories"`, `taxEnabled=false`). | ✅ **PASSED** *(CLI/API & DB log inspection)* |
| **TC-OPS-03** | Encrypted Backup & Isolated Restore Drill | Ran `scripts/run-scheduled-backup.sh backups/pilot` against `PG_CONTAINER=tala-erp-postgres-prod` (`BACKUP_OK` `164,512` B + `.sha256`), copied archive + `.sha256` to `/tmp/tala_offdir_restore_test_*`, and ran `restore-postgres.sh --verify-isolated` (`RESTORE_VERIFICATION_OK`: `migrations=4, stores=1, roles=7, permissions=140`). *(Note: local archive only; external `BACKUP_OFFSITE_CMD` remains unconfigured.)* | ✅ **PASSED** *(Local container backup & portable isolated restore)* |

---

### 2.2 Blocked Manual UI Scenarios (`27 / 30`)

| Section | Test Case IDs | Count | Blocker Explanation |
|---|---|---:|---|
| **1. Auth, Lockout, RTL & RBAC** | `TC-AUTH-01`, `TC-AUTH-02`, `TC-AUTH-03`, `TC-AUTH-04`, `TC-AUTH-05` | 5 | **Blocked:** Live Chrome UI could not connect (`DevToolsActivePort ENOENT`). Note: API auth, `HttpOnly; Secure; SameSite=Strict` refresh cookie, CORS blocking, and initial `SUPER_ADMIN` login over HTTPS were separately verified via `curl`/`smoke-test.sh`; brute-force lockout & RBAC covered by `phase-j-security.spec.ts`. |
| **2. Products & Inventory** | `TC-INV-01`, `TC-INV-02`, `TC-INV-03`, `TC-INV-04` | 4 | **Blocked:** Live Chrome UI unavailable + live pilot DB (`tala-erp-postgres-prod`) prohibited from holding fictional products/stock balances (`products = 0`). API logic verified in `inventory.spec.ts`, `settings.postgres.e2e-spec.ts`, and `sales.postgres.e2e-spec.ts`. |
| **3. POS Cash Shifts & Checkout** | `TC-POS-01` .. `TC-POS-09` | 9 | **Blocked:** Live Chrome UI unavailable + clean pilot store constraint (`sales_invoices = 0`). Note also `TC-POS-06` & `TC-POS-02` in `PHASE_K_PILOT_TEST_PLAN.md` still reference pre-simplification `14%` examples; pilot store is configured with `0%` optional tax disabled (`taxEnabled=false`). Backend math verified in `sales.spec.ts`, `sales.postgres.e2e-spec.ts`, `settings.postgres.e2e-spec.ts`. |
| **4. Sales Returns & Refunds** | `TC-RET-01`, `TC-RET-02` | 2 | **Blocked:** Live Chrome UI unavailable + clean pilot store constraint. Backend returns & over-return guards verified in `sales.postgres.e2e-spec.ts` & `settings.postgres.e2e-spec.ts`. |
| **5. Suppliers & Purchasing** | `TC-PUR-01`, `TC-PUR-02`, `TC-PUR-03` | 3 | **Blocked:** Live Chrome UI unavailable + clean pilot store constraint. Backend GRN/MWAC/balance reconciliation verified in `purchasing.spec.ts` & `sales.postgres.e2e-spec.ts`. |
| **6. Expenses & Non-POS Revenue** | `TC-EXP-01`, `TC-EXP-02` | 2 | **Blocked:** Live Chrome UI unavailable + clean pilot store constraint. Backend expense approval/pay & revenue separation verified in `finance.spec.ts` & `finance.postgres.e2e-spec.ts`. |
| **7. BI Reports & Dashboard** | `TC-REP-01`, `TC-DASH-01` | 2 | **Blocked:** Live Chrome UI unavailable + clean pilot store constraint. Backend SQL, pagination, CSV BOM, and 5-engine parity verified in `reports.postgres.e2e-spec.ts`, `dashboard.postgres.e2e-spec.ts`, `settings.postgres.e2e-spec.ts`. |

---

## 3. Supporting Automated Regression Verification (After Final Edit)

| Suite / Command | Result | Scope |
|---|---|---|
| `npm run prisma:validate` | ✅ Passed | Schema integrity (`4` migrations matching DB) |
| `npm --workspace=@tala/api run build` | ✅ Passed | NestJS API TypeScript compilation (`ExpressAdapter`, `AuditService` Decimal/Date fix, pagination tie-breaker) |
| `npm run typecheck:web && npm run build:web` | ✅ Passed | Web `tsc --noEmit` + Vite production bundle (`1615` modules) |
| `npm --workspace=@tala/api test -- --forceExit` | ✅ **`10/10` suites, `66/66` tests** | Unit & mock HTTP suite including `bootstrap-admin.spec.ts` |
| `npm --workspace=@tala/api run test:pg` | ✅ **`6/6` suites, `41/41` tests** | Real PostgreSQL 16 integration suites (`settings`, `sales`, `finance`, `reports`, `dashboard`, `phase-j-load`) |

