-- Update default seeded store location from Zamalek Cairo to Hay Al-Gamea, Fayoum
UPDATE "stores"
SET
  "name" = 'TALA Main — Hay Al-Gamea, Fayoum',
  "nameAr" = 'تلا الرئيسي — حي الجامعة، الفيوم',
  "address" = 'حي الجامعة، الفيوم'
WHERE "nameAr" = 'تلا الرئيسي — الزمالك القاهرة'
   OR "name" = 'TALA Flagship — Zamalek Cairo';
