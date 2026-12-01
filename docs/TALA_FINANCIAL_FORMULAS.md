# TALA ERP — Financial Formulas & Reconciliation Specification

All monetary calculations in `@tala/api` use arbitrary-precision `decimal.js` (`dMoney`, rounding `ROUND_HALF_UP` to 2 decimal places for money; 4 decimal places `dCost` for MWAC unit costs) and consistent PostgreSQL `NUMERIC(14,2)` / `NUMERIC(14,4)` arithmetic.

---

## 1. Core Sales & Profit Formulas (Unified Across All Engines)

All 5 reporting/dashboard endpoints now implement the exact same equations:
- `GET /api/v1/reports/sales` (`SalesReturnsService.getSalesReport`)
- `GET /api/v1/reports/sales-analytics` (`BiSalesProfitService.getSalesAnalytics`)
- `GET /api/v1/reports/profitability` (`BiSalesProfitService.getProfitabilityReport`)
- `GET /api/v1/financial-reports/summary` (`FinancialReportsService.getFinancialSummary`)
- `GET /api/v1/dashboard/control-center` (`DashboardService.getControlCenter`)

### 1.1 Sales & Tax Decomposition
For every non-cancelled `SalesInvoiceItem` (`invItem`):
- **Gross Line Amount (Ex-Tax):**
  $$\text{LineGross} = \text{quantity} \times \text{unitPrice}$$
- **Line Discount Allocation:** proportional share of invoice discount (post-discount line total = `LineGross - LineDiscount`).
- **Line Tax (only when `Product.isTaxable = true` and `Product.taxRate > 0`; tax-exclusive pricing):**
  $$\text{LineTax} = \text{round}_2\!\left((\text{LineGross} - \text{LineDiscount}) \times \text{taxRate}\right)$$
- **Customer Payable Line Total:**
  $$\text{LineTotal} = (\text{LineGross} - \text{LineDiscount}) + \text{LineTax}$$

For every `SalesReturnItem` (`retItem` returning `retQty` units of `invItem`):
- **Total Refund (Incl. Proportional Tax):**
  $$\text{ReturnRefundTotal} = \text{round}_2\!\left(\frac{\text{invItem.lineTotal}}{\text{invItem.quantity}} \times \text{retQty}\right)$$
- **Returned Tax Reversal:**
  $$\text{ReturnTax} = \text{round}_2\!\left(\frac{\text{invItem.taxAmount}}{\text{invItem.quantity}} \times \text{retQty}\right)$$
- **Returns Ex-Tax (Revenue Deduction):**
  $$\text{ReturnsExTax} = \text{ReturnRefundTotal} - \text{ReturnTax}$$

### 1.2 Aggregated Retail Income Statement
$$\text{Gross Sales} = \sum \text{LineGross}$$
$$\text{Discounts} = \sum \text{LineDiscount}$$
$$\text{Net Sales} = \text{Gross Sales} - \text{Discounts} - \text{ReturnsExTax}$$
$$\text{Net Tax Collected} = \sum \text{LineTax} - \sum \text{ReturnTax}$$
$$\text{Cost of Goods Sold (COGS)} = \sum (\text{SoldQty} \times \text{invItem.unitCost}) - \sum_{\text{disposition}=\text{RESELLABLE}} (\text{ReturnedQty} \times \text{invItem.unitCost})$$
$$\text{Gross Profit} = \text{Net Sales} - \text{COGS}$$
$$\text{Operating Profit} = \text{Gross Profit} + \text{Other Operating Income} - \text{Operating Expenses}$$

> **Notes:**
> 1. Sales invoices record snapshot `invItem.unitCost` at checkout time; subsequent inventory purchase-cost changes never rewrite historical COGS.
> 2. Returned items with `DAMAGED` or `QUARANTINED` disposition do **not** credit back COGS and do **not** increment sellable inventory (`InventoryBalance.quantity`), keeping damaged-return loss transparently reflected in net margin.
> 3. Cash collected is **never** summed into Revenue; POS revenue is recognized strictly from `SalesInvoice` / `SalesReturn` (`RevenueEntry` links `sourceType = 'SALES_INVOICE' | 'SALES_RETURN'`), preventing double-counting.
> 4. Supplier invoice payments (`SupplierPayment`) settle Accounts Payable and deduct Cash/Bank balances without inflating Operating Expenses (inventory cost enters P&L via COGS when sold).

---

## 2. Inventory Costing & Valuation (MWAC)

