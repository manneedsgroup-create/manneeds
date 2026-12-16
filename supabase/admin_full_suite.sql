-- Full Store Manager Suite RPCs for /admin
-- Safe for Firebase Third-Party Auth (uses public.store_staff_role() + grants to anon, authenticated).
-- Run this in Supabase SQL Editor.

BEGIN;

-- 1) Sales insights (7d / 30d / All-time + Top Selling Products + Low Stock Alerts)
CREATE OR REPLACE FUNCTION public.store_staff_sales_insights(p_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  cutoff timestamptz;
  summary jsonb;
  top_items jsonb;
  low_items jsonb;
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;

  cutoff := CASE WHEN coalesce(p_days, 0) > 0 THEN now() - make_interval(days => p_days) ELSE '-infinity'::timestamptz END;

  SELECT jsonb_build_object(
    'orders', count(*),
    'paid_revenue', coalesce(sum(total_amount) FILTER (WHERE payment_status = 'paid'), 0),
    'total_value', coalesce(sum(total_amount), 0),
    'open_orders', count(*) FILTER (WHERE status IN ('confirmed', 'processing', 'shipped', 'pending_payment', 'payment_review')),
    'delivered_orders', count(*) FILTER (WHERE status = 'delivered')
  )
  INTO summary
  FROM public.orders
  WHERE created_at >= cutoff
    AND status IS DISTINCT FROM 'cancelled';

  SELECT coalesce(jsonb_agg(t), '[]'::jsonb)
  INTO top_items
  FROM (
    SELECT
      coalesce(item->>'name', item->>'product_name', 'Product') AS name,
      sum(greatest(1, coalesce((item->>'quantity')::int, 1)))::int AS units,
      sum(
        greatest(1, coalesce((item->>'quantity')::int, 1)) *
        coalesce(nullif(regexp_replace(coalesce(item->>'price', '0'), '[^0-9.]', '', 'g'), '')::numeric, 0)
      )::numeric(12,2) AS revenue
    FROM public.orders o,
         jsonb_array_elements(CASE WHEN jsonb_typeof(o.items) = 'array' THEN o.items ELSE '[]'::jsonb END) AS item
    WHERE o.created_at >= cutoff
      AND o.status IS DISTINCT FROM 'cancelled'
    GROUP BY 1
    ORDER BY units DESC, revenue DESC
    LIMIT 8
  ) t;

  SELECT coalesce(jsonb_agg(l), '[]'::jsonb)
  INTO low_items
  FROM (
    SELECT product_id, product_name, available_quantity
    FROM public.inventory_summary
    WHERE available_quantity <= 15
    ORDER BY available_quantity ASC, product_id ASC
    LIMIT 12
  ) l;

  RETURN summary || jsonb_build_object('top_products', top_items, 'low_stock', low_items);
END;
$$;

-- 2) Orders list & status update
CREATE OR REPLACE FUNCTION public.store_staff_list_orders(p_limit integer DEFAULT 50, p_status text DEFAULT 'all')
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;

  RETURN (
    SELECT coalesce(jsonb_agg(row_to_json(r)), '[]'::jsonb)
    FROM (
      SELECT
        id, customer_name, customer_phone, customer_email,
        shipping_address, city, state, pincode,
        payment_method, payment_status, subtotal, discount_amount,
        discount_code, shipping_fee, total_amount, items, status, notes, created_at
      FROM public.orders
      WHERE p_status = 'all' OR status = p_status
      ORDER BY created_at DESC
      LIMIT greatest(1, least(coalesce(p_limit, 50), 200))
    ) r
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.store_staff_update_order(
  p_order_id uuid,
  p_status text,
  p_payment_status text,
  p_notes text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.orders SET
    status = coalesce(nullif(btrim(p_status), ''), status),
    payment_status = coalesce(nullif(btrim(p_payment_status), ''), payment_status),
    notes = coalesce(p_notes, notes)
  WHERE id = p_order_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
END;
$$;

-- 3) Product Lab Report & Nutrition Editor
CREATE OR REPLACE FUNCTION public.store_staff_save_lab_details(
  p_id bigint,
  p_lab_report jsonb DEFAULT NULL,
  p_nutrition_info jsonb DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.products SET
    lab_report = CASE WHEN p_lab_report IS NOT NULL THEN p_lab_report ELSE lab_report END,
    nutrition_info = CASE WHEN p_nutrition_info IS NOT NULL THEN p_nutrition_info ELSE nutrition_info END
  WHERE id = p_id;
END;
$$;

-- 4) Team & Staff Manager (Admin-only)
CREATE OR REPLACE FUNCTION public.store_staff_list_team()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  RETURN (
    SELECT coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    FROM (
      SELECT id, email, role, created_at
      FROM public.store_staff_accounts
      ORDER BY created_at ASC, id ASC
    ) t
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.store_staff_upsert_member(p_email text, p_role text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  clean_email text;
BEGIN
  IF public.store_staff_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  clean_email := lower(btrim(coalesce(p_email, '')));
  IF clean_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Enter a valid email address';
  END IF;
  IF p_role NOT IN ('admin', 'seller') THEN
    RAISE EXCEPTION 'Role must be admin or seller';
  END IF;

  INSERT INTO public.store_staff_accounts (email, role)
  VALUES (clean_email, p_role)
  ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role;
END;
$$;

CREATE OR REPLACE FUNCTION public.store_staff_remove_member(p_email text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  clean_email text;
BEGIN
  IF public.store_staff_role() IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;

  clean_email := lower(btrim(coalesce(p_email, '')));
  IF clean_email = lower(coalesce(auth.jwt()->>'email', '')) THEN
    RAISE EXCEPTION 'You cannot remove your own active admin account';
  END IF;

  DELETE FROM public.store_staff_accounts WHERE lower(email) = clean_email;
END;
$$;

-- 5) Reviews Moderation
CREATE OR REPLACE FUNCTION public.store_staff_list_reviews()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;

  RETURN (
    SELECT coalesce(jsonb_agg(row_to_json(r)), '[]'::jsonb)
    FROM (
      SELECT id, customer_name, city, product_name, rating, review_text, is_verified, is_published, created_at
      FROM public.reviews
      ORDER BY created_at DESC
      LIMIT 100
    ) r
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.store_staff_toggle_review(p_id uuid, p_published boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.reviews SET is_published = p_published WHERE id = p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.store_staff_delete_review(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.reviews WHERE id = p_id;
END;
$$;

-- 6) Reels Manager
CREATE OR REPLACE FUNCTION public.store_staff_list_reels()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;

  RETURN (
    SELECT coalesce(jsonb_agg(row_to_json(r)), '[]'::jsonb)
    FROM (
      SELECT id, title, platform, reel_url, product_name, is_published, sort_order, created_at
      FROM public.reels
      ORDER BY sort_order ASC, created_at DESC
    ) r
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.store_staff_add_reel(
  p_title text,
  p_platform text,
  p_reel_url text,
  p_product_name text DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  new_id uuid;
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;
  IF coalesce(length(btrim(p_title)), 0) = 0 OR coalesce(length(btrim(p_reel_url)), 0) = 0 THEN
    RAISE EXCEPTION 'Title and reel URL are required';
  END IF;
  INSERT INTO public.reels (title, platform, reel_url, product_name, is_published)
  VALUES (btrim(p_title), coalesce(nullif(p_platform, ''), 'instagram'), btrim(p_reel_url), nullif(btrim(coalesce(p_product_name, '')), ''), true)
  RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.store_staff_delete_reel(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.reels WHERE id = p_id;
END;
$$;

-- 7) Subscribers list (for CSV export)
CREATE OR REPLACE FUNCTION public.store_staff_list_subscribers()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;

  RETURN (
    SELECT coalesce(jsonb_agg(row_to_json(s)), '[]'::jsonb)
    FROM (
      SELECT email, coupon_code, created_at
      FROM public.subscribers
      ORDER BY created_at DESC
      LIMIT 500
    ) s
  );
END;
$$;

-- Grant execute to anon, authenticated (Firebase JWTs run under anon role in PostgREST)
REVOKE ALL ON FUNCTION
  public.store_staff_sales_insights(integer),
  public.store_staff_list_orders(integer, text),
  public.store_staff_update_order(uuid, text, text, text),
  public.store_staff_save_lab_details(bigint, jsonb, jsonb),
  public.store_staff_list_team(),
  public.store_staff_upsert_member(text, text),
  public.store_staff_remove_member(text),
  public.store_staff_list_reviews(),
  public.store_staff_toggle_review(uuid, boolean),
  public.store_staff_delete_review(uuid),
  public.store_staff_list_reels(),
  public.store_staff_add_reel(text, text, text, text),
  public.store_staff_delete_reel(uuid),
  public.store_staff_list_subscribers() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION
  public.store_staff_sales_insights(integer),
  public.store_staff_list_orders(integer, text),
  public.store_staff_update_order(uuid, text, text, text),
  public.store_staff_save_lab_details(bigint, jsonb, jsonb),
  public.store_staff_list_team(),
  public.store_staff_upsert_member(text, text),
  public.store_staff_remove_member(text),
  public.store_staff_list_reviews(),
  public.store_staff_toggle_review(uuid, boolean),
  public.store_staff_delete_review(uuid),
  public.store_staff_list_reels(),
  public.store_staff_add_reel(text, text, text, text),
  public.store_staff_delete_reel(uuid),
  public.store_staff_list_subscribers() TO anon, authenticated;

COMMIT;
