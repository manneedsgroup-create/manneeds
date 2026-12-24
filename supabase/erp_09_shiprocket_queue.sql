-- ==============================================================================
-- MANNEEDS — DAILY SHIPROCKET BATCH QUEUE COLUMNS ON public.orders
-- Stores Shiprocket sync state, shipment ID, AWB, courier, and tracking URL.
-- Safe to re-run.
-- ==============================================================================

BEGIN;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS shiprocket_order_id TEXT,
  ADD COLUMN IF NOT EXISTS shiprocket_shipment_id TEXT,
  ADD COLUMN IF NOT EXISTS shiprocket_status TEXT NOT NULL DEFAULT 'queued',
  ADD COLUMN IF NOT EXISTS awb_code TEXT,
  ADD COLUMN IF NOT EXISTS courier_name TEXT,
  ADD COLUMN IF NOT EXISTS tracking_url TEXT,
  ADD COLUMN IF NOT EXISTS shiprocket_synced_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS shiprocket_error TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_shiprocket_queue
  ON public.orders (status, shiprocket_order_id)
  WHERE shiprocket_order_id IS NULL;

COMMIT;
