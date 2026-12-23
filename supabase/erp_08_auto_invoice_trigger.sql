-- ==============================================================================
-- MANNEEDS ERP — PHASE 10: AUTO-CREATE INVOICE ON EVERY CONFIRMED ORDER
-- Automatically inserts a batch-traced (FEFO) row into public.erp_invoices
-- whenever a customer order in public.orders reaches 'confirmed' (or later).
-- Idempotent & non-blocking: never duplicates or breaks checkout.
-- Safe to re-run.
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.fn_auto_create_invoice_from_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inv_no text;
  v_enriched jsonb := '[]'::jsonb;
  v_item jsonb;
  v_batch jsonb;
  v_pid bigint;
  v_weight text;
  v_name text;
  v_qty int;
  v_price numeric;
  v_raw_id text;
BEGIN
  IF NEW.status NOT IN ('confirmed', 'processing', 'shipped', 'delivered') THEN
    RETURN NEW;
  END IF;

  -- Skip if an invoice already exists for this order
  IF EXISTS (SELECT 1 FROM public.erp_invoices WHERE order_id = NEW.id::text) THEN
    RETURN NEW;
  END IF;

  v_inv_no := 'MN-INV-' || to_char(coalesce(NEW.created_at, now()), 'YYMMDD') || '-'
    || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(NEW.items, '[]'::jsonb)) LOOP
    v_raw_id := coalesce(nullif(v_item->>'product_id', ''), nullif(v_item->>'id', ''), '');
    v_pid := CASE WHEN v_raw_id ~ '^\d+$' THEN v_raw_id::bigint ELSE NULL END;
    v_weight := coalesce(nullif(v_item->>'variant_weight', ''), nullif(v_item->>'weight', ''), '100g');
    v_name := coalesce(nullif(v_item->>'product_name', ''), nullif(v_item->>'name', ''), 'MANNEEDS Product');
    v_qty := greatest(1, coalesce((v_item->>'quantity')::int, 1));
    v_price := coalesce(
      nullif(regexp_replace(coalesce(v_item->>'unit_price', v_item->>'price', '0'), '[^0-9.]', '', 'g'), '')::numeric,
      0
    );

    v_batch := CASE WHEN v_pid IS NOT NULL THEN public._erp_pick_fefo_batch(v_pid, v_weight) ELSE NULL END;

    v_enriched := v_enriched || jsonb_build_array(jsonb_build_object(
      'product_id', v_pid,
      'product_name', v_name,
      'variant_weight', v_weight,
      'quantity', v_qty,
      'unit_price', v_price,
      'batch_no', coalesce(
        v_batch->>'batch_no',
        CASE WHEN v_pid IS NOT NULL THEN 'MN-' || to_char(coalesce(NEW.created_at, now()), 'YYMMDD') || '-P' || v_pid ELSE NULL END
      ),
      'mfg_date', v_batch->>'mfg_date',
      'expiry_date', v_batch->>'expiry_date',
      'nabl_report_no', v_batch->>'nabl_report_no'
    ));
  END LOOP;

  INSERT INTO public.erp_invoices (
    invoice_no, channel, order_id, customer_name, customer_phone, customer_email,
    items, subtotal, discount_amount, gst_amount, total_amount, created_by
  ) VALUES (
    v_inv_no,
    'b2c',
    NEW.id::text,
    nullif(trim(NEW.customer_name), ''),
    nullif(trim(NEW.customer_phone), ''),
    nullif(lower(trim(NEW.customer_email)), ''),
    v_enriched,
    coalesce(NEW.subtotal, NEW.total_amount, 0),
    coalesce(NEW.discount_amount, 0),
    0,
    coalesce(NEW.total_amount, 0),
    'auto_order_trigger'
  );

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Never block or abort a customer checkout if invoice generation fails
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.fn_auto_create_invoice_from_order() FROM anon, authenticated;

DROP TRIGGER IF EXISTS trg_auto_create_invoice_on_confirmed ON public.orders;
CREATE TRIGGER trg_auto_create_invoice_on_confirmed
  AFTER INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_auto_create_invoice_from_order();

COMMIT;
