-- ==============================================================================
-- MANNEEDS ERP — PHASE 8: AUTO-BATCH INVOICES + WHATSAPP / SMS LOGGING
-- Run AFTER erp_01..erp_05 in Supabase SQL Editor.
-- Safe to re-run.
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.erp_invoices (
  id BIGSERIAL PRIMARY KEY,
  invoice_no TEXT NOT NULL UNIQUE,
  channel TEXT NOT NULL DEFAULT 'b2c' CHECK (channel IN ('b2c', 'b2b')),
  order_id TEXT,
  customer_name TEXT,
  customer_phone TEXT,
  customer_email TEXT,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  gst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  whatsapp_status TEXT NOT NULL DEFAULT 'pending' CHECK (whatsapp_status IN ('pending', 'sent', 'failed')),
  sms_status TEXT NOT NULL DEFAULT 'pending' CHECK (sms_status IN ('pending', 'sent', 'failed')),
  notification_note TEXT,
  last_sent_at TIMESTAMPTZ,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_erp_invoices_created ON public.erp_invoices(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_erp_invoices_order ON public.erp_invoices(order_id);

ALTER TABLE public.erp_invoices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_invoices FROM anon, authenticated;

-- Helper: pick FEFO (earliest non-expired released batch) for a product + variant
CREATE OR REPLACE FUNCTION public._erp_pick_fefo_batch(p_product_id bigint, p_variant_weight text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'batch_no', b.batch_no,
    'mfg_date', b.mfg_date,
    'expiry_date', b.expiry_date,
    'nabl_report_no', b.nabl_report_no
  )
  FROM public.erp_production_batches b
  WHERE b.product_id = p_product_id
    AND b.status = 'released'
    AND (b.variant_weight = p_variant_weight OR p_variant_weight IS NULL OR p_variant_weight = '')
    AND (b.expiry_date IS NULL OR b.expiry_date >= CURRENT_DATE)
  ORDER BY b.expiry_date ASC NULLS LAST, b.mfg_date ASC, b.id DESC
  LIMIT 1;
$$;

-- Generate invoice with AUTOMATIC FEFO batch numbers on every line item
CREATE OR REPLACE FUNCTION public.erp_generate_invoice(
  p_channel text,
  p_order_id text,
  p_customer_name text,
  p_phone text,
  p_email text,
  p_items jsonb,
  p_subtotal numeric,
  p_discount numeric DEFAULT 0,
  p_gst numeric DEFAULT 0,
  p_total numeric DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_inv_no text;
  v_enriched jsonb := '[]'::jsonb;
  v_item jsonb;
  v_batch jsonb;
  v_pid bigint;
  v_weight text;
  v_row public.erp_invoices;
BEGIN
  PERFORM public._erp_require_staff();

  v_inv_no := 'MN-INV-' || to_char(now(), 'YYMMDD') || '-' || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) LOOP
    v_pid := nullif(v_item->>'product_id', '')::bigint;
    v_weight := coalesce(nullif(v_item->>'variant_weight', ''), nullif(v_item->>'weight', ''), '100g');

    IF coalesce(nullif(v_item->>'batch_no', ''), '') = '' AND v_pid IS NOT NULL THEN
      v_batch := public._erp_pick_fefo_batch(v_pid, v_weight);
      v_item := v_item || jsonb_build_object(
        'batch_no', coalesce(v_batch->>'batch_no', 'MN-' || to_char(now(), 'YYMMDD') || '-P' || v_pid),
        'mfg_date', v_batch->>'mfg_date',
        'expiry_date', v_batch->>'expiry_date',
        'nabl_report_no', v_batch->>'nabl_report_no'
      );
    END IF;

    v_enriched := v_enriched || jsonb_build_array(v_item);
  END LOOP;

  INSERT INTO public.erp_invoices (
    invoice_no, channel, order_id, customer_name, customer_phone, customer_email,
    items, subtotal, discount_amount, gst_amount, total_amount, created_by
  ) VALUES (
    v_inv_no,
    CASE WHEN p_channel = 'b2b' THEN 'b2b' ELSE 'b2c' END,
    nullif(p_order_id, ''),
    nullif(trim(p_customer_name), ''),
    nullif(trim(p_phone), ''),
    nullif(lower(trim(p_email)), ''),
    v_enriched,
    coalesce(p_subtotal, 0),
    coalesce(p_discount, 0),
    coalesce(p_gst, 0),
    coalesce(p_total, 0),
    public._erp_actor_email()
  )
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

-- Staff RPC: list recent invoices
CREATE OR REPLACE FUNCTION public.erp_list_invoices()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM public._erp_require_staff();
  RETURN coalesce((
    SELECT jsonb_agg(i ORDER BY i.created_at DESC)
    FROM (SELECT * FROM public.erp_invoices ORDER BY created_at DESC LIMIT 100) i
  ), '[]'::jsonb);
END;
$$;

-- Staff RPC: record WhatsApp / SMS send status
CREATE OR REPLACE FUNCTION public.erp_mark_invoice_sent(
  p_invoice_id bigint,
  p_via text,
  p_status text,
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row public.erp_invoices;
BEGIN
  PERFORM public._erp_require_staff();
  UPDATE public.erp_invoices SET
    whatsapp_status = CASE WHEN p_via = 'whatsapp' THEN p_status ELSE whatsapp_status END,
    sms_status = CASE WHEN p_via = 'sms' THEN p_status ELSE sms_status END,
    notification_note = coalesce(nullif(p_note, ''), notification_note),
    last_sent_at = now()
  WHERE id = p_invoice_id
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row);
END;
$$;

-- Public RPC: fetch a single invoice by its unique invoice_no (for customer WhatsApp/SMS link)
CREATE OR REPLACE FUNCTION public.get_public_invoice(p_invoice_no text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT to_jsonb(i)
  FROM public.erp_invoices i
  WHERE upper(i.invoice_no) = upper(trim(p_invoice_no))
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_invoice(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.erp_generate_invoice(text, text, text, text, text, jsonb, numeric, numeric, numeric, numeric),
  public.erp_list_invoices(),
  public.erp_mark_invoice_sent(bigint, text, text, text)
TO anon, authenticated;

COMMIT;
