-- Merge Product Details, Nutritional Facts (per 100g), and NABL Lab Reports into public.products
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS ingredients text,
  ADD COLUMN IF NOT EXISTS purity_processing text,
  ADD COLUMN IF NOT EXISTS storage_shelf_life text,
  ADD COLUMN IF NOT EXISTS farm_origin text,
  ADD COLUMN IF NOT EXISTS nutrition_info jsonb,
  ADD COLUMN IF NOT EXISTS lab_report jsonb;

-- 1) Mango Powder (Amchur Powder) - id = 11 - Report PCL/NN/2026-27/K2090/4 (15/09/2026)
UPDATE public.products SET
  ingredients = '100% Sun-Dried Raw Green Mango (Amchur), Oil-Free',
  nutrition_info = '{"moisture":"0.88%","ash":"1.22%","energy_kcal":15,"total_fat_g":0,"saturated_fat_g":0,"trans_fat_g":0,"carbohydrates_g":0,"dietary_fibre_g":0,"added_sugar_g":0,"protein_g":0,"cholesterol_mg":0}'::jsonb,
  lab_report = '{"lab":"Prodcontrol (India) Private Limited","nabl_cert":"TC 7415","report_no":"PCL/NN/2026-27/K2090/4","test_date":"15/09/2026","total_plate_count":"10 CFU/g (<10^3)","ecoli":"Absent","salmonella":"Absent","yeast_mold":"Absent","heavy_metals":"NOT DETECTED","status":"Fit for Human Consumption"}'::jsonb
WHERE id = 11;

-- 2) Chalkumro Powder (Ash Gourd / Chal Kumra Powder) - id = 13 - Report PCL/NN/2026-27/K2090/6 (15/09/2026)
UPDATE public.products SET
  ingredients = '100% Dehydrated Ash Gourd (Chal Kumra), Oil-Free',
  nutrition_info = '{"moisture":"0.76%","ash":"1.02%","energy_kcal":15,"total_fat_g":0,"saturated_fat_g":0,"trans_fat_g":0,"carbohydrates_g":3.0,"dietary_fibre_g":3.0,"added_sugar_g":13.5,"protein_g":0,"cholesterol_mg":0,"calcium_mg":20,"sodium_mg":110,"iron_mg":0.4,"potassium_mg":75}'::jsonb,
  lab_report = '{"lab":"Prodcontrol (India) Private Limited","nabl_cert":"TC 7415","report_no":"PCL/NN/2026-27/K2090/6","test_date":"15/09/2026","total_plate_count":"28 CFU/g (<10^3)","ecoli":"Absent","salmonella":"Absent","yeast_mold":"Absent","heavy_metals":"NOT DETECTED","status":"Fit for Human Consumption"}'::jsonb
WHERE id = 13;

-- 3) Lemon Powder (Kagji Lime Powder) - id = 14 - Report PCL/NN/2026-27/K2090/5 (15/09/2026)
UPDATE public.products SET
  ingredients = '100% Dehydrated Kagji Lime, Oil-Free',
  nutrition_info = '{"moisture":"0.80%","ash":"1.20%","energy_kcal":54,"total_fat_g":0,"saturated_fat_g":0,"trans_fat_g":0,"carbohydrates_g":13.5,"dietary_fibre_g":0,"added_sugar_g":13.5,"protein_g":0,"cholesterol_mg":0,"calcium_mg":7.5,"sodium_mg":142.5,"potassium_mg":75,"magnesium_mg":9,"chloride_mg":165}'::jsonb,
  lab_report = '{"lab":"Prodcontrol (India) Private Limited","nabl_cert":"TC 7415","report_no":"PCL/NN/2026-27/K2090/5","test_date":"15/09/2026","total_plate_count":"28 CFU/g (<10^3)","ecoli":"Absent","salmonella":"Absent","yeast_mold":"Absent","heavy_metals":"NOT DETECTED","status":"Fit for Human Consumption"}'::jsonb
