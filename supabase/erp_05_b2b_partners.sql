-- ==============================================================================
-- MANNEEDS ERP — PHASE 7: DUAL-CHANNEL B2C (Customer) + B2B (Business Partners)
-- Run AFTER erp_01..erp_04 in Supabase SQL Editor.
-- Safe to re-run (uses IF NOT EXISTS / CREATE OR REPLACE).
-- ==============================================================================

BEGIN;

-- 1) Business Partners (Distributors, Retailers, Cafes/HoReCa, Corporate, Resellers)
CREATE TABLE IF NOT EXISTS public.erp_partners (
  id BIGSERIAL PRIMARY KEY,
  company_name TEXT NOT NULL,
  partner_type TEXT NOT NULL DEFAULT 'retailer'
    CHECK (partner_type IN ('distributor', 'retailer', 'cafe_horeca', 'corporate', 'reseller')),
  contact_name TEXT,
  email TEXT,
  phone TEXT,
  gstin TEXT,
  city TEXT,
  tier TEXT NOT NULL DEFAULT 'silver'
    CHECK (tier IN ('silver', 'gold', 'platinum')),
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 20.00 CHECK (discount_pct >= 0 AND discount_pct <= 70),
  credit_limit NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (credit_limit >= 0),
  payment_terms TEXT NOT NULL DEFAULT 'Advance',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'suspended')),
  total_ordered NUMERIC(12,2) NOT NULL DEFAULT 0,
  outstanding_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2) B2B Wholesale Orders (separate from B2C public.orders for clean channel reporting)
