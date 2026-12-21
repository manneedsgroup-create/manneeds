-- ==============================================================================
-- MANNEEDS ERP — PHASE 4: LEDGER, RPCs, COSTING & MARGINS
-- Run AFTER erp_01, erp_02, erp_03.
-- Uses public.store_staff_role() (compatible with Firebase Third-Party Auth).
-- ==============================================================================

BEGIN;

-- 1) Immutable Stock Movement Ledger
CREATE TABLE IF NOT EXISTS public.erp_stock_movements (
  id BIGSERIAL PRIMARY KEY,
  movement_type TEXT NOT NULL
    CHECK (movement_type IN (
      'purchase_in', 'production_consume', 'production_out',
      'sale_out', 'return_in', 'wastage', 'sample', 'audit_adjustment'
    )),
  entity_type TEXT NOT NULL CHECK (entity_type IN ('material', 'product')),
  material_id BIGINT REFERENCES public.erp_materials(id) ON DELETE SET NULL,
  product_id BIGINT REFERENCES public.products(id) ON DELETE SET NULL,
  variant_weight TEXT,
  qty_delta NUMERIC(12,3) NOT NULL,
  unit_cost NUMERIC(12,4),
  reference_type TEXT,
  reference_id TEXT,
  batch_no TEXT,
  reason TEXT,
  actor_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_erp_movements_created ON public.erp_stock_movements(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_erp_movements_material ON public.erp_stock_movements(material_id);
CREATE INDEX IF NOT EXISTS idx_erp_movements_product ON public.erp_stock_movements(product_id);
CREATE INDEX IF NOT EXISTS idx_erp_movements_batch ON public.erp_stock_movements(batch_no);

ALTER TABLE public.erp_stock_movements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_stock_movements FROM anon, authenticated;

-- Helper: require staff role
CREATE OR REPLACE FUNCTION public._erp_require_staff()
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_role text;
BEGIN
  v_role := public.store_staff_role();
  IF v_role IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;
  RETURN v_role;
END;
$$;

-- Helper: compute actor email if available
CREATE OR REPLACE FUNCTION public._erp_actor_email()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT coalesce(
    nullif(current_setting('request.jwt.claims', true)::jsonb->>'email', ''),
    'staff'
  );
$$;

-- 2) Dashboard Summary KPIs
CREATE OR REPLACE FUNCTION public.erp_dashboard_summary()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_raw_value numeric;
  v_low_materials int;
  v_active_pos int;
  v_batches_qc int;
  v_expiring_60 int;
  v_finished_units int;
  v_low_products int;
  v_po_spend_30d numeric;
BEGIN
  PERFORM public._erp_require_staff();

  SELECT
    coalesce(sum(current_stock * avg_unit_cost), 0),
    count(*) FILTER (WHERE is_active AND current_stock <= reorder_level)
  INTO v_raw_value, v_low_materials
  FROM public.erp_materials;

  SELECT
    count(*) FILTER (WHERE status IN ('draft', 'ordered', 'partially_received')),
    coalesce(sum(total_amount) FILTER (WHERE order_date >= CURRENT_DATE - 30 AND status <> 'cancelled'), 0)
  INTO v_active_pos, v_po_spend_30d
  FROM public.erp_purchase_orders;

  SELECT
    count(*) FILTER (WHERE status IN ('planned', 'in_progress', 'qc_pending')),
    count(*) FILTER (WHERE status = 'released' AND expiry_date IS NOT NULL AND expiry_date <= CURRENT_DATE + 60)
  INTO v_batches_qc, v_expiring_60
  FROM public.erp_production_batches;

  SELECT
    coalesce(sum(available_quantity), 0),
    count(*) FILTER (WHERE available_quantity <= 15)
  INTO v_finished_units, v_low_products
  FROM public.inventory_summary;

  RETURN jsonb_build_object(
    'raw_material_value', round(v_raw_value, 2),
    'low_materials', v_low_materials,
    'active_pos', v_active_pos,
    'po_spend_30d', round(v_po_spend_30d, 2),
    'batches_in_pipeline', v_batches_qc,
    'expiring_within_60d', v_expiring_60,
    'finished_units', v_finished_units,
    'low_products', v_low_products
  );
END;
$$;

-- 3) List Suppliers / Materials / BOM / POs / Batches / Movements
CREATE OR REPLACE FUNCTION public.erp_get_workspace()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM public._erp_require_staff();

  RETURN jsonb_build_object(
    'suppliers', coalesce((SELECT jsonb_agg(s ORDER BY s.name) FROM public.erp_suppliers s), '[]'::jsonb),
    'materials', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.id,
        'sku_code', m.sku_code,
        'name', m.name,
        'material_type', m.material_type,
        'unit', m.unit,
        'current_stock', m.current_stock,
        'reorder_level', m.reorder_level,
        'avg_unit_cost', m.avg_unit_cost,
        'hsn_code', m.hsn_code,
        'gst_rate', m.gst_rate,
        'default_supplier_id', m.default_supplier_id,
        'supplier_name', s.name,
        'is_active', m.is_active,
        'notes', m.notes
      ) ORDER BY m.material_type, m.name)
      FROM public.erp_materials m
      LEFT JOIN public.erp_suppliers s ON s.id = m.default_supplier_id
    ), '[]'::jsonb),
    'bom', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', b.id,
        'product_id', b.product_id,
        'product_name', p.name,
        'variant_weight', b.variant_weight,
        'material_id', b.material_id,
        'material_name', m.name,
        'material_unit', m.unit,
        'material_cost', m.avg_unit_cost,
        'material_stock', m.current_stock,
        'qty_per_unit', b.qty_per_unit,
        'wastage_pct', b.wastage_pct,
        'line_cost', round(b.qty_per_unit * (1 + b.wastage_pct / 100.0) * m.avg_unit_cost, 4),
        'notes', b.notes
      ) ORDER BY p.name, b.variant_weight, m.name)
      FROM public.erp_bom_items b
      JOIN public.products p ON p.id = b.product_id
      JOIN public.erp_materials m ON m.id = b.material_id
    ), '[]'::jsonb),
    'purchase_orders', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', po.id,
        'po_number', po.po_number,
        'supplier_id', po.supplier_id,
        'supplier_name', s.name,
        'status', po.status,
        'order_date', po.order_date,
        'expected_date', po.expected_date,
        'received_date', po.received_date,
        'invoice_number', po.invoice_number,
        'subtotal', po.subtotal,
        'gst_amount', po.gst_amount,
        'shipping_cost', po.shipping_cost,
        'total_amount', po.total_amount,
        'notes', po.notes,
        'items', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', pi.id,
            'material_id', pi.material_id,
            'material_name', m.name,
            'material_unit', m.unit,
            'qty_ordered', pi.qty_ordered,
            'qty_received', pi.qty_received,
            'unit_cost', pi.unit_cost,
            'gst_rate', pi.gst_rate,
            'vendor_lot_no', pi.vendor_lot_no
          ) ORDER BY pi.id)
          FROM public.erp_po_items pi
          JOIN public.erp_materials m ON m.id = pi.material_id
          WHERE pi.po_id = po.id
        ), '[]'::jsonb)
      ) ORDER BY po.created_at DESC)
      FROM public.erp_purchase_orders po
      LEFT JOIN public.erp_suppliers s ON s.id = po.supplier_id
    ), '[]'::jsonb),
    'batches', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', b.id,
        'batch_no', b.batch_no,
        'product_id', b.product_id,
        'product_name', p.name,
        'variant_weight', b.variant_weight,
        'planned_qty', b.planned_qty,
        'actual_qty', b.actual_qty,
        'wastage_qty', b.wastage_qty,
        'mfg_date', b.mfg_date,
        'expiry_date', b.expiry_date,
        'status', b.status,
        'nabl_report_no', b.nabl_report_no,
        'moisture_pct', b.moisture_pct,
        'qc_status', b.qc_status,
        'qc_notes', b.qc_notes,
        'material_cost_total', b.material_cost_total,
        'overhead_cost_total', b.overhead_cost_total,
        'unit_cogs', b.unit_cogs,
        'released_at', b.released_at,
        'notes', b.notes
      ) ORDER BY b.created_at DESC)
      FROM public.erp_production_batches b
      JOIN public.products p ON p.id = b.product_id
    ), '[]'::jsonb),
    'movements', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', mv.id,
        'movement_type', mv.movement_type,
        'entity_type', mv.entity_type,
        'material_name', m.name,
        'product_name', p.name,
        'variant_weight', mv.variant_weight,
        'qty_delta', mv.qty_delta,
        'unit_cost', mv.unit_cost,
        'batch_no', mv.batch_no,
        'reason', mv.reason,
        'actor_email', mv.actor_email,
        'created_at', mv.created_at
      ) ORDER BY mv.created_at DESC)
      FROM (SELECT * FROM public.erp_stock_movements ORDER BY created_at DESC LIMIT 120) mv
      LEFT JOIN public.erp_materials m ON m.id = mv.material_id
      LEFT JOIN public.products p ON p.id = mv.product_id
    ), '[]'::jsonb)
  );
