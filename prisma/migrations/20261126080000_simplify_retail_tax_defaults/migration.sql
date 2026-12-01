-- Simplify Retail Business Model: disable default tax unless explicitly configured.
-- Non-destructive DDL: only alters column defaults for newly created records; existing products & historical transactions remain untouched.

ALTER TABLE "store_settings" ALTER COLUMN "defaultTaxRate" SET DEFAULT 0;
ALTER TABLE "products" ALTER COLUMN "taxRate" SET DEFAULT 0;
ALTER TABLE "products" ALTER COLUMN "isTaxable" SET DEFAULT false;

