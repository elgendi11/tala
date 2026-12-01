# TALA ERP — Phase F.1 Real PostgreSQL Integration & Financial Reconciliation Report

**Date**: 2026-11-25  
**Database Engine**: PostgreSQL 16 (`postgres:16-alpine` via Docker Compose on port `5433`, isolated from pre-existing containers on port `5432`)  
**Migration Applied**: `prisma/migrations/20261125200602_init_tala_erp/migration.sql`

---

## 1. Environment & Database Setup
- **Container Conflict Resolved**: Pre-existing `shopegram_postgres` already occupied host port `5432`. Configured `docker-compose.yml` and `.env.example` to bind `tala-erp-postgres` on port `5433` (`POSTGRES_PORT=5433`) so existing containers and user data remained untouched.
- **Database Credentials**: Stored solely in gitignored `.env`; no passwords appear in logs, code, or reports.
- **Migrations & Seeding**: Applied initial Prisma migration `20261125200602_init_tala_erp` and ran `npm run prisma:seed`, seeding store `CAI-01`, 7 system roles, action-level permissions, 4 payment methods (`CASH`, `CARD`, `APPLE_PAY`, `BANK_TRANSFER`), 11 bilingual categories, default `DiscountRule`, and default `CashRegister`.

---

## 2. Real PostgreSQL Integration Tests Executed (`sales.postgres.e2e-spec.ts`)
Command: `npm --workspace=@tala/api run test:pg` — **1 suite passed, 9/9 test blocks passed against live PostgreSQL 16**:

| Area Tested | Verified Behaviors on Real PostgreSQL | Result |
| :--- | :--- | :--- |
| **A. POS Checkout** | Cash checkout, Card checkout, underpayment/overpayment rejection (`400`), concurrent last-unit checkout race (`201` + `400`, final stock `0`), multi-line rollback on failure, concurrent duplicate `idempotencyKey` (`201` + `409`), closed-shift rejection (`400`) | **PASSED** |
| **B. Inventory** | Stock deduction on sale, zero deduction on rollback, immutable `InventoryMovements`, MWAC cost snapshots on `SalesInvoiceItems`, `DAMAGED` return increments `damagedQty` without restoring sellable stock | **PASSED** |
| **C. Financial Integrity** | Payment allocation exact match (`grandTotal`), card payments excluded from `CashMovements`, separate `RevenueEntries` recognition (`+500 + 300 - 100 = 700`), COGS (`350`), Gross Profit (`350`) | **PASSED** |
| **D. Returns** | Partial return (`100` EGP), concurrent return protection on `SalesInvoice` (`201` + `400` via `FOR UPDATE` row lock), damaged disposition handling | **PASSED** |
| **E. Cash Shifts** | Opening float `1,000`, cash sale `500`, card sale `300` (excluded), cash refund `100`, cash out `50`, exact closing reconciliation `1,350 EGP` (`cashDifference = 0`) | **PASSED** |
| **F. Procurement & Suppliers** | GRN increases inventory once (`+10`), Purchase Invoice does not alter inventory, Supplier Payment (`200`), Purchase Return (`100`), reconciled Supplier Statement (`500 - 200 - 100 = 200 EGP`) | **PASSED** |
| **G. Security & Isolation** | Fake `discountApprovedById` rejected (`403`), closing another cashier's shift rejected (`403`), cross-store invoice/shift access rejected (`404`), historical invoice `PATCH` & movement `DELETE` rejected (`404`) | **PASSED** |

---