END;
$$;

-- 4) Upsert Supplier
CREATE OR REPLACE FUNCTION public.erp_upsert_supplier(p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row public.erp_suppliers;
BEGIN
  PERFORM public._erp_require_staff();
  IF (p_data->>'id') IS NOT NULL AND (p_data->>'id') <> '' THEN
    UPDATE public.erp_suppliers SET
      name = trim(p_data->>'name'),
      category = coalesce(nullif(p_data->>'category', ''), 'raw_material'),
      contact_name = nullif(p_data->>'contact_name', ''),
      phone = nullif(p_data->>'phone', ''),
      email = nullif(p_data->>'email', ''),
      gstin = nullif(upper(p_data->>'gstin'), ''),
      city = nullif(p_data->>'city', ''),
      lead_time_days = greatest(0, coalesce((p_data->>'lead_time_days')::int, 7)),
      payment_terms = coalesce(nullif(p_data->>'payment_terms', ''), 'Net 15'),
      notes = nullif(p_data->>'notes', ''),
      updated_at = now()
    WHERE id = (p_data->>'id')::bigint
    RETURNING * INTO v_row;
  ELSE
    INSERT INTO public.erp_suppliers (name, category, contact_name, phone, email, gstin, city, lead_time_days, payment_terms, notes)
    VALUES (
      trim(p_data->>'name'),
      coalesce(nullif(p_data->>'category', ''), 'raw_material'),
      nullif(p_data->>'contact_name', ''),
      nullif(p_data->>'phone', ''),
      nullif(p_data->>'email', ''),
      nullif(upper(p_data->>'gstin'), ''),
      nullif(p_data->>'city', ''),
      greatest(0, coalesce((p_data->>'lead_time_days')::int, 7)),
      coalesce(nullif(p_data->>'payment_terms', ''), 'Net 15'),
      nullif(p_data->>'notes', '')
    )
    RETURNING * INTO v_row;
  END IF;
  RETURN to_jsonb(v_row);
END;
$$;

-- 5) Upsert Material
CREATE OR REPLACE FUNCTION public.erp_upsert_material(p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row public.erp_materials;
BEGIN
  PERFORM public._erp_require_staff();
  IF (p_data->>'id') IS NOT NULL AND (p_data->>'id') <> '' THEN
    UPDATE public.erp_materials SET
      sku_code = upper(trim(p_data->>'sku_code')),
      name = trim(p_data->>'name'),
      material_type = coalesce(nullif(p_data->>'material_type', ''), 'raw_material'),
      unit = coalesce(nullif(p_data->>'unit', ''), 'g'),
      current_stock = greatest(0, coalesce((p_data->>'current_stock')::numeric, current_stock)),
      reorder_level = greatest(0, coalesce((p_data->>'reorder_level')::numeric, 0)),
      avg_unit_cost = greatest(0, coalesce((p_data->>'avg_unit_cost')::numeric, 0)),
      hsn_code = nullif(p_data->>'hsn_code', ''),
      gst_rate = greatest(0, coalesce((p_data->>'gst_rate')::numeric, 5)),
      default_supplier_id = nullif(p_data->>'default_supplier_id', '')::bigint,
      notes = nullif(p_data->>'notes', ''),
      updated_at = now()
    WHERE id = (p_data->>'id')::bigint
    RETURNING * INTO v_row;
  ELSE
    INSERT INTO public.erp_materials (
      sku_code, name, material_type, unit, current_stock, reorder_level, avg_unit_cost, hsn_code, gst_rate, default_supplier_id, notes
    )
    VALUES (
      upper(trim(p_data->>'sku_code')),
      trim(p_data->>'name'),
      coalesce(nullif(p_data->>'material_type', ''), 'raw_material'),
      coalesce(nullif(p_data->>'unit', ''), 'g'),
      greatest(0, coalesce((p_data->>'current_stock')::numeric, 0)),
      greatest(0, coalesce((p_data->>'reorder_level')::numeric, 0)),
      greatest(0, coalesce((p_data->>'avg_unit_cost')::numeric, 0)),
      nullif(p_data->>'hsn_code', ''),
      greatest(0, coalesce((p_data->>'gst_rate')::numeric, 5)),
      nullif(p_data->>'default_supplier_id', '')::bigint,
      nullif(p_data->>'notes', '')
    )
    RETURNING * INTO v_row;
  END IF;
  RETURN to_jsonb(v_row);
END;
$$;

-- 6) Upsert / Delete BOM Item
CREATE OR REPLACE FUNCTION public.erp_upsert_bom_item(
  p_product_id bigint,
  p_variant_weight text,
  p_material_id bigint,
  p_qty_per_unit numeric,
  p_wastage_pct numeric DEFAULT 0,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_row public.erp_bom_items;
BEGIN
  PERFORM public._erp_require_staff();
  INSERT INTO public.erp_bom_items (product_id, variant_weight, material_id, qty_per_unit, wastage_pct, notes)
  VALUES (p_product_id, trim(p_variant_weight), p_material_id, p_qty_per_unit, coalesce(p_wastage_pct, 0), nullif(p_notes, ''))
  ON CONFLICT (product_id, variant_weight, material_id) DO UPDATE SET
    qty_per_unit = EXCLUDED.qty_per_unit,
    wastage_pct = EXCLUDED.wastage_pct,
    notes = EXCLUDED.notes,
    updated_at = now()
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.erp_delete_bom_item(p_id bigint)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM public._erp_require_staff();
  DELETE FROM public.erp_bom_items WHERE id = p_id;
END;
$$;

-- 7) Create Purchase Order
CREATE OR REPLACE FUNCTION public.erp_create_po(
  p_supplier_id bigint,
  p_expected_date date,
  p_shipping_cost numeric,
  p_notes text,
  p_items jsonb
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_po_id bigint;
  v_po_no text;
  v_item jsonb;
  v_sub numeric := 0;
  v_gst numeric := 0;
  v_qty numeric;
  v_cost numeric;
  v_rate numeric;
BEGIN
  PERFORM public._erp_require_staff();
  v_po_no := 'PO-' || to_char(now(), 'YYMMDD') || '-' || lpad((floor(random() * 900) + 100)::int::text, 3, '0');

  INSERT INTO public.erp_purchase_orders (po_number, supplier_id, status, expected_date, shipping_cost, created_by, notes)
  VALUES (v_po_no, p_supplier_id, 'ordered', p_expected_date, greatest(0, coalesce(p_shipping_cost, 0)), public._erp_actor_email(), nullif(p_notes, ''))
  RETURNING id INTO v_po_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) LOOP
    v_qty := (v_item->>'qty_ordered')::numeric;
    v_cost := (v_item->>'unit_cost')::numeric;
    v_rate := coalesce((v_item->>'gst_rate')::numeric, 5);
    INSERT INTO public.erp_po_items (po_id, material_id, qty_ordered, unit_cost, gst_rate)
    VALUES (v_po_id, (v_item->>'material_id')::bigint, v_qty, v_cost, v_rate);
    v_sub := v_sub + (v_qty * v_cost);
    v_gst := v_gst + (v_qty * v_cost * v_rate / 100.0);
  END LOOP;

  UPDATE public.erp_purchase_orders SET
    subtotal = round(v_sub, 2),
    gst_amount = round(v_gst, 2),
    total_amount = round(v_sub + v_gst + greatest(0, coalesce(p_shipping_cost, 0)), 2)
  WHERE id = v_po_id;

  RETURN jsonb_build_object('id', v_po_id, 'po_number', v_po_no, 'total_amount', round(v_sub + v_gst + greatest(0, coalesce(p_shipping_cost, 0)), 2));
