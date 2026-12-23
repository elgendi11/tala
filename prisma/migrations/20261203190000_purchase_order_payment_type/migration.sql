-- Add Cash vs Credit purchase payment type and optional payment source to purchase_orders
CREATE TYPE "PurchasePaymentType" AS ENUM ('CASH', 'CREDIT');

ALTER TABLE "purchase_orders"
  ADD COLUMN "paymentType" "PurchasePaymentType" NOT NULL DEFAULT 'CREDIT',
  ADD COLUMN "paymentSource" "FinancialChannel";