## 3. Financial Reconciliation Scenario Results (Exact EGP Values)
- **Opening Cash**: `1,000.00 EGP`
- **Cash Sale**: `+500.00 EGP` (`5 × 100 EGP`, cost `50 EGP/unit`)
- **Card Sale**: `300.00 EGP` (`1 × 300 EGP`, cost `150 EGP/unit` — **excluded from physical cash**)
- **Cash Refund**: `-100.00 EGP` (`1 × 100 EGP`, `RESELLABLE` returned to stock)
- **Cash Expense (`CASH_OUT`)**: `-50.00 EGP`
- **Expected & Counted Closing Physical Cash**: **`1,350.00 EGP`** (`1,000 + 500 - 100 - 50`, variance `0.00 EGP`)
- **Reconciled Ledger Totals**:
  - `RevenueEntries` Net Gross: `700.00 EGP`
  - `Payment` Breakdown: `CASH = 500.00 EGP`, `CARD = 300.00 EGP`, `REFUND CASH = 100.00 EGP`
  - Net `COGS`: `350.00 EGP` (`5×50 + 1×150 - 1×50`)
  - Gross Profit: `350.00 EGP`
- **Discrepancies**: **0** after fixes below.

---

## 4. Critical Defects Found & Fixed During Phase F.1 Audit & Real DB Runs
1. **PostgreSQL SQL Runtime Crash (`42703: column "store_id" does not exist`)**:
   - *Cause*: Raw `FOR UPDATE` SQL queries in `InventoryService`, `GoodsReceiptsService`, and `PurchaseFinanceService` used unquoted `store_id` / `variant_id`, whereas Prisma created camelCase `"storeId"` / `"variantId"`. Mocked tests masked this completely.
   - *Fix*: Updated all `$queryRaw` queries to `"storeId"` and `"variantId"`.
2. **Concurrency Race Condition (`FOR UPDATE` Lock Ordering)**:
   - *Cause*: `InventoryService` and `GoodsReceiptsService` queried `inventoryBalance.findUnique()` *before* acquiring `FOR UPDATE`, allowing concurrent transactions under PostgreSQL `READ COMMITTED` to read stale quantities.
   - *Fix*: Reordered all transactional inventory operations to acquire `FOR UPDATE` *before* reading balances, and added `FOR UPDATE` locking on `sales_invoices` in `SalesReturnsService.processReturn()`.
3. **Unique Constraint Collision in `prisma/seed.ts` (`P2002`)**:
   - *Cause*: `EXTRA_PERMISSIONS` collided with `MODULES` on `(module, action)` unique index.
   - *Fix*: Assigned distinct `module` keys (`purchases_receiving`, `purchases_returns`, `pos_discounts`, `cash_shift_variance`) preserving exact permission `code` strings.
4. **Security Bypass in `PosService.checkout` & `CashShiftsService.closeShift`**:
   - *Cause*: `Boolean(dto.discountApprovedById)` and `Boolean(dto.supervisorApprovedById)` allowed any caller to pass an unverified UUID to bypass discount limits or variance approvals, and `closeShift` did not verify shift ownership.
   - *Fix*: Verified approver UUIDs against active DB users in the same `storeId` holding required permissions/roles, and enforced `shift.openedById === actor.id` (or supervisor role) on shift close.
5. **Concurrent Idempotency Race (`P2002` -> `500`)**:
   - *Fix*: Mapped Prisma `P2002` inside `$transaction` in `PosService.checkout` and `SalesReturnsService.processReturn` to `409 ConflictException`.

---

## 5. Unit & Mock Test Suites vs. Non-Executed Scenarios
- **Unit / In-Memory Mock Suites** (`npm --workspace=@tala/api test`): Covers `auth.spec.ts`, `inventory.spec.ts`, `purchasing.spec.ts`, and `sales.spec.ts` using in-memory `PrismaService` test doubles (**separate from real PostgreSQL**).
- **Not Executed**:
  - Frontend E2E browser automation (`Playwright`) is not yet configured in `apps/web`.
  - Split payment real-PostgreSQL test case was covered in `sales.spec.ts` (in-memory) while single-tender Cash and Card flows were executed against real PostgreSQL in `sales.postgres.e2e-spec.ts`.
  - Phase G/H modules (`ExpensesModule` API, `DashboardModule` live DB aggregation) remain to be implemented before full ERP production launch.

