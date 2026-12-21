-- ==============================================================================
-- MANNEEDS ERP — PHASE 1: MASTER DATA & COSTING FOUNDATION
-- Run in Supabase SQL Editor BEFORE erp_02, erp_03, erp_04.
-- Safe to re-run (uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).
-- ==============================================================================

BEGIN;

-- 1) Extend public.products with optional ERP costing & GST metadata
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS hsn_code TEXT,
  ADD COLUMN IF NOT EXISTS gst_rate NUMERIC(5,2) DEFAULT 5.00,
  ADD COLUMN IF NOT EXISTS shelf_life_months INTEGER DEFAULT 9,
  ADD COLUMN IF NOT EXISTS overhead_cost_per_unit NUMERIC(10,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reorder_level INTEGER DEFAULT 15;

-- 2) Suppliers / Vendors directory
CREATE TABLE IF NOT EXISTS public.erp_suppliers (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'raw_material'
    CHECK (category IN ('raw_material', 'packaging', 'printing', 'logistics', 'other')),
  contact_name TEXT,
  phone TEXT,
  email TEXT,
  gstin TEXT,
  city TEXT,
  lead_time_days INTEGER NOT NULL DEFAULT 7 CHECK (lead_time_days >= 0),
  payment_terms TEXT DEFAULT 'Net 15',
  rating NUMERIC(2,1) DEFAULT 4.5,
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3) Raw materials & packaging stock
CREATE TABLE IF NOT EXISTS public.erp_materials (
  id BIGSERIAL PRIMARY KEY,
  sku_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  material_type TEXT NOT NULL DEFAULT 'raw_material'
    CHECK (material_type IN ('raw_material', 'packaging', 'label', 'consumable')),
  unit TEXT NOT NULL DEFAULT 'g'
    CHECK (unit IN ('g', 'kg', 'ml', 'L', 'pcs')),
  current_stock NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  reorder_level NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  avg_unit_cost NUMERIC(12,4) NOT NULL DEFAULT 0 CHECK (avg_unit_cost >= 0),
  hsn_code TEXT,
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 5.00,
  default_supplier_id BIGINT REFERENCES public.erp_suppliers(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4) Bill of Materials (BOM / Recipe per product + variant weight)
CREATE TABLE IF NOT EXISTS public.erp_bom_items (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_weight TEXT NOT NULL,
  material_id BIGINT NOT NULL REFERENCES public.erp_materials(id) ON DELETE RESTRICT,
  qty_per_unit NUMERIC(12,4) NOT NULL CHECK (qty_per_unit > 0),
  wastage_pct NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (wastage_pct >= 0 AND wastage_pct <= 50),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_erp_bom_product_variant_mat UNIQUE (product_id, variant_weight, material_id)
);

CREATE INDEX IF NOT EXISTS idx_erp_materials_type ON public.erp_materials(material_type);
CREATE INDEX IF NOT EXISTS idx_erp_bom_product ON public.erp_bom_items(product_id, variant_weight);

-- RLS: Block public reads/writes; all access goes through store_staff_role()-checked RPCs
ALTER TABLE public.erp_suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_bom_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.erp_suppliers, public.erp_materials, public.erp_bom_items FROM anon, authenticated;

COMMIT;
