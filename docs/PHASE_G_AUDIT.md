# TALA ERP — Phase G Pre-Implementation Audit

**Date**: 2026-11-25  
**Scope**: Audit of Prisma schema, `RevenueEntry`, `CashMovement`/`CashShift`, `SupplierPayment`, `ExpenseCategory`/`Expense`, RBAC permissions, `AuditLog`, and frontend `ExpensesModule`, `RevenueModule`, `DashboardModule`, and `ReportsModule`.

## 1. Existing Functionality Found
- **Revenue Recognition**: `PosService.checkout()` and `SalesReturnsService.processReturn()` write `RevenueEntry` rows (`SALES_INVOICE` and negative `SALES_RETURN`) using `decimal.js`, separated from `Payment` and `CashMovement`.
- **Cash Engine**: `CashShiftsService` manages open/close shifts and physical `CashMovement` (`OPENING_FLOAT`, `CASH_SALE`, `CASH_REFUND`, `CASH_IN`, `CASH_OUT`). `PurchaseFinanceService.createPayment()` also emits `CashMovementType.CASH_OUT` when `method === 'CASH'` and `cashShiftId` is supplied.
- **Database Schema**: `ExpenseCategory`, `Expense`, and `RevenueEntry` tables exist as basic placeholders in PostgreSQL (`20261125200602_init_tala_erp`).

## 2. Missing Functionality & Gaps Identified
1. **Expense Management**:
   - Missing expense subcategories (`parentId`), status lifecycle (`DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `REJECTED`, `PAID`, `PARTIALLY_PAID`, `CANCELLED`), due dates, reference numbers, supplier links, attachments, approval/rejection tracking, partial/full `ExpensePayment` with idempotency, controlled reversal records, and `RecurringExpense` definitions.
2. **Manual Revenue Management**:
   - Missing `RevenueCategory`, manual revenue API (`POST /api/v1/revenues`, approval workflow, customer/payer, payment method, cash vs. bank destination), and uniqueness guard preventing duplicate POS invoice revenue entries.
3. **Bank vs. Physical Cash Separation**:
   - Currently `CashMovement` tracks physical cash per shift, while non-cash bank/card settlements have no dedicated bank movement ledger (`FinancialMovement` with `channel: CASH | BANK` and unique `sourceReferenceKey`).
4. **Financial Dashboard & Reports API**:
   - `DashboardModule.tsx` and `ReportsModule.tsx` in `apps/web` still use `INITIAL_TRANSACTIONS` and `INITIAL_EXPENSES` from `mockData.ts`.
   - `ExpensesModule.tsx` still runs purely in React state (`App.tsx`).
   - Backend needs `/api/v1/financial-reports/summary` (daily/monthly revenue & expenses, Gross Profit, Operating Result, cash/bank balances, expense category breakdown, and outstanding supplier liabilities).
5. **Permissions**:
   - Missing granular permissions: `expenses.submit`, `expenses.pay`, `revenue.view`, `revenue.create`, `revenue.approve`, `financial_reports.view`, `financial_reports.export`, `cash_balances.view`.

