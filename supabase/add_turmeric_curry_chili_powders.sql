-- Add Turmeric Powder (33), Curry Leaves Powder (34), Green Chili Powder (35) to Herbal & Superfood Powders
INSERT INTO public.products (
  id, name, category, flavour, price, original_price, discount, rating, reviews, badge, description, stock_quantity, in_stock, variants, ingredients, purity_processing, nutrition_info
) VALUES
(
  33,
  'Turmeric Powder',
  'Herbal & Superfood Powders',
  'Golden Curcumin Root',
  '₹189',
  '₹249',
  '24% OFF',
  0,
  '0',
  'Anti-Inflammatory Root',
  '100% pure, oil-free dehydrated turmeric root powder (Curcuma longa). Per 100g (USDA): 312 kcal, 9.7g protein, 67.1g carbs, 22.7g dietary fibre, and 3.3g fat. Rich in bioactive curcuminoids studied by NIH/NCCIH for potent antioxidant and anti-inflammatory support; pairs naturally with black pepper for enhanced absorption.',
  30,
  true,
  '[{"weight":"100g","price":"₹189","originalPrice":"₹249","stock":18},{"weight":"200g","price":"₹349","originalPrice":"₹469","stock":12}]'::jsonb,
  '100% Pure Dehydrated Turmeric Root (Curcuma longa), Oil-Free',
  'Slow-dehydrated at low temperature and finely stone-milled; zero artificial colours, fillers, or oil',
  '{"energy_kcal":312,"protein_g":9.7,"carbohydrates_g":67.1,"dietary_fibre_g":22.7,"total_fat_g":3.3,"added_sugar_g":0}'::jsonb
),
(
  34,
  'Curry Leaves Powder',
  'Herbal & Superfood Powders',
  'Aromatic Kadi Patta Leaf',
  '₹199',
  '₹259',
  '23% OFF',
  0,
  '0',
  'Iron & Calcium Rich',
  '100% pure shade-dried curry leaves powder (Murraya koenigii), zero oil or fillers. Per 100g (dried leaf data): ~245 kcal, 12.4g protein, 62g carbs, 15g fibre, and 3.8g fat, plus ~2,100mg calcium & 12.5mg iron. Researched in NIH/PubMed studies for carbazole alkaloids and antioxidants that support blood-sugar balance, healthy cholesterol, digestion, and hair/bone vitality.',
  30,
  true,
  '[{"weight":"100g","price":"₹199","originalPrice":"₹259","stock":18},{"weight":"200g","price":"₹369","originalPrice":"₹489","stock":12}]'::jsonb,
  '100% Pure Shade-Dried Curry Leaves (Murraya koenigii), Oil-Free',
  'Gentle shade-dehydrated leaves preserving natural chlorophyll, iron, calcium, and volatile aroma; zero oil or preservatives',
  '{"energy_kcal":245,"protein_g":12.4,"carbohydrates_g":62.0,"dietary_fibre_g":15.0,"total_fat_g":3.8,"added_sugar_g":0}'::jsonb
),
(
  35,
  'Green Chili Powder',
  'Herbal & Superfood Powders',
  'Crisp Dehydrated Hari Mirch',
  '₹179',
  '₹229',
  '22% OFF',
  0,
  '0',
  'Capsaicin & Fibre Boost',
  '100% pure dehydrated green chili powder (Capsicum annuum) with vibrant heat and zero artificial colours. Per 100g (USDA): 282 kcal, 13.5g protein, 49.7g carbs (34.8g dietary fibre), and 14.3g natural fat. Rich in capsaicin and carotenoids studied by NIH for supporting thermogenic metabolism, gut motility, antioxidant defense, and low-sodium flavouring.',
  30,
  true,
  '[{"weight":"100g","price":"₹179","originalPrice":"₹229","stock":18},{"weight":"200g","price":"₹329","originalPrice":"₹439","stock":12}]'::jsonb,
  '100% Pure Dehydrated Green Chili (Capsicum annuum), Oil-Free',
  'Gently dehydrated whole green chilies milled without salt, oil, or synthetic dyes',
  '{"energy_kcal":282,"protein_g":13.5,"carbohydrates_g":49.7,"dietary_fibre_g":34.8,"total_fat_g":14.3,"added_sugar_g":0}'::jsonb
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
  purity_processing = EXCLUDED.purity_processing,
  nutrition_info = EXCLUDED.nutrition_info;

SELECT setval(pg_get_serial_sequence('public.products', 'id'), GREATEST((SELECT MAX(id) FROM public.products), 35));

INSERT INTO public.stock_items (product_id, variant_weight, quantity, notes)
SELECT id, v->>'weight', (v->>'stock')::int, 'Initial turmeric, curry leaves, green chili powder seed'
FROM public.products p,
     jsonb_array_elements(p.variants) AS v
WHERE p.id BETWEEN 33 AND 35
  AND NOT EXISTS (
    SELECT 1 FROM public.stock_items s
    WHERE s.product_id = p.id AND s.variant_weight = v->>'weight'
  );
