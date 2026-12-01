-- CreateTable: product_offers (Owner-managed time-bound promotional discounts)
CREATE TABLE IF NOT EXISTS "product_offers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "storeId" UUID NOT NULL,
    "variantId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "title" VARCHAR(160),
    "discountPercent" DECIMAL(5,2),
    "offerPrice" DECIMAL(14,2) NOT NULL,
    "originalPrice" DECIMAL(14,2) NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_offers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "product_offers_storeId_variantId_isActive_startsAt_endsAt_idx"
    ON "product_offers"("storeId", "variantId", "isActive", "startsAt", "endsAt");

-- AddForeignKeys (idempotent)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_offers_storeId_fkey') THEN
        ALTER TABLE "product_offers"
            ADD CONSTRAINT "product_offers_storeId_fkey"
            FOREIGN KEY ("storeId") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_offers_variantId_fkey') THEN
        ALTER TABLE "product_offers"
            ADD CONSTRAINT "product_offers_variantId_fkey"
            FOREIGN KEY ("variantId") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_offers_createdById_fkey') THEN
        ALTER TABLE "product_offers"
            ADD CONSTRAINT "product_offers_createdById_fkey"
            FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;
