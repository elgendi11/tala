# TALA ERP — Database Design (Phase A)

**Engine**: PostgreSQL 16+  
**ORM**: Prisma  
**Default Currency**: `EGP` (Egyptian Pound)  
**Monetary Precision**: `DECIMAL(14, 2)` for amounts/prices, `DECIMAL(14, 4)` for moving weighted average cost.

## Entity Groups (44 Normalized Tables)
1. **Core & RBAC**: `Store`, `StoreSettings`, `User`, `Role`, `Permission`, `RolePermission`, `UserRole`, `RefreshToken`, `AuditLog`
2. **Products & Pricing**: `Category`, `Brand`, `Product`, `ProductVariant`, `ProductImage`, `Barcode`, `ProductPrice`
3. **Inventory & Costing**: `InventoryBalance`, `InventoryMovement`, `StockAdjustment`, `StockAdjustmentItem`, `StockCount`, `StockCountItem`
4. **Sales & POS**: `Customer`, `PaymentMethod`, `SalesInvoice`, `SalesInvoiceItem`, `SalesReturn`, `SalesReturnItem`, `Payment`
5. **Purchasing**: `Supplier`, `PurchaseOrder`, `PurchaseOrderItem`, `GoodsReceipt`, `GoodsReceiptItem`, `PurchaseInvoice`, `SupplierPayment`, `PurchaseReturn`
6. **Finance & Cash**: `ExpenseCategory`, `Expense`, `RevenueEntry`, `CashRegister`, `CashShift`, `CashMovement`
7. **Promotions**: `DiscountRule`, `Promotion`, `PromotionProduct`, `DiscountApproval`

## Key Integrity Rules
- Every table uses `UUID` primary keys (`@db.Uuid`) and `createdAt` / `updatedAt` timestamps.
- `ProductVariant.sku` and `Barcode.code` are globally unique.
- `SalesInvoice.idempotencyKey` is unique per store to prevent duplicate POS checkouts.
- `InventoryBalance` enforces unique `(storeId, variantId)` and non-negative stock by default.
- `CashMovement` separates physical cash (`CashSales`, `CashRefunds`, `CashIn`, `CashOut`) from card/bank settlements.

