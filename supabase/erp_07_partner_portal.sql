-- ==============================================================================
-- MANNEEDS ERP — PHASE 9: B2B PARTNER PORTAL (/partners/portal)
-- Run AFTER erp_01..erp_06 in Supabase SQL Editor.
-- Safe to re-run. Compatible with Firebase Google Auth (auth.jwt()->>'email').
-- ==============================================================================

BEGIN;

-- 1) Fetch signed-in business partner profile, B2B orders, and invoices
CREATE OR REPLACE FUNCTION public.partner_portal_me()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_email text := lower(nullif(trim(auth.jwt()->>'email'), ''));
  v_partner public.erp_partners;
BEGIN
  IF v_email IS NULL THEN
    RETURN jsonb_build_object('authenticated', false);
  END IF;

  SELECT * INTO v_partner
  FROM public.erp_partners
  WHERE lower(email) = v_email
  ORDER BY CASE status WHEN 'approved' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, id DESC
  LIMIT 1;

  IF v_partner.id IS NULL THEN
    RETURN jsonb_build_object('authenticated', true, 'email', v_email, 'partner', NULL);
  END IF;

  RETURN jsonb_build_object(
    'authenticated', true,
    'email', v_email,
    'partner', to_jsonb(v_partner),
    'orders', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', o.id,
        'order_no', o.order_no,
        'status', o.status,
        'payment_status', o.payment_status,
        'invoice_no', o.invoice_no,
        'subtotal', o.subtotal,
        'discount_amount', o.discount_amount,
        'gst_amount', o.gst_amount,
        'total_amount', o.total_amount,
        'order_date', o.order_date,
        'notes', o.notes,
        'items', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'product_id', oi.product_id,
            'product_name', prod.name,
            'variant_weight', oi.variant_weight,
            'quantity', oi.quantity,
            'retail_price', oi.retail_price,
            'discount_pct', oi.discount_pct,
            'unit_price', oi.unit_price,
            'batch_no', oi.batch_no
          ) ORDER BY oi.id)
          FROM public.erp_b2b_order_items oi
          JOIN public.products prod ON prod.id = oi.product_id
          WHERE oi.order_id = o.id
        ), '[]'::jsonb)
      ) ORDER BY o.created_at DESC)
      FROM public.erp_b2b_orders o
      WHERE o.partner_id = v_partner.id
    ), '[]'::jsonb),
    'invoices', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'invoice_no', i.invoice_no,
        'order_id', i.order_id,
        'total_amount', i.total_amount,
        'created_at', i.created_at,
        'items', i.items
      ) ORDER BY i.created_at DESC)
      FROM public.erp_invoices i
      WHERE i.channel = 'b2b' AND lower(i.customer_email) = v_email
    ), '[]'::jsonb)
  );
END;
$$;

-- 2) Approved partner submits a repeat wholesale order / quote request
CREATE OR REPLACE FUNCTION public.partner_portal_place_order(
  p_items jsonb,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_email text := lower(nullif(trim(auth.jwt()->>'email'), ''));
  v_partner public.erp_partners;
  v_order_id bigint;
  v_order_no text;
  v_item jsonb;
  v_prod public.products;
  v_qty int;
  v_retail numeric;
  v_unit numeric;
  v_gst_rate numeric;
  v_sub numeric := 0;
  v_disc_amt numeric := 0;
  v_gst numeric := 0;
BEGIN
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'Sign in required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_partner
  FROM public.erp_partners
  WHERE lower(email) = v_email AND status = 'approved'
  LIMIT 1;

  IF v_partner.id IS NULL THEN
    RAISE EXCEPTION 'Approved partner account required' USING ERRCODE = '42501';
  END IF;

  v_order_no := 'B2B-' || to_char(now(), 'YYMMDD') || '-' || lpad((floor(random() * 900) + 100)::int::text, 3, '0');

  INSERT INTO public.erp_b2b_orders (order_no, partner_id, status, payment_status, created_by, notes)
  VALUES (v_order_no, v_partner.id, 'quote', 'unpaid', v_email, coalesce(nullif(p_notes, ''), 'Submitted via Partner Portal'))
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) LOOP
    SELECT * INTO v_prod FROM public.products WHERE id = (v_item->>'product_id')::bigint;
    IF v_prod.id IS NULL THEN CONTINUE; END IF;

    v_qty := greatest(1, coalesce((v_item->>'quantity')::int, 1));
    v_retail := coalesce(
      nullif(regexp_replace(coalesce(v_item->>'retail_price', v_prod.price, '0'), '[^0-9.]', '', 'g'), '')::numeric,
      0
    );
    v_unit := round(v_retail * (1 - coalesce(v_partner.discount_pct, 0) / 100.0), 2);
    v_gst_rate := coalesce(v_prod.gst_rate, 5);

    INSERT INTO public.erp_b2b_order_items (
      order_id, product_id, variant_weight, quantity, retail_price, discount_pct, unit_price, gst_rate
    ) VALUES (
      v_order_id, v_prod.id, coalesce(nullif(v_item->>'variant_weight', ''), '100g'),
      v_qty, v_retail, coalesce(v_partner.discount_pct, 0), v_unit, v_gst_rate
    );

    v_sub := v_sub + (v_retail * v_qty);
    v_disc_amt := v_disc_amt + ((v_retail - v_unit) * v_qty);
    v_gst := v_gst + (v_unit * v_qty * v_gst_rate / 100.0);
  END LOOP;

  UPDATE public.erp_b2b_orders SET
    subtotal = round(v_sub, 2),
    discount_amount = round(v_disc_amt, 2),
    gst_amount = round(v_gst, 2),
    total_amount = round((v_sub - v_disc_amt) + v_gst, 2)
  WHERE id = v_order_id;

  RETURN jsonb_build_object('ok', true, 'order_no', v_order_no, 'total_amount', round((v_sub - v_disc_amt) + v_gst, 2));
END;
$$;

GRANT EXECUTE ON FUNCTION public.partner_portal_me(), public.partner_portal_place_order(jsonb, text) TO anon, authenticated;

COMMIT;
