# TALA ERP — Phase H Pre-Implementation Audit
## Advanced Reporting & Business Intelligence Engine

**Date**: 2026-11-25  
**Scope**: Complete schema, backend aggregation, financial reconciliation, and frontend BI audit prior to implementing Phase H.

---

## 1. Existing Data & Reporting Assets Inspected

1. **Database Schema (`prisma/schema.prisma`) & Migrations (`20261125200602_init_tala_erp`, `20261125231500_phase_g_finance`)**:
   - **Sales**: `SalesInvoice` (`storeId`, `cashierId`, `cashShiftId`, `customerId`, `subtotal`, `discountTotal`, `taxTotal`, `grandTotal`, `status`, `createdAt`), `SalesInvoiceItem` (`variantId`, `quantity`, `unitPrice`, `unitCost Decimal(14,4)`, `discountAmount`, `taxAmount`, `lineTotal`), `SalesReturn` (`storeId`, `salesInvoiceId`, `customerId`, `refundMethodCode`, `refundTotal`, `createdAt`), `SalesReturnItem` (`salesInvoiceItemId`, `variantId`, `quantity`, `refundAmount`, `disposition`), `Payment` (`salesInvoiceId`, `paymentMethodId`, `amount`, `isRefund`), and `PaymentMethod` (`code`, `name`, `nameAr`, `isPhysicalCash`).
   - **Inventory & Products**: `Category`, `Brand`, `Product`, `ProductVariant` (`sku`, `reorderPoint`), `InventoryBalance` (`storeId`, `variantId`, `quantity`, `reservedQty`, `damagedQty`, `quarantinedQty`, `averageCost Decimal(14,4)` MWAC), `InventoryMovement` (`storeId`, `variantId`, `type`, `quantityDelta`, `unitCost`, `previousBalance`, `newBalance`, `balanceAfter`, `referenceType`, `referenceId`, `createdAt`).
   - **Purchasing & Suppliers**: `Supplier` (`openingBalance`, `balance`, global directory), `PurchaseOrder` (`storeId`, `supplierId`, `poNumber`, `totalCost`, `status`, `createdAt`), `PurchaseOrderItem` (`orderedQty`, `receivedQty`, `unitCost`, `landedUnitCost`), `GoodsReceipt`, `GoodsReceiptItem` (`receivedQty`, `acceptedQty`, `damagedQty`, `rejectedQty`, `unitCost`, `landedUnitCost`), `PurchaseInvoice` (`storeId`, `supplierId`, `invoiceDate`, `totalAmount`, `paidAmount`, `paymentStatus`), `SupplierPayment` (`storeId`, `supplierId`, `amount`, `method`, `paidAt`), `PurchaseReturn`, `PurchaseReturnItem` (`quantity`, `unitCost`, `lineCredit`, `condition`).
   - **Finance & Cash**: `Expense`, `ExpenseCategory` (`parentId`), `ExpensePayment` (`storeId`, `expenseId`, `channel`, `paymentMethodCode`, `amount`, `paidAt`), `RevenueEntry` (`storeId`, `revenueCategoryId`, `customerId`, `sourceType`, `status`, `netAmount`, `taxAmount`, `grossAmount`, `channel`, `recognizedAt`), `CashShift`, `CashMovement` (`cashShiftId`, `type`, `amount`, `createdAt`), `FinancialMovement` (`storeId`, `channel`, `direction`, `amount`, `sourceType`, `occurredAt`).
2. **Existing Report Logic**:
   - `SalesReturnsService.getSalesReport` (`GET /api/v1/reports/sales`): loads full `salesInvoice` + `salesReturn` tables into JS memory; no multi-dimension grouping, pagination, or product/category/brand/customer/cashier filtering. Note: `getSalesReport` subtracts tax-inclusive `ret.refundTotal` from ex-VAT `subtotal - discountTotal`, whereas `FinancialReportsService.getFinancialSummary` uses ex-VAT `RevenueEntry` (`SALES_RETURN.netAmount`).
   - `FinancialReportsService` (`GET /api/v1/financial-reports/summary`, `/cash-balances`, `/export`): computes summary statement (`Gross Profit = Net Sales - COGS`, `Operating Result = Gross Profit + Other Operating Revenue - Operating Expenses`) in JS after fetching full store records; CSV export does not yet prepend a UTF-8 BOM (`\uFEFF`) for Excel Arabic compatibility.
   - `InventoryService.getBalances` & `getLowStockAlerts` & `getMovements`: paginated balances and movements exist; lacks valuation summary across all SKUs without full-row pagination bias, slow/dead stock analysis, and damaged/quarantined BI views.
   - `SuppliersService.getStatement`: reconciles `openingBalance + totalInvoiced - totalPaid - totalReturned` against `Supplier.balance`, but `Supplier` is global while `PurchaseInvoice` / `SupplierPayment` / `PurchaseReturn` carry `storeId`.
