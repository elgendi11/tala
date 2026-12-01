# TALA ERP — Phase K.1: Tax Calculation & Configuration Audit

**Audit Type:** Independent Tax & Accounting Integrity Audit (Read-Only)  
**Date:** 2026-11-26  
**Scope:** Prisma Schema, Products, POS Sales, Purchasing, Sales Returns, Financial Reports, BI Reports, Frontend UI  
**Policy:** Accounting behavior was **NOT** modified during this audit; all behavior and discrepancies are documented below with code and live PostgreSQL reconciliation evidence.  
**Tax Audit Verdict:** **CONDITIONAL — Backend POS tax engine is configurable and non-hardcoded, but 1 backend sales-report VAT discrepancy (`netSales`/`grossProfit`), 1 tax-collected reporting mismatch, and high-severity frontend UI/settings gaps exist.**

---

## 1. Tax Configuration & Hardcoding Assessment

### 1.1 Database Schema (`prisma/schema.prisma`)

- [`Product`](../prisma/schema.prisma#L336-L364): `taxRate Decimal @default(0.14) @db.Decimal(5, 4)` and `isTaxable Boolean @default(true)`.
- [`StoreSettings`](../prisma/schema.prisma#L167-L181): `defaultTaxRate Decimal @default(0.14) @db.Decimal(5, 4)` and `taxNumber String?`.
- [`SalesInvoiceItem`](../prisma/schema.prisma#L630-L651): snapshots `taxRate Decimal(5, 4)` and `taxAmount Decimal(14, 2)` at transaction time.
- [`PurchaseInvoice`](../prisma/schema.prisma#L845-L874): stores manual `subtotal`, `discountTotal`, `taxTotal`, `totalAmount`.
- [`RevenueEntry`](../prisma/schema.prisma#L1050-L1080): stores `netAmount`, `taxAmount`, `grossAmount` for `SALES_INVOICE`, `SALES_RETURN`, and manual revenue entries.

### 1.2 Where `0.14` / `14%` Appears vs. Runtime Calculation

| Location | Behavior | Is `14%` Hardcoded? | Assessment |
|---|---|---|---|
| [`PosService.checkout()`](../apps/api/src/sales/pos.service.ts#L214-L279) | Reads `variant.product.isTaxable ? new Decimal(variant.product.taxRate.toString()) : new Decimal(0)` per item | **No** — reads per-product rate from PostgreSQL | ✅ Correctly configurable & exempt-aware |
| [`PosService.searchProducts()`](../apps/api/src/sales/pos.service.ts#L73-L74) | Returns `taxRate: v.product.isTaxable ? Number(v.product.taxRate) : 0`, `isTaxable: v.product.isTaxable` | **No** — reads product DB record | ✅ Accurate API payload |
| [`ProductsService.create()`](../apps/api/src/products/products.service.ts#L138-L139) & [`CreateProductDto`](../apps/api/src/products/dto/products.dto.ts#L132-L143) | Falls back to `taxRate ?? 0.14`, `isTaxable ?? true` only if omitted | **Default only** (`StoreSettings.defaultTaxRate` ignored) | ⚠️ Fallback ignores store-level `StoreSettings.defaultTaxRate` |
| [`StoreSettings.defaultTaxRate`](../prisma/schema.prisma#L172) & `.env` `DEFAULT_VAT_RATE` | Seeded as `0.14` for `CAI-01` | Config exists, **never read** by any backend service | ⚠️ Unused store setting field |
| [`AppContext.tsx`](../apps/web/src/context/AppContext.tsx#L87) & [`SettingsModule.tsx`](../apps/web/src/modules/SettingsModule.tsx#L79-L86) | Local React state `vatRate` defaults to `0.14`; Save button shows toast only and **never calls backend API** | UI-only local state | 🔴 Misleading cosmetic control (has zero effect on POS/DB) |
| [`translations.ts`](../apps/web/src/i18n/translations.ts#L70) & [`InvoicePreviewModal.tsx`](../apps/web/src/components/pos/InvoicePreviewModal.tsx#L60) | Labels hardcode `"VAT (14%)"` / `"ضريبة القيمة المضافة (14%)"` (`common.tax`), `"VAT Collected (14%)"` (`revenue.vatCollected`), and hardcoded `VAT #310948271600003` | **Hardcoded UI display text** | 🟡 Displays `14%` label even for `0%` exempt or `5%` custom-rate baskets |
| [`ProductsModule.tsx`](../apps/web/src/modules/ProductsModule.tsx#L61-L159) | Product Create/Edit form omits `taxRate` and `isTaxable` completely | **UI forces API default (`0.14`, `true`)** | 🔴 Staff cannot set `0%` exempt or custom tax rates via UI |

---

## 2. Detailed Functional Verification (Code + Live Isolated PostgreSQL Proof)

To verify non-hardcoded tax behavior empirically without touching the `tala_erp` database, an isolated PostgreSQL 16 test cycle was executed (`tala_erp_k1_recon_1795668362`) with three products configured simultaneously:
- **`K1-TAX-14`**: `sellingPrice = 1000.00`, `isTaxable = true`, `taxRate = 0.14` (14%)
- **`K1-EXEMPT-0`**: `sellingPrice = 500.00`, `isTaxable = false`, `taxRate = 0.14` (exempt override test)
- **`K1-TAX-05`**: `sellingPrice = 200.00`, `isTaxable = true`, `taxRate = 0.05` (5% custom rate)

### 2.1 Tax-Exclusive vs. Tax-Inclusive Pricing

- **Current Implementation:** `PosService.checkout()` treats `sellingPrice` as strictly **tax-exclusive**. Tax is always added on top of net price:
  $$\text{netTaxable} = \text{round}_2(\text{lineGross} - \text{lineDiscount} - \text{invoiceDiscountShare})$$
  $$\text{taxAmount} = \text{round}_2(\text{netTaxable} \times \text{taxRate}), \qquad \text{lineTotal} = \text{round}_2(\text{netTaxable} + \text{taxAmount})$$
- **Tax-Inclusive Pricing:** **Not supported** anywhere in Prisma schema, `PosService`, `PosModule.tsx`, or `SalesReturnsService`. If retail boutique tags display VAT-inclusive shelf prices, operators would need to enter pre-VAT base prices unless tax-inclusive calculation is explicitly implemented and tested in a future phase.

### 2.2 Discounts Before Tax (Verified)

In our live isolated checkout (`2 × K1-TAX-14` + `1 × K1-EXEMPT-0` + `2 × K1-TAX-05`, invoice `discountPercent = 10%`):
- Gross Subtotal = `2,000.00 + 500.00 + 400.00 = 2,900.00 EGP`
- 10% Invoice Discount allocated proportionally: `200.00`, `50.00`, `40.00` (`discountTotal = 290.00 EGP`)
- Post-discount taxable amounts: `1,800.00`, `450.00`, `360.00` (Total Ex-VAT `2,610.00 EGP`)
- Computed Line Taxes (`ROUND_HALF_UP`, `Decimal.js` precision `28`):
  - `K1-TAX-14`: `1,800.00 × 0.14 = 252.00 EGP` (`lineTotal = 2,052.00`)
  - `K1-EXEMPT-0`: `450.00 × 0 = 0.00 EGP` (`lineTotal = 450.00`, `isTaxable=false` zeroed out the `0.14` field)
  - `K1-TAX-05`: `360.00 × 0.05 = 18.00 EGP` (`lineTotal = 378.00`)
- Total Invoice Tax = **`270.00 EGP`** *(if `14%` had been hardcoded, tax would have been `365.40 EGP`)*; `grandTotal = 2,880.00 EGP`.
- Frontend POS estimate preview ([`PosModule.tsx`](../apps/web/src/modules/PosModule.tsx#L173-L182)) applies `c.variant.taxRate` after `discountPct`, matching server math (authoritative totals come from server response).

### 2.3 Sales Returns Tax Reversal (Verified)

In [`SalesReturnsService.processReturn()`](../apps/api/src/sales/sales-returns.service.ts#L190-L210):
- Computes proportional per-unit refund & tax directly from the **stored historical** `SalesInvoiceItem.lineTotal` and `SalesInvoiceItem.taxAmount` (never re-queries live `Product.taxRate`).
- Observed return of `1 × K1-TAX-14`: `perUnitTotal = 2,052.00 / 2 = 1,026.00`, `perUnitTax = 252.00 / 2 = 126.00`.
- Persists negative `RevenueEntry` (`SALES_RETURN`: `netAmount = -900.00`, `taxAmount = -126.00`, `grossAmount = -1,026.00`).
- **Rounding Edge Case Note:** Using `dMoney(perUnitTax.mul(qty))` per partial return could accumulate ±`0.01 EGP` across multiple partial returns of a multi-unit line with non-divisible cent tax (e.g., 3 units with `0.10 EGP` total tax). Full or single-remaining-unit capping is not explicitly clamped to `invItem.taxAmount - priorReturnedTax`.

### 2.4 Purchasing & Manual Non-POS Revenue Tax

- **Purchase Invoices ([`PurchaseFinanceService.createInvoice()`](../apps/api/src/purchasing/purchase-finance.service.ts#L68-L72)):** Accepts manual `subtotal`, `discountTotal`, `taxTotal` (`const taxTotal = roundMoney(dto.taxTotal ?? 0)`). It does **not** auto-derive VAT from `Product.taxRate`, and [`PurchasesModule.tsx`](../apps/web/src/modules/PurchasesModule.tsx) currently has no UI form to submit purchase invoices (API-only). Also note [`PurchaseFinanceService`](../apps/api/src/purchasing/purchase-finance.service.ts#L23-L29) and [`PurchasesService`](../apps/api/src/purchasing/purchases.service.ts#L17-L23) use JS `Math.round((v + Number.EPSILON) * 100) / 100` instead of [`Decimal.js`](../apps/api/src/common/decimal.util.ts).
- **Manual Revenue ([`RevenuesService.createManualRevenue()`](../apps/api/src/finance/revenues.service.ts#L104-L106)):** Uses `dMoney(dto.netAmount)`, `dMoney(dto.taxAmount ?? 0)`, `grossAmount = dMoney(netAmount + taxAmount)` with explicit operator tax entry in [`RevenueModule.tsx`](../apps/web/src/modules/RevenueModule.tsx#L492-L497).

---

## 3. Identified Reporting Discrepancies & Gaps

### Discrepancy 1 (HIGH Accounting Bug): `GET /api/v1/reports/sales` Subtracts VAT-Inclusive Refunds from Ex-VAT Sales

**File:** [`apps/api/src/sales/sales-returns.service.ts`](../apps/api/src/sales/sales-returns.service.ts#L389-L405)  
**Consumed by:** [`RevenueModule.tsx`](../apps/web/src/modules/RevenueModule.tsx#L111) KPI cards (*Gross Sales*, *Net Revenue*)

In `getSalesReport()`:
```ts
for (const ret of returns) {
  returnsTotal = returnsTotal.plus(ret.refundTotal.toString()); // <-- VAT-INCLUSIVE (1,026.00)
}
const netSales = dMoney(grossSales.minus(discounts).minus(returnsTotal)); // <-- subtracts from EX-VAT (2,900 - 290)
```
Whereas [`BiSalesProfitService`](../apps/api/src/reports/bi-sales-profit.service.ts#L136-L138), [`FinancialReportsService`](../apps/api/src/finance/financial-reports.service.ts#L189-L191), and `DashboardService` deduct **returns ex-VAT** (`900.00`).

**Empirically Observed Impact in Controlled Cycle:**

| Metric | Expected / BI & Finance Services | `GET /api/v1/reports/sales` (`RevenueModule`) | Variance |
|---|---|---|---|
| `netSales` | `1,710.00 EGP` | **`1,584.00 EGP`** | **`-126.00 EGP`** *(returned VAT deducted from ex-VAT net sales)* |
| `grossProfit` | `850.00 EGP` | **`724.00 EGP`** | **`-126.00 EGP`** |

### Discrepancy 2 (MEDIUM): `taxCollected` Ignores Return VAT Reversals on Sales Reports

- Both `GET /api/v1/reports/sales` ([`sales-returns.service.ts`](../apps/api/src/sales/sales-returns.service.ts#L373)) and `GET /api/v1/reports/sales-analytics` ([`bi-sales-profit.service.ts`](../apps/api/src/reports/bi-sales-profit.service.ts#L123)) return **`taxCollected = 270.00 EGP`** (gross invoiced tax) even after returning `126.00 EGP` of VAT.
- Meanwhile, the [`revenue_entries`](../apps/api/src/finance/revenues.service.ts) ledger and `GET /api/v1/reports/financial` (`revenueCategories`) correctly record `+270.00` (`SALES_INVOICE`) and `-126.00` (`SALES_RETURN`) = **`144.00 EGP` net VAT**. Reporting gross VAT collected without netting or displaying return VAT alongside `netSales` (which IS net of returns) can mislead VAT return filings.

### Gap 3 (HIGH UI): `ProductsModule` Cannot View/Edit `taxRate` or `isTaxable`
Operators cannot mark items exempt or assign custom VAT rates in [`ProductsModule.tsx`](../apps/web/src/modules/ProductsModule.tsx); all UI-created products silently receive `0.14` and `isTaxable = true`.

### Gap 4 (HIGH UI): `SettingsModule` VAT Input Is Disconnected (Cosmetic Only) & Labels Hardcode `14%`
[`SettingsModule.tsx`](../apps/web/src/modules/SettingsModule.tsx#L79-L86) saves nothing to the backend; `VAT (14%)` translation strings and `VAT #310948271600003` receipt header are hardcoded strings regardless of store/product configuration.

### Gap 5 (LOW-MEDIUM): `StoreSettings.defaultTaxRate` Never Consumed & Tax-Inclusive Pricing Absent
[`StoreSettings.defaultTaxRate`](../prisma/schema.prisma#L172) and `.env` `DEFAULT_VAT_RATE` are never read when creating products; tax-inclusive shelf pricing is unsupported.

---

## 4. Verdict

**TAX AUDIT VERDICT: CONDITIONAL**

- Core POS checkout calculation (`PosService`), discount-before-tax treatment, exempt/custom rate support in DB, proportional return tax reversal (`SalesReturnsService`), and BI profitability/finance summaries are **decimal-safe and accurate**.
- **Required fixes prior to full retail rollout:**
  1. Fix `SalesReturnsService.getSalesReport()` `netSales` to deduct ex-VAT return net instead of VAT-inclusive `refundTotal` (resolving the `-126.00 EGP` discrepancy on `RevenueModule.tsx`), and report/net return VAT consistently.
  2. Expose `isTaxable` + `taxRate` controls in `ProductsModule.tsx`, remove or wire `SettingsModule.tsx` VAT & VAT ID to real backend `StoreSettings`, and parameterize the `"VAT (14%)"` label in receipts/UI.
  3. Document explicitly to store staff that all POS retail prices in `1.0.0` are **tax-exclusive** and purchase invoice VAT is **manually entered**.

