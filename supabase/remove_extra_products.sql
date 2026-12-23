-- Remove the 8 products not present in the Excel sheet:
--  6: Banana Candy
--  7: Pumpkin Candy
-- 10: Dried Banana Chips
-- 16: Banana Powder
-- 24: Carrot Powder
-- 28: Darjeeling Leaf Maharaja
-- 29: Green Tea
-- 32: Organic Tea

BEGIN;

DELETE FROM public.products
WHERE id IN (6, 7, 10, 16, 24, 28, 29, 32);

COMMIT;
