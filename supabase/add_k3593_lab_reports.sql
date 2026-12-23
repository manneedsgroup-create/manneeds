-- Update 4 verified NABL (TC 7415) Prodcontrol lab reports from MANNEEDS(2).pdf
-- Batch date: 20/11/2026 | Reports: PCL/NN/2026-27/K3593/1..4
-- Products:
--   #38 Dried Mixed Fruit Chips (K3593/1)
--   #33 Turmeric Powder / Haldi (K3593/2)
--   #21 Amla / Amloki Powder (K3593/3)
--   #34 Curry Leaves Powder (K3593/4)

UPDATE public.products
SET
  nutrition_info = '{
    "moisture": "1.50%",
    "ash": "0.90%",
    "energy_kcal": 492.4,
    "total_fat_g": 22.1,
    "saturated_fat_g": 6.0,
    "mufa_g": 9.3,
    "pufa_g": 6.7,
    "trans_fat_g": 0.10,
    "carbohydrates_g": 65.4,
    "dietary_fibre_g": 8.6,
    "added_sugar_g": 0.8,
    "protein_g": 8.1,
    "cholesterol_mg": 0.8,
    "sodium_mg": 120.0,
    "iron_mg": 2.0
  }'::jsonb,
  lab_report = '{
    "lab": "Prodcontrol (India) Private Limited",
    "nabl_cert": "TC 7415",
    "report_no": "PCL/NN/2026-27/K3593/1",
    "test_date": "20/11/2026",
    "total_plate_count": "412 CFU/g (<10^3)",
    "ecoli": "20 CFU/g (<20)",
    "salmonella": "Absent",
    "yeast_mold": "Absent",
    "heavy_metals": "NOT DETECTED",
    "status": "Fit for Human Consumption"
  }'::jsonb
WHERE id = 38;

UPDATE public.products
SET
  description = '100% pure, oil-free dehydrated turmeric root powder (Curcuma longa). NABL lab tested per 100g: 352.97 kcal, 6.89g protein, 72.6g carbs, 19.82g dietary fibre, 3.89g fat, 32.57mg iron, 146mg calcium & 14.02mg vitamin C.',
  nutrition_info = '{
    "moisture": "0.60%",
    "ash": "1.0%",
    "energy_kcal": 352.97,
    "total_fat_g": 3.89,
    "saturated_fat_g": 3.49,
    "mufa_g": 0.15,
    "pufa_g": 0.24,
    "trans_fat_g": 0,
    "carbohydrates_g": 72.60,
    "dietary_fibre_g": 19.82,
    "added_sugar_g": 0,
    "protein_g": 6.89,
    "cholesterol_mg": 0,
    "calcium_mg": 146.0,
    "sodium_mg": 343.0,
    "iron_mg": 32.57,
    "vitamin_c_mg": 14.02,
    "vitamin_a_mcg": 2.70
  }'::jsonb,
  lab_report = '{
    "lab": "Prodcontrol (India) Private Limited",
    "nabl_cert": "TC 7415",
    "report_no": "PCL/NN/2026-27/K3593/2",
    "test_date": "20/11/2026",
    "total_plate_count": "400 CFU/g (<10^3)",
    "ecoli": "50 CFU/g",
    "salmonella": "Absent",
    "yeast_mold": "Absent",
    "heavy_metals": "NOT DETECTED",
    "status": "Fit for Human Consumption"
  }'::jsonb
WHERE id = 33;

UPDATE public.products
SET
  nutrition_info = '{
    "moisture": "87.87%",
    "ash": "1.22%",
    "energy_kcal": 44.0,
    "total_fat_g": 0.58,
    "saturated_fat_g": 0,
    "trans_fat_g": 0,
    "carbohydrates_g": 10.18,
    "dietary_fibre_g": 4.3,
    "added_sugar_g": 0,
    "protein_g": 0.88,
    "cholesterol_mg": 0,
    "calcium_mg": 25.0,
    "sodium_mg": 1.0,
    "iron_mg": 0.31,
    "phosphorous_mg": 27.0,
    "zinc_mg": 0.12,
    "vitamin_c_mg": 27.7,
    "vitamin_a_mcg": 15.0,
    "vitamin_e_mcg": 0.37,
    "vitamin_k_mcg": 0.286,
    "potassium_mg": 198.0,
    "magnesium_mg": 10.0
  }'::jsonb,
  lab_report = '{
    "lab": "Prodcontrol (India) Private Limited",
    "nabl_cert": "TC 7415",
    "report_no": "PCL/NN/2026-27/K3593/3",
    "test_date": "20/11/2026",
    "total_plate_count": "200 CFU/g (<10^3)",
    "ecoli": "20 CFU/g (<20)",
    "salmonella": "Absent",
    "yeast_mold": "Absent",
    "heavy_metals": "NOT DETECTED",
    "status": "Fit for Human Consumption"
  }'::jsonb
WHERE id = 21;

UPDATE public.products
SET
  description = '100% pure shade-dried curry leaves powder (Murraya koenigii), zero oil or fillers. NABL lab tested per 100g: 373.8 kcal, 19.48g protein, 57.32g carbs, and 7.4g fat (0g trans fat, 0g added sugar). Heavy metals: Not Detected.',
  nutrition_info = '{
    "moisture": "0.88%",
    "ash": "1.22%",
    "energy_kcal": 373.80,
    "total_fat_g": 7.40,
    "saturated_fat_g": 1.78,
    "mufa_g": 1.72,
    "pufa_g": 3.90,
    "trans_fat_g": 0,
    "carbohydrates_g": 57.32,
    "dietary_fibre_g": 0,
    "added_sugar_g": 0,
    "protein_g": 19.48,
    "cholesterol_mg": 0,
    "sodium_mg": 1761.2
  }'::jsonb,
  lab_report = '{
    "lab": "Prodcontrol (India) Private Limited",
    "nabl_cert": "TC 7415",
    "report_no": "PCL/NN/2026-27/K3593/4",
    "test_date": "20/11/2026",
    "total_plate_count": "10 CFU/g (<10^3)",
    "ecoli": "Absent",
    "salmonella": "Absent",
    "yeast_mold": "Absent",
    "heavy_metals": "NOT DETECTED",
    "status": "Fit for Human Consumption"
  }'::jsonb
WHERE id = 34;

SELECT id, name, lab_report->>'report_no' AS report_no, nutrition_info->>'energy_kcal' AS kcal, nutrition_info->>'protein_g' AS protein_g
FROM public.products
WHERE id IN (21, 33, 34, 38)
ORDER BY id;
