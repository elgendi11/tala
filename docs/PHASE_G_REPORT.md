# TALA ERP — Phase G Final Report
## Expenses, Revenue & Financial Management Engine

**Date**: 2026-11-25  
**Scope**: Implementation of Phase G on top of Phases A–F.1 without rebuilding or altering the TALA Luxury Black & Gold Liquid Glass UI design or breaking existing authentication, inventory, procurement, POS, or cash shift modules.

---

## 1. Schema & Database Architecture

### 1.1 Schema Extensions (`prisma/schema.prisma`)
- **Enums added**: `ExpenseStatus` (`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `REJECTED`, `PAID`, `PARTIALLY_PAID`, `CANCELLED`), `RevenueStatus` (`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `REVERSED`), `RecurringFrequency` (`WEEKLY`, `MONTHLY`, `QUARTERLY`, `YEARLY`), `FinancialChannel` (`CASH`, `BANK`), `MovementDirection` (`IN`, `OUT`).
- **Expense Management Models**:
  - `ExpenseCategory` extended with hierarchical self-relation (`parentId`, `parent`, `subcategories`).
  - `Expense` extended with `supplierId`, `createdById`, `approvedById`, `reversalOfId`, `referenceNumber` (unique per store `[storeId, referenceNumber]`), `paidAmount`, `currency` (`EGP`), `dueDate`, `attachmentUrl`, `status`, `submittedAt`, `approvedAt`, `rejectedReason`, `cancelledAt`.
  - `ExpensePayment` added with `storeId`, `expenseId`, `cashShiftId`, `amount`, `paymentMethodCode`, `channel`, `reference`, and unique `[storeId, idempotencyKey]`.
  - `RecurringExpense` added for scheduled recurring expenses (`WEEKLY`, `MONTHLY`, `QUARTERLY`, `YEARLY`, `nextRunDate`).
- **Revenue & Treasury Movement Models**:
  - `RevenueCategory` added (`Private Styling Fee`, `Watch Repair & Service`, `Gift Wrapping & Engraving` seeded in `prisma/seed.ts`).
  - `RevenueEntry` extended with `revenueCategoryId`, `customerId`, `createdById`, `approvedById`, `cashShiftId`, `referenceNumber`, `payerName`, `paymentMethodCode`, `channel`, `attachmentUrl`, `notes`, `status`, retaining `@@unique([storeId, sourceType, sourceId])`.
  - `FinancialMovement` added (`channel: CASH | BANK`, `direction: IN | OUT`, `amount`, `sourceType`, `sourceId`, unique `[storeId, referenceKey]`, optional `cashMovementId` link).

### 1.2 Migration & Seed (`prisma/migrations/20261125231500_phase_g_finance/migration.sql`, `prisma/seed.ts`)
- Deployed `20261125231500_phase_g_finance` to PostgreSQL 16 (`localhost:5433/tala_erp`).
- Seeded granular RBAC modules/permissions (`revenue`, `financial_reports`, `cash_balances`, `expenses:submit`, `expenses:pay`) alongside default `ExpenseCategory` (5 categories) and `RevenueCategory` (3 categories) rows for store `CAI-01`.

---

## 2. Backend Implementation (`apps/api/src/finance/`)

