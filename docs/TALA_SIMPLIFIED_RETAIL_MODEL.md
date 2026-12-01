# TALA ERP — Simplified Retail Business Model

**Target Business:** Small accessories retail store (watches, bags, jewelry, sunglasses, leather goods, gift items).  
**Accounting Model:** Simple Retail Accounting (cash-drawer + invoice/costing/margin tracking without double-entry General Ledger complexity).  
**Default Language & Currency:** Arabic (`ar`, RTL) by default with full English (`en`, LTR) support; `EGP` (Egyptian Pound).

---

## 1. Design Philosophy & Scope Boundaries

TALA ERP is structured around daily store operations that a shop owner, store manager, and cashier can operate without an accountant:

| Included (Simple Retail Core) | Intentionally Excluded (No Enterprise Bloat) |
|---|---|
| Sales & POS invoices (`sales_invoices`, split Cash/Card/Apple Pay/Bank) | Double-entry Chart of Accounts / Journal Entries / Trial Balance |
| Sales returns (`RESELLABLE`, `DAMAGED`, `QUARANTINED` dispositions) | Balance Sheet / Cash Flow Statement (IAS/IFRS schedules) |
| Purchases (`PurchaseOrder`, `GoodsReceipt`, `PurchaseInvoice`, `PurchaseReturn`) & supplier balances | Multi-entity intercompany consolidations & cost centers |
| Moving Weighted Average Cost (MWAC) inventory valuation & negative-stock protection | Complex automated tax filing / e-invoicing government gateway modules |
| Cash register shifts with drawer reconciliation (`expectedCash` vs `actualCounted`) | Multi-level enterprise accounting approval committees |
| Operating expenses, manual other operating income, and bank/cash balances | Fixed-asset depreciation & income-tax accrual engines |
| Daily & monthly Sales, Gross Profit, and Operating Profit summaries | Complex FIFO lot-layer tracking |

---

## 2. Store-Owner Priorities Reflected Across UI & API

### 2.1 Executive Dashboard (`GET /api/v1/dashboard/control-center` & `DashboardModule.tsx`)
Focused directly on the metrics a retail owner checks daily:
- **Gross & Net Sales** (period-over-period comparison).
- **Gross Profit & Operating Profit** (after operating expenses and other operating income).
- **Cash in Register (`physicalCashBalance`)** strictly separated from **Bank / Card Balance (`bankBalance`)**.
- **Total Inventory Valuation** (using store-level MWAC across sellable balances).
- **Today's Expenses & Action Alerts** (low-stock items, out-of-stock SKUs, open shifts / drawer variance, pending approvals).
- **Best-Selling Products & Category Performance**.
- **Supplier Outstanding Balances**.

### 2.2 Optional & Configurable Tax Model
- **Default Disabled:** New stores (`StoreSettings.defaultTaxRate = 0`) and new products (`Product.isTaxable = false`, `Product.taxRate = 0`) disable tax by default across Prisma defaults, DTOs, `.env`, `.env.example`, `prisma/seed.ts`, and UI forms.
- **No Fictional Tax Identity:** Removed hardcoded fictional tax ID `310948271600003` and hardcoded `VAT (14%)` UI labels. Printed POS receipts (`InvoicePreviewModal.tsx`) omit any tax line when `tax === 0` and only display a tax registration number when explicitly saved by the owner.
- **Configurable When Needed:** Owners with `'settings:edit'` permission can turn on optional tax in Settings (`PATCH /api/v1/settings` -> `taxEnabled`, `defaultTaxRate`, `taxNumber`), and override per-product taxability (`isTaxable`, `taxRate`, or exempt `isTaxable = false`) in `ProductsModule.tsx` / `POST /api/v1/products`.
- **When Store Tax Is Enabled:** New products created without explicit per-product tax overrides inherit `StoreSettings.defaultTaxRate`; when disabled (`0`), tax defaults to `0%` and `isTaxable = false`.

### 2.3 Inventory Reliability
- **Immutable Ledger + Balances:** Every sale, return, receipt, adjustment, transfer, and physical stock count writes an atomic `InventoryMovement` row alongside `InventoryBalance` inside serializable/transactional PostgreSQL guards (`allowNegativeStock = false` by default).
- **SKUs, Barcodes & Variants:** Single-unit default variant or multi-variant SKUs/barcodes supported (`Product`, `ProductVariant`, `Barcode`).
- **Low-Stock Protection & Alerts:** Per-product `reorderPoint` drives low-stock/out-of-stock indicators in Dashboard and Inventory BI reports.

---

## 3. Daily Retail Workflow Map

1. **Configuration (`SettingsModule` / `/api/v1/settings`):** Owner configures store name (AR/EN), default language (`ar` default), negative stock policy (`false` default), and optional tax toggle/rate/registration number (`false` / `0%` default).
2. **Catalog & Opening Stock (`ProductsModule` & `InventoryModule`):** Define products with SKU, barcode, purchase cost, selling price, minimum selling price, reorder point, and optional tax exemption/rate; load opening balances (`POST /api/v1/inventory/opening-stock`).
3. **Purchasing (`PurchasesModule` & `SuppliersModule`):** Create PO -> approve -> receive goods (`GoodsReceipt` updates stock qty + MWAC) -> log `PurchaseInvoice` -> record `SupplierPayment` (separated Cash vs Bank) or `PurchaseReturn` -> track exact `supplier.balance`.
4. **POS Shift & Checkout (`PosModule`):** Open `CashShift` with float -> scan/search variants -> optional discount -> Cash/Card/Apple Pay/Bank/Split payments -> snapshot `unitCost` & optional `taxRate` on `SalesInvoiceItem` -> record `RevenueEntry` (`SALES_INVOICE`) and `CashMovement` (`CASH_SALE` for physical cash only).
5. **Returns (`SalesReturnsService`):** Partial or full returns by disposition (`RESELLABLE` restores sellable stock & net COGS; `DAMAGED` / `QUARANTINED` routes to separate buckets leaving net COGS expensed); proportional ex-VAT revenue and tax reversed automatically.
6. **Expenses & Other Revenue (`ExpensesModule`, `RevenueModule`):** Track cash or bank expenses (without double-counting supplier invoice payments) and any manual non-POS operating revenue.
7. **Shift Closing & Owner Summary:** Count physical cash in drawer vs `expectedCash` (`CashShift.cashDifference`); review reconciled daily/monthly sales, margin, cash vs bank balances, and inventory valuation on Dashboard & Reports.

---

## 4. Verification Snapshot

- **API Build (`tsc -p tsconfig.json`) & Prisma Schema Validate:** Passed after all code edits.
- **Web TypeScript Check (`tsc --noEmit`) & Vite Production Build:** Passed (`dist/` built cleanly).
- **API Unit Tests (`jest --runInBand --forceExit`):** `9/9` suites, `64/64` tests passed.
- **Real PostgreSQL 16 Integration Suite (`jest --runInBand --testRegex=\.postgres\.e2e-spec\.ts$`):** `6/6` suites, `40/40` tests passed, including cross-report parity verification in `apps/api/src/settings/settings.postgres.e2e-spec.ts`.
- **Database State:** Migration `20261126080000_simplify_retail_tax_defaults` applied non-destructively to `tala_erp`. Historical/seeded store `CAI-01` currently has `0` users, `0` products, and `0` sales invoices (`CAI-01` row in `store_settings` retains its pre-migration seeded `defaultTaxRate = 0.1400` untouched until updated via `PATCH /api/v1/settings` or re-seeded on a fresh database).