WHERE id = 14;

-- 4) Moringa Powder - id = 15 - Report PCL/NN/2026-27/K2090/2 (15/09/2026)
UPDATE public.products SET
  ingredients = '100% Shade-Dried Organic Moringa Oleifera Leaves, Oil-Free',
  nutrition_info = '{"moisture":"1.88%","ash":"2.01%","energy_kcal":355,"total_fat_g":4.99,"saturated_fat_g":2.0,"trans_fat_g":0.1,"carbohydrates_g":55.0,"dietary_fibre_g":0,"added_sugar_g":0,"protein_g":22.0,"cholesterol_mg":0,"calcium_mg":3562,"sodium_mg":343,"iron_mg":63,"vitamin_c_mg":33,"potassium_mg":976,"magnesium_mg":847,"manganese_mg":11}'::jsonb,
  lab_report = '{"lab":"Prodcontrol (India) Private Limited","nabl_cert":"TC 7415","report_no":"PCL/NN/2026-27/K2090/2","test_date":"15/09/2026","total_plate_count":"400 CFU/g (<10^3)","ecoli":"50 CFU/g","salmonella":"Absent","yeast_mold":"Absent","heavy_metals":"NOT DETECTED","status":"Fit for Human Consumption"}'::jsonb
WHERE id = 15;

-- 5) Okra Powder - id = 17 - Report PCL/NN/2026-27/K2090/3 (15/09/2026)
UPDATE public.products SET
  ingredients = '100% Dehydrated Green Okra (Bhindi), Oil-Free',
  nutrition_info = '{"moisture":"0.88%","ash":"1.22%","energy_kcal":33,"total_fat_g":0.19,"saturated_fat_g":0,"trans_fat_g":0,"carbohydrates_g":7.46,"dietary_fibre_g":3.3,"added_sugar_g":0,"protein_g":1.9,"cholesterol_mg":0,"calcium_mg":82,"sodium_mg":7,"iron_mg":0.62,"phosphorous_mg":61,"zinc_mg":0.58,"vitamin_c_mg":23,"vitamin_a_mcg":36,"vitamin_e_mcg":0.27,"vitamin_k_mcg":31.3,"potassium_mg":299,"magnesium_mg":57}'::jsonb,
  lab_report = '{"lab":"Prodcontrol (India) Private Limited","nabl_cert":"TC 7415","report_no":"PCL/NN/2026-27/K2090/3","test_date":"15/09/2026","total_plate_count":"200 CFU/g (<10^3)","ecoli":"20 CFU/g (<20)","salmonella":"Absent","yeast_mold":"Absent","heavy_metals":"NOT DETECTED","status":"Fit for Human Consumption"}'::jsonb
WHERE id = 17;

-- 6) Kulekhara Powder - id = 18 - Report PCL/NN/2026-27/K2090/7 (15/09/2026)
UPDATE public.products SET
  ingredients = '100% Shade-Dried Kulekhara Leaves (Hygrophila auriculata), Oil-Free',
  nutrition_info = '{"moisture":"0.80%","ash":"1.20%","energy_kcal":20,"total_fat_g":0,"saturated_fat_g":0,"trans_fat_g":0,"carbohydrates_g":3.5,"dietary_fibre_g":2.0,"added_sugar_g":0,"protein_g":1.0,"cholesterol_mg":0,"vitamin_k_mcg":168}'::jsonb,
  lab_report = '{"lab":"Prodcontrol (India) Private Limited","nabl_cert":"TC 7415","report_no":"PCL/NN/2026-27/K2090/7","test_date":"15/09/2026","total_plate_count":"28 CFU/g (<10^3)","ecoli":"Absent","salmonella":"Absent","yeast_mold":"Absent","heavy_metals":"NOT DETECTED","status":"Fit for Human Consumption"}'::jsonb
WHERE id = 18;