### 2.1 Expenses Engine (`expenses.service.ts`)
- Hierarchical category and subcategory creation/listing (`/api/v1/expense-categories`).
- Full lifecycle: `createExpense` (`DRAFT`) -> `updateExpense` (`DRAFT`/`REJECTED` only; blocks edits after submission/approval) -> `submitExpense` (`PENDING_APPROVAL`) -> `approveExpense` / `rejectExpense`.
- Unpaid cancellation (`cancelExpense` blocks cancellation if `paidAmount > 0`).
- Idempotent partial and full payments (`payExpense`): acquires row lock (`SELECT "id" FROM "expenses" WHERE "id" = $1::uuid FOR UPDATE`), validates remaining unpaid balance with `decimal.js`, prevents duplicate `idempotencyKey` (`409 Conflict`), routes `CASH` payments through an active `OPEN` `CashShift` (`CashMovementType.CASH_OUT`) + `FinancialMovement(CASH, OUT)`, and routes `BANK` payments strictly to `FinancialMovement(BANK, OUT)`.
- Controlled reversal (`reverseExpense`): creates a negative reversal `Expense` record (`reversalOfId`), prevents duplicate reversal (`409`), and writes offsetting `EXPENSE_REVERSAL` `FinancialMovement(IN)` + `CashMovement(CASH_IN)` when cash was drawn.
- Recurring generator (`createRecurring`, `generateDueRecurring`): creates due `PENDING_APPROVAL` expenses and advances `nextRunDate`.

### 2.2 Revenue Management Engine (`revenues.service.ts`)
- Prevents duplicate POS postings by blocking `SALES_INVOICE`, `SALES_RETURN`, and `MANUAL_REVENUE_REVERSAL` as manual `sourceType`s (`400 Bad Request`) and enforcing uniqueness on `[storeId, sourceType, sourceId]` (`409 Conflict`).
- Supports optional approval gate (`requiresApproval` -> `PENDING_APPROVAL` -> `approveManualRevenue`), `CASH` collection via `CashShift`/`CashMovement(CASH_IN)` + `FinancialMovement`, `BANK` collection via `FinancialMovement`, and controlled reversal (`reverseManualRevenue`).

### 2.3 Financial Reporting & Cash/Bank Separation (`financial-reports.service.ts`)
- `getCashAndBankBalances`: computes `physicalCashBalance` from authoritative shift `CashMovement` entries and `bankBalance` from non-cash POS `Payment`s, non-cash `SupplierPayment`s, and non-POS `FinancialMovement(BANK)` rows without double-counting POS or physical cash drawers.
- `getFinancialSummary`: computes EGP metrics strictly with `decimal.js`:
  - `Gross Profit = Net Sales - Cost of Goods Sold` (ex-VAT sales minus discounts and sales returns; COGS adjusted for `RESELLABLE` returns)
  - `Operating Result = Gross Profit + Other Operating Revenue - Operating Expenses` (explicitly labeled Operating Result, never conflating supplier invoice/payment outflows with operating expenses, and netting approved/reversed expense pairs accurately)
  - Includes daily/monthly revenue & expenses, expense category breakdown, physical cash vs. bank balances, and `outstandingSupplierLiabilities`.
- `exportSummaryCsv`: exports reconciled EGP financial statement rows via `GET /api/v1/financial-reports/export` (`text/csv`).

---

## 3. Frontend Integration (`apps/web/`)

Preserved TALA Black & Champagne Gold Liquid Glass design, Arabic RTL default, English LTR toggle, Dark/Light themes, and EGP currency formatting:
- [`apps/web/src/modules/ExpensesModule.tsx`](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/web/src/modules/ExpensesModule.tsx): connected to `/v1/expenses`, `/v1/expense-categories`, draft creation, submit, approve, partial/full pay (`CASH | BANK`), reverse, and cancel flows.
- [`apps/web/src/modules/RevenueModule.tsx`](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/web/src/modules/RevenueModule.tsx): displays POS Sales Invoices & Sales Returns tab alongside Revenue Ledger & Manual Entries tab (`/v1/revenues`, `/v1/revenue-categories`, approval & reversal actions).
- [`apps/web/src/modules/DashboardModule.tsx`](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/web/src/modules/DashboardModule.tsx): connected to `/v1/financial-reports/summary`, `/v1/invoices?limit=6`, and `/v1/inventory/alerts`.
- [`apps/web/src/modules/ReportsModule.tsx`](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/web/src/modules/ReportsModule.tsx): connected to `/v1/financial-reports/summary` and CSV download via `/v1/financial-reports/export`.
- [`apps/web/src/services/apiClient.ts`](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/web/src/services/apiClient.ts), [`apps/web/src/context/AuthContext.tsx`](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/web/src/context/AuthContext.tsx), [`apps/web/src/components/layout/Sidebar.tsx`](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/web/src/components/layout/Sidebar.tsx), [`apps/web/src/App.tsx`](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/web/src/App.tsx): removed legacy `INITIAL_*` mock props from App shell, normalized dot/colon permissions in `hasPermission`, supported Phase F & Phase G module permission variants, and added raw `text/csv` handling to `apiRequest`.