When stock is received (`opening-stock` or `GoodsReceipt` with landed unit cost including allocated freight/fees):
$$\text{NewQuantity} = Q_{\text{prev}} + Q_{\text{in}}$$
$$\text{NewMWAC} = \text{round}_4\!\left(\frac{(Q_{\text{prev}} \times \text{MWAC}_{\text{prev}}) + (Q_{\text{in}} \times \text{UnitCost}_{\text{in}})}{Q_{\text{prev}} + Q_{\text{in}}}\right)$$
$$\text{Sellable Inventory Valuation} = \sum \left(\text{InventoryBalance.quantity} \times \text{InventoryBalance.averageCost}\right)$$

*(Previously when $Q_{\text{prev}} \le 0$, $\text{NewMWAC} = \text{round}_4(\text{UnitCost}_{\text{in}})$.)*

---

## 3. Cash Register & Physical Cash vs Bank Separation

### 3.1 Cash Shift Closing Equation (`CashShiftsService.computeShiftCashSummary`)
$$\text{Expected Closing Cash} = \text{Opening Cash} + \text{Cash Sales} + \text{Cash In (Receipts)} - \text{Cash Refunds} - \text{Cash Expenses / Out}$$
$$\text{Cash Difference} = \text{Actual Counted Cash} - \text{Expected Closing Cash}$$

Strictly enforced rules:
- Only payment methods marked `isPhysicalCash = true` (`CASH`) generate `CashMovement` (`CASH_SALE`, `CASH_REFUND`).
- Card (`CARD`), Apple Pay (`APPLE_PAY`), and Bank Transfer (`BANK_TRANSFER`) route exclusively to `bankBalance` (recorded via `Payment` + `FinancialMovement` on `BANK` channel) and are **excluded** from the cash drawer.
- Cash expenses (`channel = 'CASH'`) and manual cash adjustments (`CASH_IN`, `CASH_OUT`) require an active `cashShiftId` and post `CashMovement` rows accordingly.

### 3.2 Treasury Cash & Bank Balances (`FinancialReportsService.getCashAndBankBalances`)
- **Physical Cash Balance:** $\sum \text{Opening Floats} + \sum \text{Cash Sales} + \sum \text{Cash In} - \sum \text{Cash Refunds} - \sum \text{Cash Out}$ across shifts.
- **Bank Balance:** Card/Apple Pay/Bank Transfer POS receipts - Card/Bank Refunds + Bank-channel manual revenues - Bank-channel expense payments - Bank-channel supplier payments.

---

## 4. Supplier Balance Reconciliation (`PurchasingService` / `SuppliersService`)

$$\text{Supplier Outstanding Balance} = \sum \text{Approved/Posted Purchase Invoices} - \sum \text{Supplier Payments} - \sum \text{Purchase Returns}$$

---

## 5. Worked Verification (Real PostgreSQL Run: `settings.postgres.e2e-spec.ts`)

Scenario executed and verified end-to-end against PostgreSQL 16 (`test:pg`, Test 2):
1. Store configured with optional `10%` tax (`PATCH /api/v1/settings`).
2. Product A (taxable `10%`, cost `50`, price `100`): opening stock `10`. Product B (exempt `isTaxable = false`, cost `20`, price `50`): opening stock `10`.
3. Open Cash Shift with **500.00 EGP**.
4. **Sale 1:** `4` x Product A (`400.00` gross), `10%` discount (`-40.00`) -> Net Ex-Tax `360.00`, Tax (`10%`) `36.00`, Total `396.00`. Split payment: `200.00 CASH` + `196.00 CARD`.
5. **Sale 2:** `2` x Product B (`100.00` gross, `0` tax) paid `100.00 CASH`.
6. **Return:** `1` x Product A returned (`RESELLABLE`) refunded in `CASH`: `99.00` total (`90.00` ex-tax + `9.00` tax).

Reconciled Observed API Outputs:
- **Gross Sales:** `400 + 100 = 500.00`
- **Discounts:** `40.00`
- **Returns Total (Incl. Tax Refund):** `99.00` (`returnsExVat = 90.00`, `returnTax = 9.00`)
- **Net Sales (all 5 endpoints agree):** `500.00 - 40.00 - 90.00 = 370.00 EGP`
- **Net Tax Collected (`/reports/sales` & `/reports/sales-analytics` agree):** `36.00 - 9.00 = 27.00 EGP`
- **Net COGS (all reporting endpoints agree):** `(4 × 50 + 2 × 20) - (1 × 50) = 190.00 EGP`
- **Gross Profit (all 5 endpoints agree):** `370.00 - 190.00 = 180.00 EGP`
- **Physical Cash Drawer (`expectedCash` & `physicalCashBalance` agree):** `500 + 200 + 100 - 99 = 701.00 EGP` (`CashDifference = 0`)
- **Bank / Card Balance (`bankBalance` agrees):** `196.00 EGP` (strictly excluded from physical cash).