3. **Frontend (`apps/web/src/modules/ReportsModule.tsx` & `DashboardModule.tsx`)**:
   - `ReportsModule.tsx` currently shows only the Phase G single-page Operating Statement + 3 treasury balances + basic CSV download without interactive navigation tabs, charts, granular filters, sortable paginated tables, or Arabic Excel UTF-8 BOM encoding.

---

## 2. Gaps & Architectural Limitations Identified

1. **No FIFO/Batch Lot Cost Layers for Inventory Aging**:
   - Inventory uses **Moving Weighted Average Cost (MWAC)** in `InventoryBalance`. Individual stock units do not store receipt timestamps or batch/lot IDs.
   - **Rule**: Phase H must NOT fabricate FIFO age buckets (`0-30 / 31-60 / 90+` value by lot). Instead, Phase H provides movement-verified age indicators (`lastInboundAt`, `lastSaleAt`, `daysSinceLastInbound`, `daysSinceLastSale`) directly from `InventoryMovement`, explicitly documenting this limitation.
2. **Historical COGS Must Come Strictly From `SalesInvoiceItem.unitCost`**:
   - Current `Product.purchaseCost` or `InventoryBalance.averageCost` changes with every new receipt. Profitability and margin reports must always compute COGS from `SalesInvoiceItem.unitCost` (less `SalesInvoiceItem.unitCost * returnedQty` for `RESELLABLE` `SalesReturnItem`s), matching Phase F & Phase G.
3. **Sales Tax & Ex-VAT Reconciliation Across POS & Finance**:
   - POS `SalesInvoice` stores ex-VAT `subtotal` and `discountTotal`, while `SalesReturn.refundTotal` and `SalesReturnItem.refundAmount` include proportional VAT.
   - To reconcile Sales BI Reports 100% with Phase G `FinancialReportsService` (`RevenueEntry`), ex-VAT net return revenue per return is obtained from proportional ex-VAT line calculations (`refundAmount - proportional line tax` or `RevenueEntry.netAmount` for `SALES_RETURN`). Meanwhile `GET /api/v1/reports/sales` stays untouched for Phase F backward compatibility.
4. **Supplier Balance Store Scope**:
   - `Supplier` table has no `storeId`. In multi-store environments, per-store purchasing liabilities must be calculated from store-scoped `PurchaseInvoice` (`totalAmount - paidAmount`) minus store-scoped `PurchaseReturn` (`totalCredit`) / unapplied `SupplierPayment`, while also reporting reconciled supplier directory ledger balance where applicable.
5. **Customer Lifetime Metrics Across Stores vs. Per Store**:
   - `Customer` holds global `lifetimeSpend` & `visitsCount` updated across checkouts. Phase H Customer BI reports must scope queries to `SalesInvoice` / `SalesReturn` filtered by `storeId` (cross-store isolation!) so Store A never sees Store B's customer transactions or revenue.
6. **Missing Database Aggregation & Composite Range Indexes**:
   - Currently several report queries load whole tables into memory (`findMany` without SQL aggregation). Phase H should execute SQL aggregations (`SUM`, `COUNT`, `GROUP BY`, `FILTER`, CTEs) directly in PostgreSQL (`prisma.$queryRaw` / `Prisma.sql`), return database-paginated result sets, and add targeted composite indexes:
     - `sales_invoices`: `(storeId, status, createdAt)` and `(storeId, cashierId, createdAt)`
     - `sales_returns`: `(storeId, createdAt)`
     - `inventory_movements`: `(storeId, type, createdAt)`
     - `purchase_orders`: `(storeId, createdAt)`
     - `purchase_invoices`: `(storeId, supplierId, invoiceDate)`
     - `supplier_payments`: `(storeId, paidAt)`
     - `purchase_returns`: `(storeId, createdAt)`
     - `expense_payments`: `(storeId, paidAt)`
     - `financial_movements`: `(storeId, occurredAt, channel)`
7. **Operating Result Labeling**:
   - Because income tax provisions and asset depreciation are outside scope, profit reports must label bottom-line operating profitability as **Operating Result**, never **Net Profit**.
8. **Arabic CSV / Excel Compatibility**:
   - Exports must return `Content-Type: text/csv; charset=utf-8` with leading UTF-8 BOM (`\uFEFF`) and RFC-4180 cell escaping (plus formula-injection sanitization for leading `=`, `+`, `-`, `@` characters unless negative numbers, wait: handle leading `=`, `+`, `@` cleanly) so Arabic headers/names open cleanly in Microsoft Excel.

