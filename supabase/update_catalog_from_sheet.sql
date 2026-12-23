-- ==============================================================================
-- MANNEEDS CATALOG UPDATE FROM SPREADSHEET (Existing IDs + 4 New Items #38-#41)
-- Run in Supabase SQL Editor. Safe to re-run.
-- Note: Jackfruit Candy (#5) and Mango Candy (#4) had blank prices in the sheet,
-- so their existing prices are left untouched.
-- ==============================================================================

BEGIN;

-- Update existing products with exact sheet pack weights & prices
UPDATE public.products SET price='₹115', original_price='₹149', discount='23% OFF',
  variants='[{"weight":"100g","price":"₹115","originalPrice":"₹149","stock":20},{"weight":"400g","price":"₹400","originalPrice":"₹499","stock":15}]'::jsonb WHERE id = 23; -- Pure Ajwain Honey

UPDATE public.products SET price='₹95', original_price='₹125', discount='24% OFF',
  variants='[{"weight":"100g","price":"₹95","originalPrice":"₹125","stock":20},{"weight":"400g","price":"₹350","originalPrice":"₹449","stock":15}]'::jsonb WHERE id = 22; -- Premium Honey

UPDATE public.products SET price='₹150', original_price='₹189', discount='21% OFF',
  variants='[{"weight":"100g","price":"₹150","originalPrice":"₹189","stock":30},{"weight":"200g","price":"₹280","originalPrice":"₹349","stock":15}]'::jsonb WHERE id = 3; -- Salted Snacks

UPDATE public.products SET price='₹150', original_price='₹189', discount='21% OFF',
  variants='[{"weight":"100g","price":"₹150","originalPrice":"₹189","stock":30},{"weight":"200g","price":"₹280","originalPrice":"₹349","stock":15}]'::jsonb WHERE id = 2; -- Chat Masala Snacks

UPDATE public.products SET price='₹150', original_price='₹189', discount='21% OFF',
  variants='[{"weight":"100g","price":"₹150","originalPrice":"₹189","stock":30},{"weight":"200g","price":"₹280","originalPrice":"₹349","stock":15}]'::jsonb WHERE id = 1; -- Peri Peri Snacks

UPDATE public.products SET price='₹200', original_price='₹259', discount='23% OFF',
  variants='[{"weight":"150g","price":"₹200","originalPrice":"₹259","stock":25}]'::jsonb WHERE id = 36; -- Beetroot Powder

UPDATE public.products SET price='₹235', original_price='₹299', discount='21% OFF',
  variants='[{"weight":"100g","price":"₹235","originalPrice":"₹299","stock":25}]'::jsonb WHERE id = 37; -- Ginger Powder

UPDATE public.products SET price='₹200', original_price='₹259', discount='23% OFF',
  variants='[{"weight":"100g","price":"₹200","originalPrice":"₹259","stock":25}]'::jsonb WHERE id = 35; -- Green Chili Powder

UPDATE public.products SET price='₹200', original_price='₹259', discount='23% OFF',
  variants='[{"weight":"100g","price":"₹200","originalPrice":"₹259","stock":25}]'::jsonb WHERE id = 34; -- Curry Leaves Powder

UPDATE public.products SET price='₹285', original_price='₹359', discount='21% OFF',
  variants='[{"weight":"150g","price":"₹285","originalPrice":"₹359","stock":25}]'::jsonb WHERE id = 33; -- Turmeric Powder

UPDATE public.products SET price='₹200', original_price='₹259', discount='23% OFF',
  variants='[{"weight":"150g","price":"₹200","originalPrice":"₹259","stock":25}]'::jsonb WHERE id = 25; -- Gotu Kola Powder

UPDATE public.products SET price='₹325', original_price='₹419', discount='22% OFF',
  variants='[{"weight":"200g","price":"₹325","originalPrice":"₹419","stock":20}]'::jsonb WHERE id = 21; -- Amla Powder

UPDATE public.products SET price='₹200', original_price='₹259', discount='23% OFF',
  variants='[{"weight":"100g","price":"₹200","originalPrice":"₹259","stock":25}]'::jsonb WHERE id = 20; -- Protein & Vitamin Powder

UPDATE public.products SET price='₹250', original_price='₹319', discount='22% OFF',
  variants='[{"weight":"150g","price":"₹250","originalPrice":"₹319","stock":20}]'::jsonb WHERE id = 19; -- Chalta Powder

UPDATE public.products SET price='₹200', original_price='₹259', discount='23% OFF',
  variants='[{"weight":"100g","price":"₹200","originalPrice":"₹259","stock":20}]'::jsonb WHERE id = 18; -- Kulekhara Powder

UPDATE public.products SET price='₹200', original_price='₹259', discount='23% OFF',
  variants='[{"weight":"150g","price":"₹200","originalPrice":"₹259","stock":20}]'::jsonb WHERE id = 17; -- Okra Powder

UPDATE public.products SET price='₹200', original_price='₹259', discount='23% OFF',
  variants='[{"weight":"100g","price":"₹200","originalPrice":"₹259","stock":25}]'::jsonb WHERE id = 15; -- Moringa Powder

UPDATE public.products SET name='Kagji Lemon Powder', price='₹200', original_price='₹259', discount='23% OFF',
  variants='[{"weight":"150g","price":"₹200","originalPrice":"₹259","stock":20}]'::jsonb WHERE id = 14; -- Kagji Lemon Powder

UPDATE public.products SET price='₹220', original_price='₹279', discount='21% OFF',
  variants='[{"weight":"150g","price":"₹220","originalPrice":"₹279","stock":20}]'::jsonb WHERE id = 13; -- Chalkumro Powder

UPDATE public.products SET price='₹200', original_price='₹259', discount='23% OFF',
  variants='[{"weight":"150g","price":"₹200","originalPrice":"₹259","stock":20}]'::jsonb WHERE id = 12; -- Thankuni Powder

UPDATE public.products SET name='Amchur Powder', price='₹200', original_price='₹259', discount='23% OFF',
  variants='[{"weight":"150g","price":"₹200","originalPrice":"₹259","stock":20}]'::jsonb WHERE id = 11; -- Amchur Powder

UPDATE public.products SET price='₹100', original_price='₹135', discount='26% OFF',
  variants='[{"weight":"100g","price":"₹100","originalPrice":"₹135","stock":30},{"weight":"150g","price":"₹200","originalPrice":"₹259","stock":25}]'::jsonb WHERE id = 9; -- Dried Jackfruit Slices

UPDATE public.products SET price='₹100', original_price='₹135', discount='26% OFF',
  variants='[{"weight":"100g","price":"₹100","originalPrice":"₹135","stock":30},{"weight":"150g","price":"₹200","originalPrice":"₹259","stock":25}]'::jsonb WHERE id = 8; -- Dried Mango Slices

UPDATE public.products SET price='₹195', original_price='₹249', discount='22% OFF',
  variants='[{"weight":"100g","price":"₹195","originalPrice":"₹249","stock":25}]'::jsonb WHERE id = 31; -- Darjeeling Premium Big Leaf

UPDATE public.products SET price='₹75', original_price='₹99', discount='24% OFF',
  variants='[{"weight":"50g","price":"₹75","originalPrice":"₹99","stock":30}]'::jsonb WHERE id = 30; -- Darjeeling Premium Small Leaf

UPDATE public.products SET price='₹185', original_price='₹235', discount='21% OFF',
  variants='[{"weight":"100g","price":"₹185","originalPrice":"₹235","stock":25}]'::jsonb WHERE id = 27; -- CTC Maharaja Tea

UPDATE public.products SET price='₹100', original_price='₹129', discount='22% OFF',
  variants='[{"weight":"100g","price":"₹100","originalPrice":"₹129","stock":30}]'::jsonb WHERE id = 26; -- CTC Premium Tea

-- Insert 4 new products (#38 - #41)
INSERT INTO public.products (
  id, name, category, flavour, price, original_price, discount, rating, reviews, badge, description, stock_quantity, in_stock, variants, ingredients, purity_processing
) VALUES
(
  38,
  'Dried Mixed Fruit Chips',
  'Healthy Snacks',
  'Assorted Crisp Fruit Medley',
  '₹150',
  '₹189',
  '21% OFF',
  0,
  '0',
  'Oil-Free Crunch',
  '100% oil-free dehydrated assorted fruit chips with natural sweetness and crisp crunch—no palm oil or artificial flavours.',
  40,
  true,
  '[{"weight":"100g","price":"₹150","originalPrice":"₹189","stock":25},{"weight":"200g","price":"₹280","originalPrice":"₹349","stock":15}]'::jsonb,
  'Assorted Dehydrated Real Fruits, Oil-Free',
  'Gently dehydrated at low temperature to retain natural fruit flavour and crispness'
),
(
  39,
  'Ashgourd Powder',
  'Herbal & Superfood Powders',
  'Pure Dehydrated Ash Gourd (Benincasa hispida)',
  '₹220',
  '₹279',
  '21% OFF',
  0,
  '0',
  'Cooling & Alkaline',
  '100% pure, oil-free dehydrated ash gourd (winter melon / Benincasa hispida) powder. Light, cooling, and rich in natural fibre for morning wellness drinks, smoothies, and soups.',
  25,
  true,
  '[{"weight":"150g","price":"₹220","originalPrice":"₹279","stock":25}]'::jsonb,
  '100% Pure Dehydrated Ash Gourd (Benincasa hispida), Oil-Free',
  'Slow-dehydrated at low temperature with zero fillers or oil'
),
(
  40,
  'Banana Pulp',
  'Dried Fruit Chips',
  'Pure Dehydrated Ripe Banana',
  '₹100',
  '₹135',
  '26% OFF',
  0,
  '0',
  'Natural Energy',
  '100% pure dehydrated ripe banana pulp with rich natural sweetness and potassium—zero oil, zero artificial colours, great for snacking, smoothies, and baking.',
  30,
  true,
  '[{"weight":"100g","price":"₹100","originalPrice":"₹135","stock":30}]'::jsonb,
  '100% Pure Dehydrated Ripe Banana Pulp, Oil-Free',
  'Gently dehydrated ripe bananas without frying or preservatives'
),
(
  41,
  'Mixed Fruit Candy',
  'Real Fruit Candies',
  'Assorted Real Fruit Bites',
  '₹40',
  '₹55',
  '27% OFF',
  0,
  '0',
  'Pocket Pack',
  'Chewy, naturally fruity candy bites made from assorted real fruits dried with cane sugar and a touch of lemon juice to stay fresh naturally.',
  50,
  true,
  '[{"weight":"40g","price":"₹40","originalPrice":"₹55","stock":30},{"weight":"100g","price":"₹120","originalPrice":"₹155","stock":20}]'::jsonb,
  'Assorted Real Fruits, Cane Sugar, Little Lemon Juice',
  'Gently dried real fruit bites with no synthetic flavours or colours'
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  flavour = EXCLUDED.flavour,
  price = EXCLUDED.price,
  original_price = EXCLUDED.original_price,
  discount = EXCLUDED.discount,
  badge = EXCLUDED.badge,
  description = EXCLUDED.description,
  variants = EXCLUDED.variants,
  ingredients = EXCLUDED.ingredients,
  purity_processing = EXCLUDED.purity_processing;

SELECT setval(pg_get_serial_sequence('public.products', 'id'), GREATEST((SELECT MAX(id) FROM public.products), 41));

-- Seed stock_items for any newly introduced pack sizes
INSERT INTO public.stock_items (product_id, variant_weight, quantity, notes)
SELECT p.id, v->>'weight', (v->>'stock')::int, 'Catalog sheet update'
FROM public.products p,
     jsonb_array_elements(p.variants) AS v
WHERE NOT EXISTS (
  SELECT 1 FROM public.stock_items s
  WHERE s.product_id = p.id AND s.variant_weight = v->>'weight'
);

COMMIT;
