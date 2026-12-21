-- ==============================================================================
-- MANNEEDS ERP — PHASE 2: PROCUREMENT & PURCHASE ORDERS
-- Run AFTER erp_01_foundation.sql.
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.erp_purchase_orders (
  id BIGSERIAL PRIMARY KEY,
  po_number TEXT NOT NULL UNIQUE,
  supplier_id BIGINT REFERENCES public.erp_suppliers(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'ordered', 'partially_received', 'received', 'cancelled')),
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expected_date DATE,
  received_date DATE,
  invoice_number TEXT,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  gst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  shipping_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_by TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.erp_po_items (
  id BIGSERIAL PRIMARY KEY,
  po_id BIGINT NOT NULL REFERENCES public.erp_purchase_orders(id) ON DELETE CASCADE,
  material_id BIGINT NOT NULL REFERENCES public.erp_materials(id) ON DELETE RESTRICT,
  qty_ordered NUMERIC(12,3) NOT NULL CHECK (qty_ordered > 0),
  qty_received NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (qty_received >= 0),
  unit_cost NUMERIC(12,4) NOT NULL CHECK (unit_cost >= 0),
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 5.00,
  vendor_lot_no TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_erp_po_supplier ON public.erp_purchase_orders(supplier_id);
CREATE INDEX IF NOT EXISTS idx_erp_po_status ON public.erp_purchase_orders(status);
CREATE INDEX IF NOT EXISTS idx_erp_po_items_po ON public.erp_po_items(po_id);

ALTER TABLE public.erp_purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_po_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.erp_purchase_orders, public.erp_po_items FROM anon, authenticated;

COMMIT;
