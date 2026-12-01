# TALA ERP — Simplification & Financial Consistency Audit

**Date:** 2026-11-26  
**Scope:** Backend (`@tala/api`), Prisma schema/migrations/seed (`prisma/`), Environment defaults (`.env`, `.env.example`), and Frontend (`@tala/web`).

---

## 1. Current System Inventory (Verified Baseline)

Before changes were made, a full codebase audit confirmed TALA ERP already possessed strong transactional retail primitives:
- Multi-store authorization (`JwtAuthGuard`, `PermissionsGuard`, `RolesGuard`), HTTP-only refresh cookie rotation, rate limiting, and audit logging (`AuditService`).
- Decimal-safe POS checkout (`PosService`) with serializable/locking stock protection, idempotency keys, split payments, and proportional return reversals (`SalesReturnsService`).
- Moving Weighted Average Cost (MWAC) inventory costing (`InventoryService`), purchasing (`PurchasingService`), cash shifts (`CashShiftsService`), expenses/revenues (`FinanceModule`), BI reports (`ReportsModule`), and bilingual `ar`/`en` UI (`@tala/web`).

**Core finding:** The underlying backend was solid, **but** five specific areas introduced enterprise noise, hardcoded fictional tax assumptions, or verified formula inconsistencies.

---

## 2. Unnecessary Complexity & Verified Defects Identified

### 2.1 Verified Bug: `GET /api/v1/reports/sales` Net Sales & Tax Discrepancy
- **Root Cause (`apps/api/src/sales/sales-returns.service.ts`):**
  - Previously computed `netSales = grossSales - discounts - returnsTotal`, where `returnsTotal` (`ret.refundTotal`) is **tax-inclusive**, whereas `grossSales` and `discounts` are **ex-tax**.
  - Meanwhile, `BiSalesProfitService`, `FinancialReportsService`, `DashboardService`, and `RevenuesService` all subtracted **ex-tax** returns (`returnsExVat`). Whenever a taxed item was returned, `/api/v1/reports/sales` understated `netSales` and `grossProfit` by the exact returned tax amount.
  - Additionally, both `SalesReturnsService.getSalesReport` and `BiSalesProfitService.getSalesAnalytics` accumulated gross `taxCollected` without deducting `returnTax` reversed on `SalesReturn`.

### 2.2 Hardcoded 14% VAT Across Schema, DTOs, Seed, Env, and Translations
- **Locations Identified:**
  - `prisma/schema.prisma`: `StoreSettings.defaultTaxRate @default(0.14)`, `Product.taxRate @default(0.14)`, `Product.isTaxable @default(true)`.
  - `prisma/seed.ts`: `CAI-01` seeded with `defaultTaxRate: 0.14`.
  - `.env` & `.env.example`: `DEFAULT_VAT_RATE=0.14`.
  - `apps/api/src/products/dto/products.dto.ts` & `products.service.ts`: `CreateProductDto` initialized `taxRate = 0.14` and `isTaxable = true`, overriding omitted fields regardless of store configuration.
  - `apps/web/src/i18n/translations.ts`: Hardcoded strings `'VAT (14%)'`, `'VAT Collected (14%)'`, `'ضريبة القيمة المضافة (14%)'`, and `'ضريبة محصّلة (14%)'`.
  - `apps/web/src/context/AppContext.tsx`: Client state initialized `vatRate` to `0.14`.

### 2.3 Fictional Tax Identity & Receipt Clutter
- `apps/web/src/components/pos/InvoicePreviewModal.tsx` (line 60) hardcoded `{t.branchLabel} • VAT #310948271600003` on every printed POS receipt and always rendered a Tax row even when tax was `0.00`.
- `apps/web/src/modules/SettingsModule.tsx` defaulted `boutiqueName` to `'TALA Flagship — Zamalek Cairo'` and `vatId` to `'310948271600003'`.

