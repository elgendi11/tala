# TALA ERP — Phase I Final Report
## Executive Dashboard & Business Control Center

**Date**: 2026-11-25  
**Scope**: Delivery of the executive home control center for TALA ERP by composing Phase H BI services and Phase C–G source records without duplicating financial calculations or modifying TALA's Black & Champagne Gold Liquid Glass design system.

---

## 1. Audit Findings (`docs/PHASE_I_AUDIT.md`)

1. Audited existing `DashboardModule.tsx`, Phase H `BiSalesProfitService`, `BiInventoryPurchasingService`, `BiFinancialService`, RBAC permission checks, `translations.ts`, and `ui.css` / `tokens.css` breakpoints.
2. Identified the critical accounting distinction between **Period Flow** KPIs (`Gross Sales`, `Net Sales`, `Gross Profit`, `Operating Expenses`, `Operating Result`, `Invoices Count` over `[from, to]`) and **Point-in-Time Balance** KPIs (`Physical Cash Balance`, `Bank Balance`, `Inventory Valuation`, `Outstanding Supplier Liabilities`).
3. Identified that stale financial caching across separate POS/Purchasing/Finance mutations would risk executive KPI drift, leading to the decision to execute parallelized real-time Phase H queries over composite-indexed PostgreSQL tables.

---

## 2. Backend Control-Center API (`apps/api/src/dashboard/`)

- **`GET /api/v1/dashboard/control-center`** ([dashboard.controller.ts](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/api/src/dashboard/dashboard.controller.ts), [dashboard.service.ts](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/api/src/dashboard/dashboard.service.ts), [dashboard.dto.ts](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/api/src/dashboard/dto/dashboard.dto.ts)):
  - **Guardrails**: Protected by `JwtAuthGuard` and `@RequirePermissions('dashboard:view')`. Always resolves tenant scope strictly from `actor.storeId`; explicit cross-store `?storeId=...` queries return `403 Forbidden`.
  - **API Dependencies (Reused Without Duplication)**:
    - `BiSalesProfitService.getSalesAnalytics` — Current period, comparison period, category mix, best-selling products, and trailing trend series (`daily | weekly | monthly`).
    - `BiSalesProfitService.getProfitabilityReport` — Current & comparison `Gross Profit`, `Operating Expenses`, and `Operating Result` (using historical `SalesInvoiceItem.unitCost`).
    - `BiInventoryPurchasingService.getInventoryReport` — `totalValuation` (`MWAC`), `lowStockCount`, `outOfStockCount`, `deadStockCount`, damaged/quarantined counts, and urgent low/out/dead stock lists.
    - `BiFinancialService.getFinancialBiReport` — Separated `physicalCashBalance` and `bankBalance`, daily cash inflows/outflows, monthly operating expenses, store-scoped supplier liabilities, and 6-month performance series.
  - **Server-Side Role Visibility Masking**: Computes granular `visibility` (`sales`, `inventory`, `finance`, `purchasing`, `profitability`, `cashShifts`, `returns`) from normalized user permissions so unauthorized roles (such as Cashiers without `expenses:view` / `financial_reports:view`) receive `null` for sensitive profit, expense, purchasing, and bank fields over the wire.
  - **Action Center Alerts (`buildActionCenter`)**: Real PostgreSQL queries filtered by `actor.storeId` and user permissions:
    - `OUT_OF_STOCK` (`inventory`)
    - `LOW_STOCK` (`inventory`)
    - `PENDING_PURCHASE_APPROVAL` (`purchases`)
    - `PENDING_EXPENSE_APPROVAL` (`expenses`)
    - `UNCLOSED_CASH_SHIFTS` (`pos`, highlights shifts open > 12 hours)
    - `SUPPLIER_PAYMENT_REMINDER` (`suppliers`, highlights overdue due dates)
    - `UNUSUAL_SALES_RETURNS` (`revenue`, 7-day returns >= 50% of invoice total or non-resellable `DAMAGED`/`QUARANTINED` items)
    - `SHIFT_VARIANCE_WARNING` (`reports`, closed shifts in last 7 days with `cashDifference != 0`)

---

## 3. Calculations & Comparison Formulas

- **Period Windows (`resolveDashboardWindows`)**:
  - Default range: current UTC date (`from` `00:00:00.000Z` to `to` `23:59:59.999Z`).
  - `previous_period`: shifts back cleanly by exact period span (`to - from + 1ms`).
  - `previous_week`: shifts both `from` and `to` back exactly 7 days (`7 * 86,400,000 ms`).
  - Single-day trend view expands lookback automatically (`14d` daily, `56d` weekly, `180d` monthly) so sales charts display historical context while KPIs reflect Today.
