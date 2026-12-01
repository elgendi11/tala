-- CreateIndex
CREATE INDEX "expense_payments_storeId_paidAt_idx" ON "expense_payments"("storeId", "paidAt");

-- CreateIndex
CREATE INDEX "financial_movements_storeId_occurredAt_idx" ON "financial_movements"("storeId", "occurredAt");

-- CreateIndex
CREATE INDEX "inventory_movements_storeId_type_createdAt_idx" ON "inventory_movements"("storeId", "type", "createdAt");

-- CreateIndex
CREATE INDEX "purchase_invoices_storeId_supplierId_invoiceDate_idx" ON "purchase_invoices"("storeId", "supplierId", "invoiceDate");

-- CreateIndex
CREATE INDEX "purchase_orders_storeId_createdAt_idx" ON "purchase_orders"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "purchase_returns_storeId_createdAt_idx" ON "purchase_returns"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "sales_invoices_storeId_status_createdAt_idx" ON "sales_invoices"("storeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "sales_invoices_storeId_cashierId_createdAt_idx" ON "sales_invoices"("storeId", "cashierId", "createdAt");

-- CreateIndex
CREATE INDEX "sales_returns_storeId_createdAt_idx" ON "sales_returns"("storeId", "createdAt");

-- CreateIndex
CREATE INDEX "supplier_payments_storeId_paidAt_idx" ON "supplier_payments"("storeId", "paidAt");

