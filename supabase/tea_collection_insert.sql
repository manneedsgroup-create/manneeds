-- Rebranded MANNEEDS Artisanal Indian Teas Collection (Items 3 to 9 -> IDs 26 to 32)
-- Run this in Supabase SQL Editor to add all 7 teas to public.products and seed public.stock_items.

INSERT INTO public.products (
  id, name, category, flavour, price, original_price, discount, rating, reviews, badge, description, stock_quantity, in_stock, variants, ingredients
) VALUES
(
  26,
  'CTC Premium Tea',
  'Artisanal Indian Teas',
  'Strong Assam CTC Granules',
  '₹149',
  '₹189',
  '21% OFF',
  0,
  '0',
  'Strong Daily Brew',
  'Full-bodied Assam CTC granules crafted for brisk, malty morning chai with rich colour and aroma.',
  30,
  true,
  '[{"weight":"150g","price":"₹149","originalPrice":"₹189","stock":15},{"weight":"250g","price":"₹239","originalPrice":"₹299","stock":15}]'::jsonb,
  '100% Pure Assam CTC Tea'
),
(
  27,
  'CTC Maharaja Tea',
  'Artisanal Indian Teas',
  'Royal Reserve Assam CTC',
  '₹179',
  '₹229',
  '22% OFF',
  0,
  '0',
  'Royal Assam Blend',
  'Select-garden Assam CTC blend delivering a bold, creamy cup with lingering warmth and classic spice-ready strength.',
  30,
  true,
  '[{"weight":"150g","price":"₹179","originalPrice":"₹229","stock":15},{"weight":"250g","price":"₹279","originalPrice":"₹349","stock":15}]'::jsonb,
  '100% Select-Garden Assam CTC Tea'
),
(
  28,
  'Darjeeling Leaf Maharaja',
  'Artisanal Indian Teas',
  'Aromatic Himalayan Whole Leaf',
  '₹199',
  '₹249',
  '20% OFF',
  0,
  '0',
  'First Flush Aroma',
  'Fragrant Darjeeling whole-leaf reserve with delicate floral notes and a bright golden-amber liquor.',
  30,
  true,
  '[{"weight":"50g","price":"₹199","originalPrice":"₹249","stock":15},{"weight":"100g","price":"₹369","originalPrice":"₹459","stock":15}]'::jsonb,
  '100% Pure Darjeeling Whole Leaf Tea'
),
(
  29,
  'Green Tea',
  'Artisanal Indian Teas',
  'Crisp Unfermented Whole Leaf',
  '₹169',
  '₹219',
  '23% OFF',
  0,
  '0',
  'Antioxidant Leaf',
  'Light, refreshing unfermented green tea leaves gently dried to preserve natural catechins and clean vegetal notes.',
  30,
  true,
  '[{"weight":"50g","price":"₹169","originalPrice":"₹219","stock":15},{"weight":"100g","price":"₹299","originalPrice":"₹389","stock":15}]'::jsonb,
  '100% Pure Green Tea Leaves'
),
(
  30,
  'Darjeeling Premium — Small Leaf',
  'Artisanal Indian Teas',
  'BOP Small Leaf Grade',
  '₹189',
  '₹239',
  '21% OFF',
  0,
  '0',
  'BOP Small Leaf',
  'Broken Orange Pekoe (BOP) small-leaf Darjeeling tea that infuses quickly with crisp muscatel character and balanced briskness.',
  30,
  true,
  '[{"weight":"50g","price":"₹189","originalPrice":"₹239","stock":15},{"weight":"100g","price":"₹349","originalPrice":"₹439","stock":15}]'::jsonb,
  '100% Darjeeling BOP Small Leaf Tea'
),
(
  31,
  'Darjeeling Premium — Big Leaf',
  'Artisanal Indian Teas',
  'FOP Big Leaf Grade',
  '₹219',
  '₹279',
  '22% OFF',
  0,
  '0',
  'FOP Big Leaf',
  'Flowery Orange Pekoe (FOP) big-leaf Darjeeling tea offering a smooth, aromatic steep with sweet floral complexity.',
  30,
  true,
  '[{"weight":"50g","price":"₹219","originalPrice":"₹279","stock":15},{"weight":"100g","price":"₹399","originalPrice":"₹499","stock":15}]'::jsonb,
  '100% Darjeeling FOP Big Leaf Tea'
),
(
  32,
  'Organic Tea',
  'Artisanal Indian Teas',
  'Pure Single-Origin Garden Leaf',
  '₹229',
  '₹289',
  '21% OFF',
  0,
  '0',
  'Organic Reserve',
  'Cultivated without synthetic inputs for a clean, earthy, and naturally sweet finish in every cup.',
  30,
  true,
  '[{"weight":"50g","price":"₹229","originalPrice":"₹289","stock":15},{"weight":"100g","price":"₹419","originalPrice":"₹529","stock":15}]'::jsonb,
  '100% Organic Tea Leaves'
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
  ingredients = EXCLUDED.ingredients;

-- Sync sequence so future auto-increment inserts start after id = 32
SELECT setval(pg_get_serial_sequence('public.products', 'id'), GREATEST((SELECT MAX(id) FROM public.products), 32));

-- Seed initial stock_items for inventory tracking if missing
INSERT INTO public.stock_items (product_id, variant_weight, quantity, notes)
SELECT id, v->>'weight', (v->>'stock')::int, 'Initial tea collection seed'
FROM public.products p,
     jsonb_array_elements(p.variants) AS v
WHERE p.id BETWEEN 26 AND 32
  AND NOT EXISTS (
    SELECT 1 FROM public.stock_items s
    WHERE s.product_id = p.id AND s.variant_weight = v->>'weight'
  );
