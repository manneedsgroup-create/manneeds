-- ==============================================================================
-- MANNEEDS ERP — OPTIONAL STARTER SEED (Packaging & Common Raw Materials)
-- Run AFTER erp_01..erp_04 if you want starter rows ready for BOM & costing.
-- ==============================================================================

INSERT INTO public.erp_suppliers (name, category, contact_name, city, lead_time_days, payment_terms, notes) VALUES
  ('Bengal Flexible Packaging', 'packaging', 'Sales Desk', 'Kolkata', 5, 'Net 15', 'Matte black stand-up zip pouches & jars'),
  ('Eastern Agro Farms', 'raw_material', 'Procurement', 'Siliguri', 7, 'Advance 50%', 'Bulk dehydrated fruits, roots & botanical leaves')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.erp_materials (sku_code, name, material_type, unit, current_stock, reorder_level, avg_unit_cost, hsn_code, gst_rate, default_supplier_id)
SELECT v.sku_code, v.name, v.material_type, v.unit, v.current_stock, v.reorder_level, v.avg_unit_cost, v.hsn_code, v.gst_rate,
       (SELECT id FROM public.erp_suppliers WHERE name = v.supplier_name LIMIT 1)
FROM (VALUES
  ('PKG-POUCH-100', 'Stand-Up Zip Pouch 100g', 'packaging', 'pcs', 500, 150, 6.50, '3923', 18.00, 'Bengal Flexible Packaging'),
  ('PKG-POUCH-200', 'Stand-Up Zip Pouch 200g', 'packaging', 'pcs', 350, 100, 8.50, '3923', 18.00, 'Bengal Flexible Packaging'),
  ('PKG-POUCH-500', 'Stand-Up Zip Pouch 500g', 'packaging', 'pcs', 150, 50, 12.00, '3923', 18.00, 'Bengal Flexible Packaging'),
  ('PKG-JAR-250', 'Honey Glass Jar 250g + Lid', 'packaging', 'pcs', 120, 40, 22.00, '7010', 18.00, 'Bengal Flexible Packaging'),
  ('LBL-FRONT', 'Front & Back Printed Label', 'label', 'pcs', 1000, 250, 2.25, '4821', 12.00, 'Bengal Flexible Packaging'),
  ('CSM-SILICA', 'Food-Grade Silica Gel Packet', 'consumable', 'pcs', 800, 200, 0.85, '2811', 18.00, 'Bengal Flexible Packaging'),
  ('RAW-TURM', 'Dehydrated Turmeric Root (Bulk)', 'raw_material', 'g', 10000, 2500, 0.32, '0910', 5.00, 'Eastern Agro Farms'),
  ('RAW-CURRY', 'Shade-Dried Curry Leaves (Bulk)', 'raw_material', 'g', 8000, 2000, 0.38, '0910', 5.00, 'Eastern Agro Farms'),
  ('RAW-CHILI', 'Dehydrated Green Chili (Bulk)', 'raw_material', 'g', 6000, 1500, 0.42, '0904', 5.00, 'Eastern Agro Farms'),
  ('RAW-BEET', 'Dehydrated Red Beetroot (Bulk)', 'raw_material', 'g', 9000, 2000, 0.46, '0712', 5.00, 'Eastern Agro Farms'),
  ('RAW-GINGER', 'Dried Ginger Root / Sonth (Bulk)', 'raw_material', 'g', 7000, 1500, 0.48, '0910', 5.00, 'Eastern Agro Farms')
) AS v(sku_code, name, material_type, unit, current_stock, reorder_level, avg_unit_cost, hsn_code, gst_rate, supplier_name)
ON CONFLICT (sku_code) DO NOTHING;