CREATE TABLE IF NOT EXISTS public.erp_b2b_orders (
  id BIGSERIAL PRIMARY KEY,
  order_no TEXT NOT NULL UNIQUE,
  partner_id BIGINT NOT NULL REFERENCES public.erp_partners(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'confirmed'
    CHECK (status IN ('quote', 'confirmed', 'dispatched', 'delivered', 'cancelled')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid', 'partial', 'paid')),
  invoice_no TEXT,
  subtotal NUMERIC(12,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  gst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  dispatched_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  created_by TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.erp_b2b_order_items (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES public.erp_b2b_orders(id) ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  variant_weight TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  retail_price NUMERIC(10,2) NOT NULL CHECK (retail_price >= 0),
  discount_pct NUMERIC(5,2) NOT NULL DEFAULT 20.00,
  unit_price NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0),
  gst_rate NUMERIC(5,2) NOT NULL DEFAULT 5.00,
  batch_no TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_erp_partners_status ON public.erp_partners(status);
CREATE INDEX IF NOT EXISTS idx_erp_b2b_orders_partner ON public.erp_b2b_orders(partner_id);
CREATE INDEX IF NOT EXISTS idx_erp_b2b_orders_status ON public.erp_b2b_orders(status);

ALTER TABLE public.erp_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_b2b_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_b2b_order_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.erp_partners, public.erp_b2b_orders, public.erp_b2b_order_items FROM anon, authenticated;

-- 3) Public Partner Application RPC (businesses self-apply from /partners -> status='pending')
CREATE OR REPLACE FUNCTION public.submit_partner_application(p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_company text := trim(coalesce(p_data->>'company_name', ''));
  v_phone text := trim(coalesce(p_data->>'phone', ''));
  v_email text := lower(trim(coalesce(p_data->>'email', '')));
  v_id bigint;
BEGIN
  IF v_company = '' OR (v_phone = '' AND v_email = '') THEN
    RAISE EXCEPTION 'Company name and phone or email are required.';
  END IF;

  INSERT INTO public.erp_partners (
    company_name, partner_type, contact_name, email, phone, gstin, city,
    tier, discount_pct, payment_terms, status, notes
  ) VALUES (
    v_company,
    CASE WHEN (p_data->>'partner_type') IN ('distributor', 'retailer', 'cafe_horeca', 'corporate', 'reseller')
      THEN p_data->>'partner_type' ELSE 'retailer' END,
    nullif(trim(p_data->>'contact_name'), ''),
    nullif(v_email, ''),
    nullif(v_phone, ''),
    nullif(upper(trim(p_data->>'gstin')), ''),
    nullif(trim(p_data->>'city'), ''),
    'silver',
    20.00,
    'Advance',
    'pending',
    nullif(trim(p_data->>'notes'), '')
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'status', 'pending');
END;
$$;

-- 4) Staff RPC: Full B2B Workspace + Dual-Channel (B2C vs B2B) Revenue Summary
CREATE OR REPLACE FUNCTION public.erp_get_b2b_workspace()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_b2c_30d numeric := 0;
  v_b2b_30d numeric := 0;
  v_approved int := 0;
  v_pending int := 0;
  v_receivables numeric := 0;
BEGIN
  PERFORM public._erp_require_staff();

  SELECT coalesce(sum(total_amount), 0) INTO v_b2c_30d
  FROM public.orders
  WHERE created_at >= now() - interval '30 days'
    AND status IS DISTINCT FROM 'cancelled';

  SELECT coalesce(sum(total_amount), 0) INTO v_b2b_30d
  FROM public.erp_b2b_orders
  WHERE order_date >= CURRENT_DATE - 30
    AND status <> 'cancelled';

  SELECT
    count(*) FILTER (WHERE status = 'approved'),
    count(*) FILTER (WHERE status = 'pending'),
    coalesce(sum(outstanding_balance), 0)
  INTO v_approved, v_pending, v_receivables
  FROM public.erp_partners;

  RETURN jsonb_build_object(
    'summary', jsonb_build_object(
      'b2c_revenue_30d', round(v_b2c_30d, 2),
      'b2b_revenue_30d', round(v_b2b_30d, 2),
      'approved_partners', v_approved,
      'pending_applications', v_pending,
      'receivables_due', round(v_receivables, 2)
    ),
    'partners', coalesce((
      SELECT jsonb_agg(p ORDER BY CASE p.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, p.created_at DESC)
      FROM public.erp_partners p
    ), '[]'::jsonb),
    'orders', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', o.id,
        'order_no', o.order_no,
        'partner_id', o.partner_id,
        'company_name', pr.company_name,
        'partner_tier', pr.tier,
        'status', o.status,
        'payment_status', o.payment_status,
        'invoice_no', o.invoice_no,
        'subtotal', o.subtotal,
        'discount_amount', o.discount_amount,
        'gst_amount', o.gst_amount,
        'total_amount', o.total_amount,
        'order_date', o.order_date,
        'dispatched_at', o.dispatched_at,
        'paid_at', o.paid_at,
        'notes', o.notes,
        'items', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', oi.id,
            'product_id', oi.product_id,
            'product_name', prod.name,
            'variant_weight', oi.variant_weight,
            'quantity', oi.quantity,
            'retail_price', oi.retail_price,
            'discount_pct', oi.discount_pct,
            'unit_price', oi.unit_price,
            'gst_rate', oi.gst_rate,
            'batch_no', oi.batch_no
          ) ORDER BY oi.id)
          FROM public.erp_b2b_order_items oi
          JOIN public.products prod ON prod.id = oi.product_id
          WHERE oi.order_id = o.id
        ), '[]'::jsonb)
      ) ORDER BY o.created_at DESC)
      FROM public.erp_b2b_orders o
      JOIN public.erp_partners pr ON pr.id = o.partner_id
    ), '[]'::jsonb)
  );
END;
$$;