END;
$$;

-- 8) Receive Purchase Order (updates erp_materials weighted-avg cost & logs purchase_in)
CREATE OR REPLACE FUNCTION public.erp_receive_po(
  p_po_id bigint,
  p_invoice_number text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_po public.erp_purchase_orders;
  v_item record;
  v_rem numeric;
  v_mat public.erp_materials;
  v_new_stock numeric;
  v_new_avg numeric;
BEGIN
  PERFORM public._erp_require_staff();
  SELECT * INTO v_po FROM public.erp_purchase_orders WHERE id = p_po_id FOR UPDATE;
  IF v_po.id IS NULL THEN RAISE EXCEPTION 'PO not found'; END IF;
  IF v_po.status = 'received' THEN RAISE EXCEPTION 'PO already received'; END IF;

  FOR v_item IN SELECT * FROM public.erp_po_items WHERE po_id = p_po_id LOOP
    v_rem := v_item.qty_ordered - v_item.qty_received;
    IF v_rem > 0 THEN
      SELECT * INTO v_mat FROM public.erp_materials WHERE id = v_item.material_id FOR UPDATE;
      v_new_stock := v_mat.current_stock + v_rem;
      v_new_avg := CASE
        WHEN v_new_stock > 0 THEN ((v_mat.current_stock * v_mat.avg_unit_cost) + (v_rem * v_item.unit_cost)) / v_new_stock
        ELSE v_item.unit_cost
      END;

      UPDATE public.erp_materials SET
        current_stock = v_new_stock,
        avg_unit_cost = round(v_new_avg, 4),
        updated_at = now()
      WHERE id = v_item.material_id;

      UPDATE public.erp_po_items SET qty_received = qty_ordered WHERE id = v_item.id;

      INSERT INTO public.erp_stock_movements (
        movement_type, entity_type, material_id, qty_delta, unit_cost, reference_type, reference_id, reason, actor_email
      ) VALUES (
        'purchase_in', 'material', v_item.material_id, v_rem, v_item.unit_cost, 'purchase_order', v_po.po_number,
        coalesce('Invoice: ' || nullif(p_invoice_number, ''), 'PO received'), public._erp_actor_email()
      );
    END IF;
  END LOOP;

  UPDATE public.erp_purchase_orders SET
    status = 'received',
    received_date = CURRENT_DATE,
    invoice_number = coalesce(nullif(p_invoice_number, ''), invoice_number),
    updated_at = now()
  WHERE id = p_po_id;

  RETURN jsonb_build_object('po_number', v_po.po_number, 'status', 'received');
END;
$$;

-- 9) Create Production Batch
CREATE OR REPLACE FUNCTION public.erp_create_batch(
  p_product_id bigint,
  p_variant_weight text,
  p_planned_qty int,
  p_mfg_date date DEFAULT CURRENT_DATE,
  p_expiry_date date DEFAULT NULL,
  p_nabl_report_no text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_batch_no text;
  v_row public.erp_production_batches;
  v_exp date;
  v_months int;
BEGIN
  PERFORM public._erp_require_staff();
  SELECT coalesce(shelf_life_months, 9) INTO v_months FROM public.products WHERE id = p_product_id;
  v_exp := coalesce(p_expiry_date, (coalesce(p_mfg_date, CURRENT_DATE) + make_interval(months => v_months))::date);
  v_batch_no := 'MN-' || to_char(coalesce(p_mfg_date, CURRENT_DATE), 'YYMMDD') || '-P' || p_product_id || '-' || lpad((floor(random() * 90) + 10)::int::text, 2, '0');

  INSERT INTO public.erp_production_batches (
    batch_no, product_id, variant_weight, planned_qty, mfg_date, expiry_date, status, nabl_report_no, created_by, notes
  ) VALUES (
    v_batch_no, p_product_id, trim(p_variant_weight), p_planned_qty, coalesce(p_mfg_date, CURRENT_DATE), v_exp,
    'qc_pending', nullif(p_nabl_report_no, ''), public._erp_actor_email(), nullif(p_notes, '')
  )
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

-- 10) Release Production Batch (QC Pass -> deduct BOM materials + push to public.new_stock_inventory)
CREATE OR REPLACE FUNCTION public.erp_release_batch(
  p_batch_id bigint,
  p_actual_qty int,
  p_wastage_qty int DEFAULT 0,
  p_moisture_pct text DEFAULT NULL,
  p_qc_notes text DEFAULT NULL,
  p_nabl_report_no text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_b public.erp_production_batches;
  v_bom record;
  v_consume numeric;
  v_mat_cost numeric := 0;
  v_overhead_unit numeric := 0;
  v_overhead_total numeric := 0;
  v_unit_cogs numeric := 0;
  v_nsi_id bigint;
BEGIN
  PERFORM public._erp_require_staff();
  SELECT * INTO v_b FROM public.erp_production_batches WHERE id = p_batch_id FOR UPDATE;
  IF v_b.id IS NULL THEN RAISE EXCEPTION 'Batch not found'; END IF;
  IF v_b.status = 'released' THEN RAISE EXCEPTION 'Batch already released'; END IF;
  IF coalesce(p_actual_qty, 0) <= 0 THEN RAISE EXCEPTION 'Actual produced qty must be > 0'; END IF;

  -- Deduct BOM raw materials & packaging (if recipe defined)
  FOR v_bom IN
    SELECT bi.*, m.avg_unit_cost, m.current_stock, m.name AS material_name
    FROM public.erp_bom_items bi
    JOIN public.erp_materials m ON m.id = bi.material_id
    WHERE bi.product_id = v_b.product_id AND bi.variant_weight = v_b.variant_weight
  LOOP
    v_consume := (p_actual_qty + greatest(0, coalesce(p_wastage_qty, 0))) * v_bom.qty_per_unit * (1 + v_bom.wastage_pct / 100.0);
    UPDATE public.erp_materials SET
      current_stock = greatest(0, current_stock - v_consume),
      updated_at = now()
    WHERE id = v_bom.material_id;

    v_mat_cost := v_mat_cost + (v_consume * v_bom.avg_unit_cost);

    INSERT INTO public.erp_stock_movements (
      movement_type, entity_type, material_id, qty_delta, unit_cost, reference_type, reference_id, batch_no, reason, actor_email
    ) VALUES (
      'production_consume', 'material', v_bom.material_id, -round(v_consume, 3), v_bom.avg_unit_cost,
      'production_batch', v_b.id::text, v_b.batch_no, 'Consumed for batch ' || v_b.batch_no, public._erp_actor_email()
    );
  END LOOP;

  SELECT coalesce(overhead_cost_per_unit, 0) INTO v_overhead_unit FROM public.products WHERE id = v_b.product_id;
  v_overhead_total := v_overhead_unit * p_actual_qty;
  v_unit_cogs := round((v_mat_cost + v_overhead_total) / p_actual_qty, 2);

  -- Push QC-passed finished packs directly into existing public.new_stock_inventory
  INSERT INTO public.new_stock_inventory (
    product_id, variant_weight, quantity, batch_number, supplier, cost_per_unit, received_date, notes
  ) VALUES (
    v_b.product_id, v_b.variant_weight, p_actual_qty, v_b.batch_no, 'In-House Production',
    nullif(v_unit_cogs, 0), v_b.mfg_date, coalesce(nullif(p_qc_notes, ''), 'Released from ERP batch ' || v_b.batch_no)
  )
  RETURNING id INTO v_nsi_id;

  INSERT INTO public.erp_stock_movements (
    movement_type, entity_type, product_id, variant_weight, qty_delta, unit_cost, reference_type, reference_id, batch_no, reason, actor_email
  ) VALUES (
    'production_out', 'product', v_b.product_id, v_b.variant_weight, p_actual_qty, v_unit_cogs,
    'production_batch', v_b.id::text, v_b.batch_no, 'QC Passed & released to storefront stock', public._erp_actor_email()
  );

  UPDATE public.erp_production_batches SET
    actual_qty = p_actual_qty,
    wastage_qty = greatest(0, coalesce(p_wastage_qty, 0)),
    moisture_pct = coalesce(nullif(p_moisture_pct, ''), moisture_pct),
    nabl_report_no = coalesce(nullif(p_nabl_report_no, ''), nabl_report_no),
    qc_status = 'passed',
    qc_notes = nullif(p_qc_notes, ''),
    status = 'released',
    material_cost_total = round(v_mat_cost, 2),
    overhead_cost_total = round(v_overhead_total, 2),
    unit_cogs = v_unit_cogs,
    new_stock_entry_id = v_nsi_id,
    released_at = now(),
    updated_at = now()
  WHERE id = p_batch_id;

  RETURN jsonb_build_object(
    'batch_no', v_b.batch_no,
    'actual_qty', p_actual_qty,
    'unit_cogs', v_unit_cogs,
    'new_stock_entry_id', v_nsi_id
  );
END;
$$;

-- 11) Stock Adjustment / Wastage / Sample Audit RPC
CREATE OR REPLACE FUNCTION public.erp_log_adjustment(
  p_entity_type text,
  p_movement_type text,
  p_material_id bigint,
  p_product_id bigint,
  p_variant_weight text,
  p_qty_delta numeric,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_cost numeric := 0;
BEGIN
  PERFORM public._erp_require_staff();
  IF p_qty_delta = 0 THEN RAISE EXCEPTION 'Adjustment quantity cannot be zero'; END IF;

  IF p_entity_type = 'material' AND p_material_id IS NOT NULL THEN
    SELECT avg_unit_cost INTO v_cost FROM public.erp_materials WHERE id = p_material_id;
    UPDATE public.erp_materials SET
      current_stock = greatest(0, current_stock + p_qty_delta),
      updated_at = now()
    WHERE id = p_material_id;
  ELSIF p_entity_type = 'product' AND p_product_id IS NOT NULL THEN
    IF p_qty_delta > 0 THEN
      INSERT INTO public.new_stock_inventory (product_id, variant_weight, quantity, received_date, notes)
      VALUES (p_product_id, coalesce(nullif(p_variant_weight, ''), '100g'), p_qty_delta::int, CURRENT_DATE, coalesce(p_reason, 'ERP adjustment +'));
    ELSE
      INSERT INTO public.sold_items (product_id, variant_weight, quantity, sold_date, notes)
      VALUES (p_product_id, coalesce(nullif(p_variant_weight, ''), '100g'), abs(p_qty_delta)::int, CURRENT_DATE, coalesce(p_reason, 'ERP wastage/audit -'));
    END IF;
  END IF;

  INSERT INTO public.erp_stock_movements (
    movement_type, entity_type, material_id, product_id, variant_weight, qty_delta, unit_cost, reference_type, reason, actor_email
  ) VALUES (
    p_movement_type, p_entity_type, p_material_id, p_product_id, nullif(p_variant_weight, ''),
    p_qty_delta, v_cost, 'manual_adjustment', coalesce(nullif(p_reason, ''), p_movement_type), public._erp_actor_email()
  );

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 12) SKU Margins & Costing View RPC
CREATE OR REPLACE FUNCTION public.erp_sku_margins()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM public._erp_require_staff();
  RETURN coalesce((
    SELECT jsonb_agg(row_data ORDER BY row_data->>'product_name', row_data->>'variant_weight')
    FROM (
      SELECT jsonb_build_object(
        'product_id', p.id,
        'product_name', p.name,
        'category', p.category,
        'variant_weight', v->>'weight',
        'selling_price', coalesce(nullif(regexp_replace(coalesce(v->>'price', p.price, '0'), '[^0-9.]', '', 'g'), '')::numeric, 0),
        'gst_rate', coalesce(p.gst_rate, 5),
        'hsn_code', p.hsn_code,
        'bom_cogs', round(coalesce((
          SELECT sum(bi.qty_per_unit * (1 + bi.wastage_pct / 100.0) * m.avg_unit_cost)
          FROM public.erp_bom_items bi
          JOIN public.erp_materials m ON m.id = bi.material_id
          WHERE bi.product_id = p.id AND bi.variant_weight = v->>'weight'
        ), 0), 2),
        'overhead_cost', coalesce(p.overhead_cost_per_unit, 0),
        'total_cogs', round(coalesce((
          SELECT sum(bi.qty_per_unit * (1 + bi.wastage_pct / 100.0) * m.avg_unit_cost)
          FROM public.erp_bom_items bi
          JOIN public.erp_materials m ON m.id = bi.material_id
          WHERE bi.product_id = p.id AND bi.variant_weight = v->>'weight'
        ), 0) + coalesce(p.overhead_cost_per_unit, 0), 2),
        'available_stock', coalesce(inv.available_quantity, 0)
      ) AS row_data
      FROM public.products p
      LEFT JOIN public.inventory_summary inv ON inv.product_id = p.id,
           jsonb_array_elements(
             CASE WHEN jsonb_typeof(p.variants) = 'array' AND jsonb_array_length(p.variants) > 0
               THEN p.variants
               ELSE jsonb_build_array(jsonb_build_object('weight', '100g', 'price', p.price))
             END
           ) AS v
    ) s
  ), '[]'::jsonb);
END;
$$;

-- Grants for Firebase Third-Party Auth (access is strictly gated inside each RPC via _erp_require_staff())
GRANT EXECUTE ON FUNCTION
  public.erp_dashboard_summary(),
  public.erp_get_workspace(),
  public.erp_upsert_supplier(jsonb),
  public.erp_upsert_material(jsonb),
  public.erp_upsert_bom_item(bigint, text, bigint, numeric, numeric, text),
  public.erp_delete_bom_item(bigint),
  public.erp_create_po(bigint, date, numeric, text, jsonb),
  public.erp_receive_po(bigint, text),
  public.erp_create_batch(bigint, text, int, date, date, text, text),
  public.erp_release_batch(bigint, int, int, text, text, text),
  public.erp_log_adjustment(text, text, bigint, bigint, text, numeric, text),
  public.erp_sku_margins()
TO anon, authenticated;

COMMIT;
