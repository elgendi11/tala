-- Customer marketing consent captured at POS (opt-in for offers & discounts messaging)
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "marketingConsent" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "marketingConsentAt" TIMESTAMP(3);
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "source" VARCHAR(24);
CREATE INDEX IF NOT EXISTS "customers_isActive_marketingConsent_idx"
    ON "customers"("isActive", "marketingConsent");