- **Comparison Deltas (`buildKpiComparison`)**: Computed with `decimal.js`: `delta = current - previous`; `deltaPct = previous === 0 ? (current === 0 ? 0 : null) : ROUND((delta / ABS(previous)) * 100, 2)`.
- **Treasury Isolation**: Physical cash (`physicalCashBalance`, `dailyCashInflows`, `dailyCashOutflows`) and bank/card balances (`bankBalance`) are displayed strictly separately and never merged.

---

## 4. Implemented Executive Frontend Widgets ([DashboardModule.tsx](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/web/src/modules/DashboardModule.tsx))

Supporting modules: [DashboardComponents.tsx](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/web/src/modules/dashboard/DashboardComponents.tsx), [dashboardTypes.ts](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/web/src/modules/dashboard/dashboardTypes.ts), and responsive grids in [ui.css](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/web/src/components/ui/ui.css).

1. **Header & Branch/Filter Controls**: Current store badge, Refresh button, POS shortcut (permission-gated), Today / 7D / MTD quick presets, custom `From`/`To` pickers, Comparison selector, and Trend Interval (`daily | weekly | monthly`).
2. **10 Executive KPI Cards**: Gross Sales, Net Sales, Gross Profit, Operating Expenses, Operating Result (labeled Excl. tax & depreciation), Physical Cash Balance, Bank & Card Balance, Inventory Valuation (MWAC), Supplier Liabilities, and Sales Invoices count (+ Avg Invoice Value).
3. **Action Center Queue**: Severity-coded live cards (`danger`, `warning`, `info`) with counts, EGP amounts, and click-to-navigate links to target modules when permitted.
4. **Sales Performance Section**: Interactive Champagne Gold sales vs. returns trend chart, Sales by Category proportional share bars, return rate badge, refund totals, and Best-Selling Products table.
5. **Inventory Intelligence Panel**: Low-stock, out-of-stock, dead-stock, and damaged/quarantined counters, urgent stock alerts clickable directly to Inventory filtered by SKU, and empty/healthy states.
6. **Financial Position & Recent Transactions**: Side-by-side Physical Cash (with daily inflows/outflows) vs. Bank & Card cards, MTD OpEx, Supplier Payables summary, 6-month Financial Performance Trend chart, and latest 6 invoices table.
7. **Design, Themes, Localization & Resilience**: Built cleanly with Black & Champagne Gold CSS tokens (Dark/Light compatible), full Arabic RTL & English LTR labels, `tabular-nums` + EGP `formatMoney`, `TableSkeleton` loading, `EmptyState`, error retry banner, and `.exec-kpi-grid` / `.split-panel-grid` breakpoints (`1280px`, `1200px`, `640px`).

---

## 5. Verification Results

| Check | Command | Outcome |
|---|---|---|
| API TypeScript Build | `npm --workspace=@tala/api run build` | Passed (exit code `0`) |
| Web TypeScript Check | `npm run typecheck:web` | Passed (exit code `0`) |
| Web Production Vite Build | `npm run build:web` | Passed (`1615 modules transformed`, `built in 2.29s`) |
| API Unit, RBAC & UI Contract Tests | `npm --workspace=@tala/api test` | Passed: `7 passed, 7 total` suites; `55 passed, 55 total` tests (`7.651 s`), including [`dashboard.spec.ts`](file:///Users/mahmoudelgendi/tala%20erp%20system%20/apps/api/src/dashboard/dashboard.spec.ts) |
| Real PostgreSQL 16 Integration Suites | `npm --workspace=@tala/api run test:pg` | Passed: `4 passed, 4 total` suites; `36 passed, 36 total` tests (`12.15 s`), including [`dashboard.postgres.e2e-spec.ts`](file:///Users/mahmoudelgendi/tala%20erp%20/apps/api/src/dashboard/dashboard.postgres.e2e-spec.ts), `reports.postgres.e2e-spec.ts`, `finance.postgres.e2e-spec.ts`, and `sales.postgres.e2e-spec.ts` |

---

## 6. Known Limitations

1. **Single-Store Authentication Binding**: Users belong to one assigned `storeId` in their JWT; multi-branch executive switching is intentionally blocked unless super-admin multi-store scoping is explicitly added in a later phase (`?storeId` cross-store query returns `403`).
2. **UTC Day Boundaries for Preset Buttons**: Date presets (`Today`, `7D`, `MTD`) default to UTC calendar dates aligned with PostgreSQL `AT TIME ZONE 'UTC'` reporting queries; custom ISO timestamps can be passed for branch-local cutoffs.
3. **Browser Viewport Execution**: Responsive grid CSS breakpoints (`1280px`, `1200px`, `640px`) and conditional React error/loading/empty branches are verified by unit assertions and Vite compilation; interactive Playwright headless browser rendering across mobile viewports can be added as an optional UI smoke suite.

