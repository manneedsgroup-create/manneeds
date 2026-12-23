-- Update candy catalog in Supabase
-- 1) Remove Jackfruit Candy (#5) - discontinued / does not exist
-- 2) Mango Candy (#4): 100g = ₹100, 200g = ₹200
-- 3) Mixed Fruit Candy (#41): add 100g Jar = ₹100 (keep 40g = ₹40)

DELETE FROM public.products
WHERE id = 5;

UPDATE public.products
SET
  price = '₹100',
  original_price = '₹100',
  discount = '',
  variants = '[
    {"weight": "100g", "price": "₹100", "originalPrice": "₹100", "stock": 5},
    {"weight": "200g", "price": "₹200", "originalPrice": "₹200", "stock": 3}
  ]'::jsonb
WHERE id = 4;

UPDATE public.products
SET
  badge = 'Pocket Pack & Jar',
  variants = '[
    {"weight": "40g", "price": "₹40", "originalPrice": "₹40", "stock": 30},
    {"weight": "100g Jar", "price": "₹100", "originalPrice": "₹100", "stock": 20}
  ]'::jsonb
WHERE id = 41;

-- Verify the final candy rows
SELECT id, name, price, original_price, variants
FROM public.products
WHERE category = 'Real Fruit Candies'
ORDER BY id;
