# TALA ERP — Phase F Pre-Implementation Audit

**Date**: 2026-11-25  
**Scope**: Audit of Prisma schema, Phase C RBAC/Audit, Phase D Inventory/MWAC, Phase E Purchasing/Cash movements, and Frontend POS/Sales/Customer modules prior to Phase F implementation.

## 1. Existing Schema & Dependency Findings
- **Sales Models Present**: `Customer`, `PaymentMethod`, `SalesInvoice`, `SalesInvoiceItem`, `SalesReturn`, `SalesReturnItem`, `Payment`, `RevenueEntry`, `CashRegister`, `CashShift`, `CashMovement`, `DiscountRule`, `Promotion`, `PromotionProduct`, `DiscountApproval`.
- **Identified Schema Gaps**:
  1. `SalesReturn` lacks an `idempotencyKey` (`@unique`) to prevent duplicate refund submissions, plus `processedById` and `refundMethodCode`.
  2. `CashShift` lacks `closeReason` and `supervisorApprovedById` for variance justification and supervisor sign-off.
  3. `CashMovement` lacks `performedById` and `approvedById` for authorized cash in/out tracking.
  4. `SalesInvoice` lacks `discountApprovalId` / `approvedById` for supervisor-authorized discounts.
- **Monetary Precision**:
  - Phases D & E used JS `Math.round` helpers for decimals. Phase F requires **`decimal.js`** (`Decimal`) for all monetary, discount, tax, cash reconciliation, and return refund arithmetic to eliminate IEEE-754 floating-point drift.

## 2. Service Reuse & Duplication Prevention
- **Inventory & Costing**: Phase D `InventoryService` currently opens its own `$transaction` in `issueStock()` / `receiveStock()`. To prevent duplicate stock-locking or MWAC logic, Phase F will extract transactional helpers (`applySaleDeductionInTx`, `applySalesReturnInTx`) on `InventoryService` and inject `InventoryModule` into `PosModule` / `SalesModule`.
- **Cash Movements**: Phase E `PurchaseFinanceService` already writes `CashMovementType.CASH_OUT` when `method === 'CASH'`. Phase F `CashShiftsModule` will become the authoritative service calculating:
  `Expected Cash = Opening Cash + Cash Sales + Cash In - Cash Refunds - Cash Out`, excluding `CARD`, `APPLE_PAY`, and `BANK_TRANSFER` from physical cash totals.
- **Revenue vs. Cash Separation**: `SalesInvoice` creation emits a `RevenueEntry` (`SALES_INVOICE`) and `SalesReturn` emits a negative `RevenueEntry` (`SALES_RETURN`). Payment rows (`Payments`) and `CashMovements` never duplicate `RevenueEntry` rows.

## 3. Frontend Integration Gaps
- `PosModule.tsx`, `RevenueModule.tsx`, and `CustomersModule.tsx` in `apps/web` still consume in-memory state from `App.tsx` (`INITIAL_PRODUCTS`, `INITIAL_CUSTOMERS`, `INITIAL_TRANSACTIONS`).
- Phase F will connect these modules to `/api/v1/pos/*`, `/api/v1/invoices/*`, `/api/v1/sales-returns`, `/api/v1/cash-shifts/*`, `/api/v1/customers`, and `/api/v1/reports/sales` while preserving the Black & Champagne Gold Liquid Glass UI, Arabic RTL, English LTR, and EGP formatting.

