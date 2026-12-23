ALTER TABLE "purchase_order_items" ALTER COLUMN "variantId" DROP NOT NULL;
ALTER TABLE "purchase_order_items" ADD COLUMN IF NOT EXISTS "customItemName" VARCHAR(200);
ALTER TABLE "goods_receipt_items" ALTER COLUMN "variantId" DROP NOT NULL;
