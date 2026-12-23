-- Update POS payment methods for Egyptian market:
-- Keep CASH & CARD (renamed from Mada/Meeza label to Cards), add INSTAPAY & E_WALLET, deactivate MADA if present.

INSERT INTO "payment_methods" ("id", "code", "name", "nameAr", "isPhysicalCash", "isActive", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid(), 'CASH', 'Cash (EGP)', 'نقدي (ج.م)', true, true, NOW(), NOW()),
  (gen_random_uuid(), 'CARD', 'Cards', 'بطاقات', false, true, NOW(), NOW()),
  (gen_random_uuid(), 'INSTAPAY', 'InstaPay', 'إنستاباي', false, true, NOW(), NOW()),
  (gen_random_uuid(), 'E_WALLET', 'E-Wallets', 'محافظ إلكترونية', false, true, NOW(), NOW())
ON CONFLICT ("code") DO UPDATE SET
  "name" = EXCLUDED."name",
  "nameAr" = EXCLUDED."nameAr",
  "isActive" = true,
  "updatedAt" = NOW();

UPDATE "payment_methods"
SET "isActive" = false, "updatedAt" = NOW()
WHERE UPPER("code") = 'MADA';