### 2.4 Disconnected Settings & Fake Boot Notifications
- **Missing Settings API:** `StoreSettings` existed in PostgreSQL, yet `@tala/api` had **no** `/v1/settings` endpoints; saving Settings in the React app only mutated client state and dropped changes on refresh.
- **Sample Luxury Notifications (`apps/web/src/context/AppContext.tsx`):** Every login/boot injected 3 hardcoded dummy alerts (`Chronographe Royal 41mm`, `INV-2026-0842`, `PO-2026-109`), misleading store operators with fabricated numbers.

### 2.5 Unnecessary Enterprise Phrasing / Non-Core Artifacts
- `apps/web/src/modules/DashboardModule.tsx` displayed accounting jargon (`Gross Sales (Ex-VAT)` / `Excl. income tax & depreciation`).
- `apps/web/src/components/layout/Sidebar.tsx` retains a `design-system` developer showcase route under `admin` (kept intact intentionally to avoid unrequested UI/route removals).

---

## 3. Implemented Simplifications & Fixes

| Area | File(s) Modified / Added | Summary of Change |
|---|---|---|
| **Sales & BI Formula Parity** | `apps/api/src/sales/sales-returns.service.ts`, `apps/api/src/reports/bi-sales-profit.service.ts` | Computed proportional `returnsExVat` and `returnTax` from `salesInvoiceItem.taxAmount / quantity`; `netSales = grossSales - discounts - returnsExVat`; `taxCollected` nets `returnTax`. Retained `returnsTotal` alongside `returnsExVat` for API backward compatibility. |
| **Default Tax Disabled (Optional)** | `prisma/schema.prisma`, `prisma/migrations/20261126080000_simplify_retail_tax_defaults/migration.sql`, `prisma/seed.ts`, `.env`, `.env.example`, `apps/api/src/products/dto/products.dto.ts`, `apps/api/src/products/products.service.ts` | Changed schema/DB column defaults to `defaultTaxRate = 0`, `taxRate = 0`, `isTaxable = false`; removed `0.14` DTO initializers; updated `ProductsService.create` to inherit `StoreSettings.defaultTaxRate` only when configured (`> 0`), else `0` / `false`, while honoring explicit per-product `isTaxable` overrides. |
| **Store Settings Backend API** | `apps/api/src/settings/` (`dto/settings.dto.ts`, `settings.service.ts`, `settings.controller.ts`, `settings.module.ts`), `apps/api/src/app.module.ts` | Added `GET /v1/settings/fiscal` (authenticated store header), `GET /v1/settings` (`settings:view`), and `PATCH /v1/settings` (`settings:edit`) persisting store name (EN/AR), default language, optional tax toggle/rate/number, and negative stock rule with `AuditLog` (`SETTINGS_UPDATED`). |
| **Frontend Settings & Tax UI** | `apps/web/src/modules/SettingsModule.tsx`, `apps/web/src/modules/ProductsModule.tsx`, `apps/web/src/context/AppContext.tsx`, `apps/web/src/App.tsx` | Connected `SettingsModule` & `AppContext` directly to PostgreSQL settings; removed fictional `310948271600003` and fake `INITIAL_NOTIFICATIONS`; added optional `Taxable Item` / `Tax Rate (%)` fields to `ProductsModule` (defaulting disabled/0%). |
| **Clean Receipts & Bilingual Labels** | `apps/web/src/components/pos/InvoicePreviewModal.tsx`, `apps/web/src/modules/PosModule.tsx`, `apps/web/src/i18n/translations.ts`, `apps/web/src/modules/DashboardModule.tsx` | Printed receipts show real store name + optional `taxNumber` only if configured and hide the tax line when `tax === 0`; POS hides tax row when `estVat === 0`; removed `(14%)` from `common.tax` & `revenue.vatCollected` translations; simplified Dashboard labels while keeping Arabic (`ar`) default. |

---

## 4. Regression Tests Executed After Final Code Changes

All checks were executed **after** the final code edit in this session and observed passing with zero skipped tests:

1. **Prisma Schema Validation:**
   - `npm run prisma:validate` -> Valid schema (`Command exited with code 0`).
2. **Non-Destructive Migration Applied (`tala_erp` PostgreSQL 16):**
   - `npx prisma migrate deploy --schema=prisma/schema.prisma` -> Applied `20261126080000_simplify_retail_tax_defaults`.