-- 5) Staff RPC: Upsert / Approve / Suspend Partner
CREATE OR REPLACE FUNCTION public.erp_upsert_partner(p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row public.erp_partners;
  v_tier text := coalesce(nullif(p_data->>'tier', ''), 'silver');
  v_default_disc numeric := CASE v_tier WHEN 'platinum' THEN 35 WHEN 'gold' THEN 28 ELSE 20 END;
BEGIN
  PERFORM public._erp_require_staff();
  IF (p_data->>'id') IS NOT NULL AND (p_data->>'id') <> '' THEN
    UPDATE public.erp_partners SET
      company_name = coalesce(nullif(trim(p_data->>'company_name'), ''), company_name),
      partner_type = coalesce(nullif(p_data->>'partner_type', ''), partner_type),
      contact_name = coalesce(nullif(p_data->>'contact_name', ''), contact_name),
      email = coalesce(nullif(lower(p_data->>'email'), ''), email),
      phone = coalesce(nullif(p_data->>'phone', ''), phone),
      gstin = coalesce(nullif(upper(p_data->>'gstin'), ''), gstin),
      city = coalesce(nullif(p_data->>'city', ''), city),
      tier = v_tier,
      discount_pct = coalesce(nullif(p_data->>'discount_pct', '')::numeric, discount_pct),
      credit_limit = greatest(0, coalesce(nullif(p_data->>'credit_limit', '')::numeric, credit_limit)),
      payment_terms = coalesce(nullif(p_data->>'payment_terms', ''), payment_terms),
      status = coalesce(nullif(p_data->>'status', ''), status),
      notes = coalesce(nullif(p_data->>'notes', ''), notes),
      updated_at = now()
    WHERE id = (p_data->>'id')::bigint
    RETURNING * INTO v_row;
  ELSE
    INSERT INTO public.erp_partners (
      company_name, partner_type, contact_name, email, phone, gstin, city,
      tier, discount_pct, credit_limit, payment_terms, status, notes
    ) VALUES (
      trim(p_data->>'company_name'),
      coalesce(nullif(p_data->>'partner_type', ''), 'retailer'),
      nullif(p_data->>'contact_name', ''),
      nullif(lower(p_data->>'email'), ''),
      nullif(p_data->>'phone', ''),
      nullif(upper(p_data->>'gstin'), ''),
      nullif(p_data->>'city', ''),
      v_tier,
      coalesce(nullif(p_data->>'discount_pct', '')::numeric, v_default_disc),
      greatest(0, coalesce(nullif(p_data->>'credit_limit', '')::numeric, 0)),
      coalesce(nullif(p_data->>'payment_terms', ''), 'Net 15'),
      coalesce(nullif(p_data->>'status', ''), 'approved'),
      nullif(p_data->>'notes', '')
    )
    RETURNING * INTO v_row;
  END IF;
  RETURN to_jsonb(v_row);
END;
$$;

-- 6) Staff RPC: Create B2B Wholesale Order (auto-applies partner tier discount + GST)
CREATE OR REPLACE FUNCTION public.erp_create_b2b_order(
  p_partner_id bigint,
  p_notes text,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_partner public.erp_partners;
  v_order_id bigint;
  v_order_no text;
  v_item jsonb;
  v_qty int;
  v_retail numeric;
  v_disc numeric;
  v_unit numeric;
  v_gst_rate numeric;
  v_sub numeric := 0;
  v_disc_amt numeric := 0;
  v_gst numeric := 0;
BEGIN
  PERFORM public._erp_require_staff();
  SELECT * INTO v_partner FROM public.erp_partners WHERE id = p_partner_id;
  IF v_partner.id IS NULL THEN RAISE EXCEPTION 'Partner not found'; END IF;

  v_order_no := 'B2B-' || to_char(now(), 'YYMMDD') || '-' || lpad((floor(random() * 900) + 100)::int::text, 3, '0');
  INSERT INTO public.erp_b2b_orders (order_no, partner_id, status, payment_status, created_by, notes)
  VALUES (v_order_no, p_partner_id, 'confirmed', 'unpaid', public._erp_actor_email(), nullif(p_notes, ''))
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) LOOP
    v_qty := greatest(1, (v_item->>'quantity')::int);
    v_retail := greatest(0, coalesce((v_item->>'retail_price')::numeric, 0));
    v_disc := coalesce(nullif(v_item->>'discount_pct', '')::numeric, v_partner.discount_pct);
    v_unit := round(v_retail * (1 - v_disc / 100.0), 2);
    v_gst_rate := coalesce(nullif(v_item->>'gst_rate', '')::numeric, 5);

    INSERT INTO public.erp_b2b_order_items (
      order_id, product_id, variant_weight, quantity, retail_price, discount_pct, unit_price, gst_rate, batch_no
    ) VALUES (
      v_order_id, (v_item->>'product_id')::bigint, coalesce(nullif(v_item->>'variant_weight', ''), '100g'),
      v_qty, v_retail, v_disc, v_unit, v_gst_rate, nullif(v_item->>'batch_no', '')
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

  RETURN jsonb_build_object('id', v_order_id, 'order_no', v_order_no, 'total_amount', round((v_sub - v_disc_amt) + v_gst, 2));
END;
$$;

-- 7) Staff RPC: Dispatch B2B Order (deducts live stock via sold_items & logs erp_stock_movements)
CREATE OR REPLACE FUNCTION public.erp_dispatch_b2b_order(
  p_order_id bigint,
  p_invoice_no text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_o public.erp_b2b_orders;
  v_item record;
BEGIN
  PERFORM public._erp_require_staff();
  SELECT * INTO v_o FROM public.erp_b2b_orders WHERE id = p_order_id FOR UPDATE;
  IF v_o.id IS NULL THEN RAISE EXCEPTION 'B2B order not found'; END IF;
  IF v_o.status IN ('dispatched', 'delivered') THEN RAISE EXCEPTION 'Order already dispatched'; END IF;

  FOR v_item IN SELECT * FROM public.erp_b2b_order_items WHERE order_id = p_order_id LOOP
    INSERT INTO public.sold_items (product_id, variant_weight, quantity, order_id, unit_price, sold_date, notes)
    VALUES (v_item.product_id, v_item.variant_weight, v_item.quantity, v_o.order_no, v_item.unit_price, CURRENT_DATE, 'B2B Partner dispatch: ' || v_o.order_no);

    INSERT INTO public.erp_stock_movements (
      movement_type, entity_type, product_id, variant_weight, qty_delta, unit_cost,
      reference_type, reference_id, batch_no, reason, actor_email
    ) VALUES (
      'sale_out', 'product', v_item.product_id, v_item.variant_weight, -v_item.quantity, v_item.unit_price,
      'b2b_order', v_o.order_no, v_item.batch_no, 'Dispatched to B2B partner', public._erp_actor_email()
    );
  END LOOP;

  UPDATE public.erp_b2b_orders SET
    status = 'dispatched',
    invoice_no = coalesce(nullif(p_invoice_no, ''), invoice_no),
    dispatched_at = now(),
    updated_at = now()
  WHERE id = p_order_id;

  UPDATE public.erp_partners SET
    total_ordered = total_ordered + v_o.total_amount,
    outstanding_balance = outstanding_balance + CASE WHEN v_o.payment_status = 'paid' THEN 0 ELSE v_o.total_amount END,
    updated_at = now()
  WHERE id = v_o.partner_id;

  RETURN jsonb_build_object('order_no', v_o.order_no, 'status', 'dispatched');
END;
$$;

-- 8) Staff RPC: Mark B2B Order Paid
CREATE OR REPLACE FUNCTION public.erp_mark_b2b_paid(p_order_id bigint)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_o public.erp_b2b_orders;
BEGIN
  PERFORM public._erp_require_staff();
  SELECT * INTO v_o FROM public.erp_b2b_orders WHERE id = p_order_id FOR UPDATE;
  IF v_o.id IS NULL THEN RAISE EXCEPTION 'B2B order not found'; END IF;
  IF v_o.payment_status = 'paid' THEN RETURN jsonb_build_object('ok', true); END IF;

  UPDATE public.erp_b2b_orders SET payment_status = 'paid', paid_at = now(), updated_at = now() WHERE id = p_order_id;

  IF v_o.status IN ('dispatched', 'delivered') THEN
    UPDATE public.erp_partners SET
      outstanding_balance = greatest(0, outstanding_balance - v_o.total_amount),
      updated_at = now()
    WHERE id = v_o.partner_id;
  END IF;

  RETURN jsonb_build_object('order_no', v_o.order_no, 'payment_status', 'paid');
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_partner_application(jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.erp_get_b2b_workspace(),
  public.erp_upsert_partner(jsonb),
  public.erp_create_b2b_order(bigint, text, jsonb),
  public.erp_dispatch_b2b_order(bigint, text),
  public.erp_mark_b2b_paid(bigint)
TO anon, authenticated;

COMMIT;
