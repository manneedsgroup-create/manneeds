-- ==============================================================================
-- MANNEEDS SECURITY FIXES (December 2026 Audit)
-- 1) Fix #3: Enforce server-side product/variant pricing in partner_portal_place_order
--    (ignores any client-supplied retail_price).
-- 2) Fix #4: Mask customer phone & email in public get_public_invoice() so
--    guessable invoice numbers cannot leak raw customer PII.
-- Safe to re-run in Supabase SQL Editor.
-- ==============================================================================

BEGIN;

-- Fix #3: Authoritative server-side pricing for B2B partner portal orders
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
  v_weight text;
  v_var_price text;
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

  IF jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' OR jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'At least one item is required' USING ERRCODE = '22023';
  END IF;

  v_order_no := 'B2B-' || to_char(now(), 'YYMMDD') || '-' || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');

  INSERT INTO public.erp_b2b_orders (order_no, partner_id, status, payment_status, created_by, notes)
  VALUES (v_order_no, v_partner.id, 'quote', 'unpaid', v_email, left(coalesce(nullif(p_notes, ''), 'Submitted via Partner Portal'), 500))
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) LOOP
    SELECT * INTO v_prod FROM public.products WHERE id = (v_item->>'product_id')::bigint;
    IF v_prod.id IS NULL THEN CONTINUE; END IF;

    v_weight := coalesce(nullif(trim(v_item->>'variant_weight'), ''), '100g');
    v_qty := least(1000, greatest(1, coalesce((v_item->>'quantity')::int, 1)));

    -- Always resolve price server-side from products.variants (matching weight) or products.price
    v_var_price := NULL;
    IF v_prod.variants IS NOT NULL AND jsonb_typeof(v_prod.variants) = 'array' THEN
      SELECT v->>'price' INTO v_var_price
      FROM jsonb_array_elements(v_prod.variants) v
      WHERE lower(trim(coalesce(v->>'weight', ''))) = lower(v_weight)
      LIMIT 1;
    END IF;

    v_retail := coalesce(
      nullif(regexp_replace(coalesce(v_var_price, v_prod.price, '0'), '[^0-9.]', '', 'g'), '')::numeric,
      0
    );
    IF v_retail <= 0 THEN CONTINUE; END IF;

    v_unit := round(v_retail * (1 - coalesce(v_partner.discount_pct, 0) / 100.0), 2);
    v_gst_rate := coalesce(v_prod.gst_rate, 5);

    INSERT INTO public.erp_b2b_order_items (
      order_id, product_id, variant_weight, quantity, retail_price, discount_pct, unit_price, gst_rate
    ) VALUES (
      v_order_id, v_prod.id, v_weight,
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

-- Fix #4: Mask raw phone & email on public invoice lookup (full details remain visible to staff in /erp)
CREATE OR REPLACE FUNCTION public.get_public_invoice(p_invoice_no text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'invoice_no', i.invoice_no,
    'channel', i.channel,
    'order_id', i.order_id,
    'customer_name', i.customer_name,
    'customer_phone', CASE
      WHEN length(regexp_replace(coalesce(i.customer_phone, ''), '\D', '', 'g')) >= 4
        THEN repeat('•', greatest(0, length(regexp_replace(i.customer_phone, '\D', '', 'g')) - 4))
             || right(regexp_replace(i.customer_phone, '\D', '', 'g'), 4)
      ELSE NULL
    END,
    'customer_email', CASE
      WHEN i.customer_email IS NOT NULL AND position('@' in i.customer_email) > 1
        THEN left(i.customer_email, 2) || '•••@' || split_part(i.customer_email, '@', 2)
      ELSE NULL
    END,
    'items', i.items,
    'subtotal', i.subtotal,
    'discount_amount', i.discount_amount,
    'gst_amount', i.gst_amount,
    'total_amount', i.total_amount,
    'created_at', i.created_at
  )
  FROM public.erp_invoices i
  WHERE upper(i.invoice_no) = upper(trim(p_invoice_no))
  LIMIT 1;
$$;

COMMIT;