-- 7) Beet Root Powder (if present by name in public.products) - Report PCL/NN/2026-27/K2090/1 (15/09/2026)
UPDATE public.products SET
  ingredients = '100% Dehydrated Red Beetroot, Oil-Free',
  nutrition_info = '{"moisture":"1.86%","ash":"1.88%","energy_kcal":355,"total_fat_g":3.0,"saturated_fat_g":0,"trans_fat_g":0,"carbohydrates_g":73.52,"dietary_fibre_g":21.53,"added_sugar_g":0,"protein_g":12.38,"cholesterol_mg":0,"calcium_mg":128,"sodium_mg":624,"iron_mg":6.4}'::jsonb,
  lab_report = '{"lab":"Prodcontrol (India) Private Limited","nabl_cert":"TC 7415","report_no":"PCL/NN/2026-27/K2090/1","test_date":"15/09/2026","total_plate_count":"412 CFU/g (<10^3)","ecoli":"20 CFU/g (<20)","salmonella":"Absent","yeast_mold":"Absent","heavy_metals":"NOT DETECTED","status":"Fit for Human Consumption"}'::jsonb
WHERE name ILIKE '%Beet%';

-- 8) Peri Peri Snacks (Dehydrated Fruits & Veg Chips - Peri Peri) - id = 1 - Report PCL/NN/2026-27/K3106/4 (05/11/2026)
UPDATE public.products SET
  ingredients = '100% Dehydrated Fruits & Vegetables, Peri Peri Spices, Oil-Free',
  nutrition_info = '{"moisture":"0.90%","ash":"1.88%","energy_kcal":209,"total_fat_g":6.71,"saturated_fat_g":2.71,"trans_fat_g":0,"carbohydrates_g":30.8,"dietary_fibre_g":12.75,"sugar_g":2.3,"protein_g":5.16,"cholesterol_mg":0,"sodium_mg":0.1}'::jsonb,
  lab_report = '{"lab":"Prodcontrol (India) Private Limited","nabl_cert":"TC 7415","report_no":"PCL/NN/2026-27/K3106/4","test_date":"05/11/2026","total_plate_count":"10 CFU/g (<10^3)","ecoli":"Absent","salmonella":"Absent","yeast_mold":"Absent","heavy_metals":"NOT DETECTED","status":"Fit for Human Consumption"}'::jsonb
WHERE id = 1;

-- 9) Dried Fruit Chips (Mango, Jackfruit, Banana Chips) - id IN (8, 9, 10) - Report PCL/NN/2026-27/K3106/5 (05/11/2026)
UPDATE public.products SET
  ingredients = '100% Dehydrated Natural Fruit Chips, Oil-Free',
  nutrition_info = '{"moisture":"0.80%","ash":"1.64%","energy_kcal":140,"total_fat_g":0,"saturated_fat_g":0,"trans_fat_g":0,"carbohydrates_g":35.0,"dietary_fibre_g":2.0,"added_sugar_g":28.0,"protein_g":0,"cholesterol_mg":0,"calcium_mg":6.0,"potassium_mg":22.0}'::jsonb,
  lab_report = '{"lab":"Prodcontrol (India) Private Limited","nabl_cert":"TC 7415","report_no":"PCL/NN/2026-27/K3106/5","test_date":"05/11/2026","total_plate_count":"28 CFU/g (<10^3)","ecoli":"Absent","salmonella":"Absent","yeast_mold":"Absent","heavy_metals":"NOT DETECTED","status":"Fit for Human Consumption"}'::jsonb
WHERE id IN (8, 9, 10);