---

## 4. Verification Summary

### 4.1 Builds & Schema Validation
| Check | Command | Outcome |
|---|---|---|
| Prisma Schema Validation | `npx prisma validate` | Passed (0 errors) |
| API TypeScript Build | `npm --workspace=@tala/api run build` | Passed (exit code 0) |
| Web TypeScript Check | `npm run typecheck:web` | Passed (exit code 0) |
| Web Vite Production Build | `npm run build:web` | Passed (`1613 modules`, `built in 2.08s`) |

### 4.2 Mock / In-Memory Unit & HTTP Suites (`npm --workspace=@tala/api test`)
- **Result**: `5 passed, 5 total` suites; `45 passed, 45 total` tests (`6.531 s`), executed with an in-memory transactional `PrismaService` test double:
  - `src/finance/finance.spec.ts`
  - `src/auth/auth.spec.ts`
  - `src/purchasing/purchasing.spec.ts`
  - `src/sales/sales.spec.ts`
  - `src/inventory/inventory.spec.ts`

### 4.3 Real PostgreSQL 16 Integration Suites (`npm --workspace=@tala/api run test:pg`)
- **Result**: `2 passed, 2 total` suites; `21 passed, 21 total` tests (`6.814 s`), executed against live PostgreSQL 16 (`localhost:5433/tala_erp`) using isolated test stores cleaned up in `afterAll`:
  - `src/finance/finance.postgres.e2e-spec.ts` (`5.12 s`) — all 12 Phase G scenarios verified:
    1. Expense creation, draft edit, submission, post-submit edit lock (`400`), approval, and `AuditLog` persistence.
    2. Unauthorized approval, payment, and reversal denial (`403 Forbidden`).
    3. Partial expense payments (`PARTIALLY_PAID` -> `PAID`) and overpayment rejection (`400`).
    4. Duplicate payment prevention (`idempotencyKey` -> `409 Conflict`).
    5. Draft cancellation & paid expense controlled reversal (`EXPENSE_REVERSAL` restoring physical cash and netting operating expenses to `0`).
    6. Manual revenue posting (`PENDING_APPROVAL` -> `APPROVED`, immediate `CASH` revenue to shift drawer) and reversal.
    7. POS revenue duplication prevention (`SALES_INVOICE` / `SALES_RETURN` / `MANUAL_REVENUE_REVERSAL` blocked with `400`; duplicate `sourceType+sourceId` blocked with `409`).
    8. Cash vs. Bank treasury separation (`/api/v1/financial-reports/cash-balances`).
    9. Recurring expense schedule execution (`PENDING_APPROVAL` generation + `nextRunDate` advance + idempotent re-run).
    10. Concurrent payment race test via `Promise.all` (`[201, 400]`; `SELECT ... FOR UPDATE` prevents double-payment).
    11. Cross-store isolation (`404 Not Found` and zero cross-tenant summary leakage).
    12. End-to-end Store B financial reconciliation across POS cash/card sales, resellable sales return, manual bank revenue, bank expense, supplier invoice + supplier payment (never double-counted as operating expense), `Gross Profit = 240`, `Operating Result = 290`, separated cash (`1200`) / bank (`50`) balances, and CSV export verification.
  - `src/sales/sales.postgres.e2e-spec.ts` — all 9 Phase F.1 regression scenarios passed.

