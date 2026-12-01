# TALA ERP — Phase I Pre-Implementation Audit
## Executive Dashboard & Business Control Center

**Date**: 2026-11-25  
**Scope**: Audit of existing `DashboardModule.tsx`, Phase H BI services (`ReportsModule`), Sales/Inventory/Purchasing/Finance operational models, RBAC permissions, i18n translations, and Liquid Glass UI responsiveness prior to Phase I implementation.

---

## 1. Existing Modules & Services Audited

1. **Existing `apps/web/src/modules/DashboardModule.tsx`**:
   - Currently calls only `/v1/financial-reports/summary`, `/v1/invoices?limit=6`, and `/v1/inventory/alerts`.
   - Displays 4 fixed KPIs (`monthlyRevenue`, `grossProfit`, `physicalCashBalance`, `monthlyExpenses`), 1 expense-category list, 1 Operating Result card, 6 recent invoices, and basic low-stock rows.
   - **Gaps**: No today-vs-previous-period comparison deltas, no date/comparison/granularity filters, no store/branch indicator, no sales trend chart, no category/best-seller mix, no inventory valuation/out-of-stock/dead-stock/damaged summary, no multi-source Action Center (pending PO approvals, pending expense approvals, unclosed shifts, supplier payment reminders, unusual returns), no server-enforced section visibility for non-admin roles, and no direct module navigation from alerts.

2. **Phase H Reporting & BI Services (`apps/api/src/reports/`)**:
   - Already provides PostgreSQL SQL-aggregated, Decimal-safe, store-isolated analytics:
     - `BiSalesProfitService.getSalesAnalytics(actor, query)` (daily/weekly/monthly trends, gross/net sales, discounts, returns, average invoice, category & product breakdowns).
     - `BiSalesProfitService.getProfitabilityReport(actor, query)` (historical `unitCost` snapshot COGS, `grossProfit`, `grossMarginPct`, `operatingExpenses`, `otherOperatingRevenue`, explicitly labeled `operatingResult`).
     - `BiInventoryPurchasingService.getInventoryReport(actor, query)` (MWAC `totalValuation`, `lowStockCount`, `outOfStockCount`, `deadStockCount`, `totalDamaged`, `totalQuarantined`, `fastMovingCount`).
     - `BiInventoryPurchasingService.getPurchasingReport(actor, query)` (`storePayableBalance`, PO counts).
     - `BiFinancialService.getFinancialBiReport(actor, query)` (separated `physicalCashBalance` and `bankBalance`, `dailyCashSummary` inflows/outflows, `monthlySummary`, `supplierLiabilities`).
   - **Reuse Rule**: Phase I backend control-center service will compose these Phase H services directly via NestJS DI (`ReportsModule`) without copying or rewriting financial or inventory formulas.

3. **Operational Data Sources for Action Center**:
   - **Low-Stock / Out-of-Stock**: `InventoryBalance` + `ProductVariant.reorderPoint` (via Phase H Inventory summary + top low-stock SKUs).
   - **Pending Purchase Approvals**: `PurchaseOrder` (`storeId`, `status = 'PENDING_APPROVAL'`).
   - **Pending Expense Approvals**: `Expense` (`storeId`, `status = 'PENDING_APPROVAL'`).
   - **Unclosed Cash Shifts**: `CashShift` (`storeId`, `status = 'OPEN'`).
   - **Supplier Payment Reminders**: `PurchaseInvoice` (`storeId`, `paymentStatus IN ('UNPAID', 'PARTIAL')` with due/overdue invoices or unpaid store invoices).
   - **Unusual Sales Returns**: Real `SalesReturn` records in the store where `refundTotal >= 50%` of the original invoice `grandTotal`, high-value returns, or `DAMAGED`/`QUARANTINED` disposition returns; plus closed-shift variance warnings (`ABS(cashDifference) > 0`).

4. **RBAC & Security (`PermissionsGuard` & `AppContext`)**:
   - `dashboard:view` gates workspace dashboard access (`App.tsx`, `Sidebar.tsx`).
   - Fine-grained module visibility permissions (`pos:view`, `invoices:view`, `inventory:view`, `products:view`, `expenses:view`, `financial_reports:view`, `cash_balances:view`, `purchases:view`, `suppliers:view`, `reports:view`, `cash_shifts:view`, `sales_returns:view`) enable role-based section masking on both backend (`DashboardService`) and frontend (`DashboardModule.tsx`).
   - Multi-store isolation: `storeId` is always taken exclusively from authenticated JWT `actor.storeId`; optional `storeId` filter parameters from clients must never override `actor.storeId` (cross-store requests are rejected with `403 Forbidden`).

5. **Design System & Translations (`tokens.css`, `ui.css`, `translations.ts`)**:
   - Liquid Glass Dark (`#08090B` + `#D4AF70` Champagne Gold) and Light (`#F5F3EE` + `#B58B4B`) themes are driven by CSS variables.
   - Arabic RTL default (`dir = 'rtl'`) and English LTR toggle (`dir = 'ltr'`), with `.kpi-grid` breakpoints (`4 -> 2 -> 1` cols) and `.two-col-grid` breakpoints (`1.6fr 1fr -> 1fr`).
   - **Limitation / Risk**: Overly dense glass nesting slows mobile rendering and hurts legibility. Phase I should use flat, high-contrast typographic KPI hierarchy (`tabular-nums`), restrained charts, explicit cash vs. bank separation cards, and dedicated responsive grids tested down to mobile `<= 640px`.