-- 10) Insert / Upsert Carrot Powder (id = 24) & Gotu Kola Powder (id = 25) into products + stock_items
INSERT INTO public.products (
  id, name, category, flavour, price, original_price, discount, rating, reviews, badge, description, stock_quantity, in_stock, variants, ingredients, nutrition_info, lab_report
) VALUES (
  24,
  'Carrot Powder',
  'Herbal & Superfood Powders',
  'Sweet Dehydrated Red Carrot',
  '₹199',
  '₹259',
  '23% OFF',
  0,
  '0',
  'Rich in Beta Carotene',
  '100% oil-free dehydrated red carrot powder, naturally rich in Beta Carotene (5423 mg/100g) and dietary fibre (23.6g/100g). Ideal for smoothies, soups, rotis, and daily nutrition.',
  30,
  true,
  '[{"weight":"100g","price":"₹199","originalPrice":"₹259","stock":18},{"weight":"200g","price":"₹369","originalPrice":"₹499","stock":12}]'::jsonb,
  '100% Dehydrated Red Carrot, Oil-Free',
  '{"moisture":"0.66%","ash":"0.88%","energy_kcal":341,"total_fat_g":1.5,"saturated_fat_g":0.3,"trans_fat_g":0,"carbohydrates_g":79.6,"dietary_fibre_g":23.6,"added_sugar_g":0,"protein_g":8.1,"cholesterol_mg":0,"calcium_mg":210,"sodium_mg":275,"beta_carotene_mg":5423.0}'::jsonb,
  '{"lab":"Prodcontrol (India) Private Limited","nabl_cert":"TC 7415","report_no":"PCL/NN/2026-27/K3106/1","test_date":"05/11/2026","total_plate_count":"412 CFU/g (<10^3)","ecoli":"20 CFU/g (<20)","salmonella":"Absent","yeast_mold":"Absent","heavy_metals":"NOT DETECTED","status":"Fit for Human Consumption"}'::jsonb
),
(
  25,
  'Gotu Kola Powder',
  'Herbal & Superfood Powders',
  'Pure Centella Asiatica Leaf',
  '₹219',
  '₹289',
  '24% OFF',
  0,
  '0',
  'Cognitive & Wellness Herb',
  '100% oil-free shade-dried Gotu Kola (Centella asiatica) leaf powder. Traditional adaptogenic herb supporting mental clarity, calm focus, and skin vitality.',
  30,
  true,
  '[{"weight":"100g","price":"₹219","originalPrice":"₹289","stock":18},{"weight":"200g","price":"₹399","originalPrice":"₹529","stock":12}]'::jsonb,
  '100% Shade-Dried Gotu Kola Leaves (Centella asiatica), Oil-Free',
  '{"moisture":"5.55%","ash":"2.01%","energy_kcal":20,"total_fat_g":1.0,"saturated_fat_g":0,"trans_fat_g":0,"carbohydrates_g":2.0,"dietary_fibre_g":1.0,"added_sugar_g":0,"protein_g":1.0,"cholesterol_mg":0}'::jsonb,
  '{"lab":"Prodcontrol (India) Private Limited","nabl_cert":"TC 7415","report_no":"PCL/NN/2026-27/K3106/2","test_date":"05/11/2026","total_plate_count":"400 CFU/g (<10^3)","ecoli":"50 CFU/g","salmonella":"Absent","yeast_mold":"Absent","heavy_metals":"NOT DETECTED","status":"Fit for Human Consumption"}'::jsonb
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
  nutrition_info = EXCLUDED.nutrition_info,
  lab_report = EXCLUDED.lab_report;

-- Seed initial stock_items for inventory tracking if missing
INSERT INTO public.stock_items (product_id, variant_weight, quantity, notes)
SELECT 24, '100g', 30, 'Initial inventory seed for Carrot Powder'
WHERE NOT EXISTS (SELECT 1 FROM public.stock_items WHERE product_id = 24);

INSERT INTO public.stock_items (product_id, variant_weight, quantity, notes)
SELECT 25, '100g', 30, 'Initial inventory seed for Gotu Kola Powder'
WHERE NOT EXISTS (SELECT 1 FROM public.stock_items WHERE product_id = 25);
