-- Add optional openingBalanceDate to suppliers for opening balance statement dating
ALTER TABLE "suppliers" ADD COLUMN IF NOT EXISTS "openingBalanceDate" TIMESTAMP(3);
