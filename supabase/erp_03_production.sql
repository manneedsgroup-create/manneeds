-- ==============================================================================
-- MANNEEDS ERP — PHASE 3: PRODUCTION BATCHES, TRACEABILITY & EXPIRY
-- Run AFTER erp_02_procurement.sql.
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.erp_production_batches (
  id BIGSERIAL PRIMARY KEY,
  batch_no TEXT NOT NULL UNIQUE,
  product_id BIGINT NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  variant_weight TEXT NOT NULL,
  planned_qty INTEGER NOT NULL CHECK (planned_qty > 0),
  actual_qty INTEGER CHECK (actual_qty IS NULL OR actual_qty >= 0),
  wastage_qty INTEGER NOT NULL DEFAULT 0 CHECK (wastage_qty >= 0),
  mfg_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expiry_date DATE,
  status TEXT NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'in_progress', 'qc_pending', 'released', 'quarantined', 'cancelled')),
  nabl_report_no TEXT,
  moisture_pct TEXT,
  qc_status TEXT DEFAULT 'pending'
    CHECK (qc_status IN ('pending', 'passed', 'failed')),
  qc_notes TEXT,
  material_cost_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  overhead_cost_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  unit_cogs NUMERIC(12,4) NOT NULL DEFAULT 0,
  new_stock_entry_id BIGINT REFERENCES public.new_stock_inventory(id) ON DELETE SET NULL,
  released_at TIMESTAMPTZ,
  created_by TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_erp_batches_product ON public.erp_production_batches(product_id, variant_weight);
CREATE INDEX IF NOT EXISTS idx_erp_batches_status ON public.erp_production_batches(status);
CREATE INDEX IF NOT EXISTS idx_erp_batches_expiry ON public.erp_production_batches(expiry_date);

ALTER TABLE public.erp_production_batches ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.erp_production_batches FROM anon, authenticated;

COMMIT;