3. **API TypeScript Build (`@tala/api`):**
   - `npm --workspace=@tala/api run build` -> `tsc -p tsconfig.json` exited with code `0`.
4. **Web TypeScript Check & Production Bundle (`@tala/web`):**
   - `npm run typecheck:web && npm run build:web` -> `tsc --noEmit` + `tsc -b && vite build` (`1615 modules transformed`) exited with code `0`.
5. **API Unit & HTTP Mock Suite (`npm --workspace=@tala/api test -- --forceExit`):**
   - **`9/9` Suites Passed, `64/64` Tests Passed** (`auth.spec.ts`, `inventory.spec.ts`, `purchasing.spec.ts`, `sales.spec.ts`, `finance.spec.ts`, `reports.spec.ts`, `dashboard.spec.ts`, `phase-j-security.spec.ts`, `phase-k-observability.spec.ts`).
   - Updated `sales.spec.ts` Test 13 verified `grossSales = 8000`, `returnsTotal = 2280`, `returnsExVat = 2000`, `netSales = 6000`, `taxCollected = 840`, `cogs = 4200`, `grossProfit = 1800`.
6. **Real PostgreSQL 16 Integration Suite (`npm --workspace=@tala/api run test:pg`):**
   - **`6/6` Suites Passed, `40/40` Tests Passed** (`settings.postgres.e2e-spec.ts`, `sales.postgres.e2e-spec.ts`, `finance.postgres.e2e-spec.ts`, `reports.postgres.e2e-spec.ts`, `dashboard.postgres.e2e-spec.ts`, `phase-j-load.postgres.e2e-spec.ts`).
   - New `apps/api/src/settings/settings.postgres.e2e-spec.ts` verified on live PostgreSQL:
     - Store DB default disables tax (`defaultTaxRate = 0`, `taxEnabled = false`, `defaultLanguage = 'ar'`, `allowNegativeStock = false`).
     - Products omitting tax inherit `0%` / `isTaxable = false` when disabled, or store's optional `defaultTaxRate` when enabled via `PATCH /api/v1/settings` (while exempt `isTaxable = false` stays `0%`).
     - Reconciles `netSales = 370`, `taxCollected = 27`, `cogs = 190`, `grossProfit = 180`, `physicalCashBalance = 701`, and `bankBalance = 196` identically across `/v1/reports/sales`, `/v1/reports/sales-analytics`, `/v1/reports/profitability`, `/v1/financial-reports/summary`, `/v1/dashboard/control-center`, and `/v1/cash-shifts/:id/close`.

---

## 5. Remaining Operational & Future Notes (Non-Code Blockers)

1. **Pre-Existing Seeded `CAI-01` Dev Row:** In the local database (`tala_erp`), `stores` contains `CAI-01` with `0` users, `0` products, and `0` sales invoices. Because migration `20261126080000_simplify_retail_tax_defaults` alters column `DEFAULT` values non-destructively rather than rewriting existing rows, the pre-existing `CAI-01` `store_settings` row still holds `defaultTaxRate = 0.1400` until updated via Settings (`PATCH /api/v1/settings`) or recreated on a clean seed.
2. **Initial Admin Account & Production Pilot Infrastructure:** As documented separately in `docs/PHASE_K1_PILOT_GATE_REPORT.md`, `users = 0` in the database until the controlled initial `SUPER_ADMIN` bootstrap is run, and production HTTPS/backup/deployment checks remain separate from application simplification.
3. **Supported Tax Mode:** When optional tax is enabled, TALA ERP calculates **tax-exclusive** line rates (`Post-Discount Ex-Tax × rate`); tax-inclusive retail shelf pricing and purchasing VAT input-tax credit remain out of scope for this simple accessories store model.
4. **Optional Future UX Polish (Not Modified to Respect Strict Scope):** `Sidebar.tsx` / `App.tsx` still exposes the developer `DesignSystemModule` entry under `admin`, and `DashboardModule` / `ReportsModule` retain full BI charts for store owners who want deeper breakdowns.

