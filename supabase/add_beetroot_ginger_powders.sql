-- Add Beetroot Powder (36) and Ginger Powder (37) to Herbal & Superfood Powders
INSERT INTO public.products (
  id, name, category, flavour, price, original_price, discount, rating, reviews, badge, description, stock_quantity, in_stock, variants, ingredients, purity_processing, nutrition_info, lab_report
) VALUES
(
  36,
  'Beetroot Powder',
  'Herbal & Superfood Powders',
  'Pure Dehydrated Red Beetroot',
  '₹219',
  '₹289',
  '24% OFF',
  0,
  '0',
  'NABL Tested · Stamina & Iron',
  '100% pure, oil-free dehydrated red beetroot powder (Beta vulgaris). Per 100g (NABL Lab Tested): 355 kcal, 12.38g protein, 73.52g carbs (21.53g dietary fibre), 3.0g fat, 6.4mg iron, and 128mg calcium. Rich in natural dietary nitrates and betalain antioxidants studied for supporting nitric-oxide blood flow, stamina, and cardiovascular wellness.',
  30,
  true,
  '[{"weight":"100g","price":"₹219","originalPrice":"₹289","stock":18},{"weight":"200g","price":"₹399","originalPrice":"₹529","stock":12}]'::jsonb,
  '100% Dehydrated Red Beetroot, Oil-Free',
  'Slow-dehydrated at low temperature to preserve natural betalains, nitrates, and dietary fibre; zero oil, colours, or fillers',
  '{"moisture":"1.86%","ash":"1.88%","energy_kcal":355,"total_fat_g":3.0,"saturated_fat_g":0,"trans_fat_g":0,"carbohydrates_g":73.52,"dietary_fibre_g":21.53,"added_sugar_g":0,"protein_g":12.38,"cholesterol_mg":0,"calcium_mg":128,"sodium_mg":624,"iron_mg":6.4}'::jsonb,
  '{"lab":"Prodcontrol (India) Private Limited","nabl_cert":"TC 7415","report_no":"PCL/NN/2026-27/K2090/1","test_date":"15/09/2026","total_plate_count":"412 CFU/g (<10^3)","ecoli":"20 CFU/g (<20)","salmonella":"Absent","yeast_mold":"Absent","heavy_metals":"NOT DETECTED","status":"Fit for Human Consumption"}'::jsonb
),
(
  37,
  'Ginger Powder',
  'Herbal & Superfood Powders',
  'Pure Sun-Dried Sonth Root',
  '₹199',
  '₹259',
  '23% OFF',
  0,
  '0',
  'Digestion & Immunity',
  '100% pure, oil-free dehydrated ginger root powder (Zingiber officinale / Sonth). Per 100g (USDA): 335 kcal, 8.98g protein, 71.62g carbs, 14.1g dietary fibre, and 4.24g fat. Rich in bioactive gingerols and shogaols studied by NIH/NCCIH for easing nausea, supporting gastric digestion, and providing natural anti-inflammatory & antioxidant benefits.',
  30,
  true,
  '[{"weight":"100g","price":"₹199","originalPrice":"₹259","stock":18},{"weight":"200g","price":"₹369","originalPrice":"₹489","stock":12}]'::jsonb,
  '100% Pure Dehydrated Ginger Root (Zingiber officinale), Oil-Free',
  'Carefully washed, peeled, and gently dehydrated ginger root milled without oil, preservatives, or anti-caking agents',
  '{"energy_kcal":335,"protein_g":8.98,"carbohydrates_g":71.62,"dietary_fibre_g":14.1,"total_fat_g":4.24,"added_sugar_g":0}'::jsonb,
  NULL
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
  nutrition_info = EXCLUDED.nutrition_info,
  lab_report = COALESCE(EXCLUDED.lab_report, public.products.lab_report);

SELECT setval(pg_get_serial_sequence('public.products', 'id'), GREATEST((SELECT MAX(id) FROM public.products), 37));

INSERT INTO public.stock_items (product_id, variant_weight, quantity, notes)
SELECT id, v->>'weight', (v->>'stock')::int, 'Initial beetroot & ginger powder seed'
FROM public.products p,
     jsonb_array_elements(p.variants) AS v
WHERE p.id BETWEEN 36 AND 37
  AND NOT EXISTS (
    SELECT 1 FROM public.stock_items s
    WHERE s.product_id = p.id AND s.variant_weight = v->>'weight'
  );
