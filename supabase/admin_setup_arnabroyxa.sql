-- Standalone Admin & Seller Setup for MANNEEDS (supports both Firebase Auth & Supabase Auth)
-- Run this in Supabase SQL Editor to make arnabroyxa@gmail.com an admin and enable /admin RPCs + image uploads.

BEGIN;

-- 1) Unified staff table supporting Firebase UID, Supabase Auth UUID, and email
CREATE TABLE IF NOT EXISTS public.store_staff_accounts (
  id bigserial PRIMARY KEY,
  email text UNIQUE NOT NULL,
  firebase_uid text UNIQUE,
  supabase_user_id uuid UNIQUE,
  role text NOT NULL CHECK (role IN ('admin', 'seller')),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.store_staff_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_staff_accounts FROM PUBLIC, anon, authenticated;

-- Seed arnabroyxa@gmail.com & manneedsgroup@gmail.com as admin
INSERT INTO public.store_staff_accounts (email, firebase_uid, role)
VALUES
  ('arnabroyxa@gmail.com', 'lGNjz2bJCBTipk2cN9owe410fBA3', 'admin'),
  ('manneedsgroup@gmail.com', NULL, 'admin')
ON CONFLICT (email) DO UPDATE SET
  firebase_uid = coalesce(EXCLUDED.firebase_uid, public.store_staff_accounts.firebase_uid),
  role = 'admin';

-- 2) Ensure products has staff & gallery columns
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS staff_image_path text,
  ADD COLUMN IF NOT EXISTS staff_edited boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS images jsonb;

-- 3) Role lookup for both Firebase JWT (sub/email) and Supabase Auth (auth.uid/email)
CREATE OR REPLACE FUNCTION public.store_staff_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT role FROM public.store_staff_accounts
  WHERE (
    (coalesce(auth.jwt()->>'sub', '') <> '' AND (supabase_user_id::text = auth.jwt()->>'sub' OR firebase_uid = auth.jwt()->>'sub'))
    OR (coalesce(auth.jwt()->>'email', '') <> '' AND lower(email) = lower(auth.jwt()->>'email'))
  )
  LIMIT 1;
$$;

-- 4) Basic 30-day stats
CREATE OR REPLACE FUNCTION public.store_staff_stats() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'orders', count(*),
      'paid_revenue', coalesce(sum(total_amount) FILTER (WHERE payment_status = 'paid'), 0),
      'open_orders', count(*) FILTER (WHERE status IN ('confirmed', 'processing', 'shipped'))
    )
    FROM public.orders
    WHERE created_at >= now() - interval '30 days'
      AND status IS DISTINCT FROM 'cancelled'
  );
END;
$$;

-- 5) Detailed 30-day stats + recent orders
CREATE OR REPLACE FUNCTION public.store_staff_detailed_stats() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  summary jsonb;
  recent jsonb;
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'orders', count(*),
    'paid_revenue', coalesce(sum(total_amount) FILTER (WHERE payment_status = 'paid'), 0),
    'open_orders', count(*) FILTER (WHERE status IN ('confirmed', 'processing', 'shipped')),
    'delivered_orders', count(*) FILTER (WHERE status = 'delivered')
  )
  INTO summary
  FROM public.orders
  WHERE created_at >= now() - interval '30 days'
    AND status IS DISTINCT FROM 'cancelled';

  SELECT coalesce(jsonb_agg(row_to_json(r)), '[]'::jsonb)
  INTO recent
  FROM (
    SELECT id, order_number, customer_name, total_amount, payment_status, status, created_at
    FROM public.orders
    ORDER BY created_at DESC
    LIMIT 10
  ) r;

  RETURN summary || jsonb_build_object('recent_orders', recent);
END;
$$;

-- 6) Full product editor RPC
CREATE OR REPLACE FUNCTION public.store_staff_update_product_full(
  product_id bigint,
  base_price numeric,
  original_price_num numeric DEFAULT NULL,
  pack_prices jsonb DEFAULT '{}'::jsonb,
  product_name text DEFAULT NULL,
  product_description text DEFAULT NULL,
  product_category text DEFAULT NULL,
  product_flavour text DEFAULT NULL,
  product_badge text DEFAULT NULL,
  product_stock integer DEFAULT NULL,
  product_in_stock boolean DEFAULT NULL,
  image_path text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  packs jsonb;
  pack jsonb;
  amount numeric;
  disc_text text;
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;

  IF base_price IS NULL OR base_price <= 0
    OR coalesce(length(btrim(product_name)), 0) NOT BETWEEN 1 AND 150
    OR coalesce(length(product_description), 0) > 5000
    OR product_description IS NULL THEN
    RAISE EXCEPTION 'Check product details and price';
  END IF;

  SELECT variants INTO packs FROM public.products WHERE id = product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product no longer exists'; END IF;
  IF jsonb_typeof(packs) IS DISTINCT FROM 'array' THEN packs := '[]'::jsonb; END IF;

  IF jsonb_typeof(pack_prices) = 'object' THEN
    FOR pack IN SELECT value FROM jsonb_array_elements(packs) LOOP
      IF coalesce(pack_prices->>(pack->>'weight'), '') !~ '^[0-9]{1,7}([.][0-9]{1,2})?$' THEN
        RAISE EXCEPTION 'Enter a valid price for every current pack size';
      END IF;
      amount := (pack_prices->>(pack->>'weight'))::numeric;
      IF amount <= 0 THEN RAISE EXCEPTION 'Pack price must be positive'; END IF;
    END LOOP;
  END IF;

  IF image_path IS NOT NULL AND (
    NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'staff-product-images' AND name = image_path)
  ) THEN
    RAISE EXCEPTION 'Upload a product image first';
  END IF;

  IF original_price_num IS NOT NULL AND original_price_num > base_price THEN
    disc_text := floor(100 * (original_price_num - base_price) / original_price_num)::text || '% OFF';
  ELSE
    disc_text := NULL;
  END IF;

  UPDATE public.products SET
    staff_edited = true,
    name = btrim(product_name),
    description = product_description,
    category = coalesce(nullif(btrim(product_category), ''), category),
    flavour = coalesce(btrim(product_flavour), flavour),
    badge = coalesce(btrim(product_badge), badge),
    price = '₹' || base_price::text,
    original_price = CASE WHEN original_price_num IS NOT NULL AND original_price_num > 0 THEN '₹' || original_price_num::text ELSE original_price END,
    discount = coalesce(disc_text, discount),
    stock_quantity = coalesce(product_stock, stock_quantity),
    in_stock = coalesce(product_in_stock, in_stock),
    variants = CASE
      WHEN jsonb_typeof(pack_prices) = 'object' THEN (
        SELECT coalesce(jsonb_agg(v || jsonb_build_object(
          'price', '₹' || (pack_prices->>(v->>'weight'))
        ) ORDER BY ord), '[]'::jsonb)
        FROM jsonb_array_elements(packs) WITH ORDINALITY AS entries(v, ord)
      )
      ELSE variants
    END,
    staff_image_path = coalesce(image_path, staff_image_path)
  WHERE id = product_id;
END;
$$;

-- 7) Unified Create / Update / Delete Product RPCs (full variants, MRP, stock, category, ingredients, image clear)
CREATE OR REPLACE FUNCTION public.store_staff_save_product(
  p_id bigint DEFAULT NULL,
  p_name text DEFAULT NULL,
  p_category text DEFAULT NULL,
  p_flavour text DEFAULT NULL,
  p_badge text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_ingredients text DEFAULT NULL,
  p_variants jsonb DEFAULT '[]'::jsonb,
  p_in_stock boolean DEFAULT true,
  p_image_path text DEFAULT NULL,
  p_clear_image boolean DEFAULT false,
  p_images jsonb DEFAULT NULL
) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  first_var jsonb;
  base_p numeric;
  orig_p numeric;
  total_stk integer;
  disc_text text;
  saved_id bigint;
  first_img text;
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;

  IF coalesce(length(btrim(p_name)), 0) NOT BETWEEN 1 AND 150 THEN
    RAISE EXCEPTION 'Product name is required (1-150 chars)';
  END IF;
  IF jsonb_typeof(p_variants) IS DISTINCT FROM 'array' OR jsonb_array_length(p_variants) = 0 THEN
    RAISE EXCEPTION 'Add at least one pack size with a valid price';
  END IF;

  IF p_image_path IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM storage.objects WHERE bucket_id = 'staff-product-images' AND name = p_image_path
  ) THEN
    RAISE EXCEPTION 'Uploaded image was not found in storage';
  END IF;

  first_var := p_variants->0;
  base_p := regexp_replace(coalesce(first_var->>'price', '0'), '[^0-9.]', '', 'g')::numeric;
  orig_p := nullif(regexp_replace(coalesce(first_var->>'originalPrice', ''), '[^0-9.]', '', 'g'), '')::numeric;
  IF base_p IS NULL OR base_p <= 0 THEN
    RAISE EXCEPTION 'First pack size must have a positive selling price';
  END IF;

  SELECT coalesce(sum(greatest(0, coalesce((v->>'stock')::int, 0))), 0)
  INTO total_stk
  FROM jsonb_array_elements(p_variants) AS v;

  IF orig_p IS NOT NULL AND orig_p > base_p THEN
    disc_text := floor(100 * (orig_p - base_p) / orig_p)::text || '% OFF';
  ELSE
    disc_text := NULL;
  END IF;

  IF p_images IS NOT NULL AND jsonb_typeof(p_images) = 'array' AND jsonb_array_length(p_images) > 0 THEN
    first_img := p_images->>0;
  ELSE
    first_img := NULL;
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.products (
      name, category, flavour, badge, description, ingredients,
      price, original_price, discount, stock_quantity, in_stock,
      variants, staff_image_path, images, image_url, staff_edited
    ) VALUES (
      btrim(p_name),
      coalesce(nullif(btrim(p_category), ''), 'Healthy Snacks'),
      coalesce(btrim(p_flavour), ''),
      coalesce(btrim(p_badge), ''),
      coalesce(p_description, ''),
      nullif(btrim(coalesce(p_ingredients, '')), ''),
      '₹' || base_p::text,
      CASE WHEN orig_p IS NOT NULL AND orig_p > 0 THEN '₹' || orig_p::text ELSE NULL END,
      disc_text,
      total_stk,
      coalesce(p_in_stock, true) AND total_stk > 0,
      p_variants,
      p_image_path,
      p_images,
      first_img,
      true
    )
    RETURNING id INTO saved_id;
  ELSE
    UPDATE public.products SET
      staff_edited = true,
      name = btrim(p_name),
      category = coalesce(nullif(btrim(p_category), ''), category),
      flavour = coalesce(btrim(p_flavour), ''),
      badge = coalesce(btrim(p_badge), ''),
      description = coalesce(p_description, ''),
      ingredients = coalesce(nullif(btrim(coalesce(p_ingredients, '')), ''), ingredients),
      price = '₹' || base_p::text,
      original_price = CASE WHEN orig_p IS NOT NULL AND orig_p > 0 THEN '₹' || orig_p::text ELSE NULL END,
      discount = disc_text,
      stock_quantity = total_stk,
      in_stock = coalesce(p_in_stock, true) AND total_stk > 0,
      variants = p_variants,
      images = coalesce(p_images, images),
      image_url = CASE WHEN p_images IS NOT NULL THEN first_img ELSE image_url END,
      staff_image_path = CASE WHEN p_clear_image OR p_images IS NOT NULL THEN NULL ELSE coalesce(p_image_path, staff_image_path) END
    WHERE id = p_id
    RETURNING id INTO saved_id;

    IF saved_id IS NULL THEN
      RAISE EXCEPTION 'Product not found';
    END IF;
  END IF;

  RETURN saved_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.store_staff_delete_product(p_id bigint) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.products WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION public.store_staff_role(),
  public.store_staff_stats(),
  public.store_staff_detailed_stats(),
  public.store_staff_update_product_full(bigint, numeric, numeric, jsonb, text, text, text, text, text, integer, boolean, text),
  public.store_staff_save_product(bigint, text, text, text, text, text, text, jsonb, boolean, text, boolean, jsonb),
  public.store_staff_delete_product(bigint) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.store_staff_role(),
  public.store_staff_stats(),
  public.store_staff_detailed_stats(),
  public.store_staff_update_product_full(bigint, numeric, numeric, jsonb, text, text, text, text, text, integer, boolean, text),
  public.store_staff_save_product(bigint, text, text, text, text, text, text, jsonb, boolean, text, boolean, jsonb),
  public.store_staff_delete_product(bigint) TO anon, authenticated;

-- 8) Inventory dashboard RPC & staff access for /inventory
CREATE OR REPLACE FUNCTION public.inventory_dashboard()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Inventory access is restricted to staff.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'summary', (SELECT coalesce(jsonb_agg(s ORDER BY product_id), '[]'::jsonb) FROM public.inventory_summary s),
    'variants', '[]'::jsonb,
    'opening', (SELECT coalesce(jsonb_agg(s ORDER BY id DESC), '[]'::jsonb) FROM public.stock_items s),
    'restocks', (SELECT coalesce(jsonb_agg(s ORDER BY id DESC), '[]'::jsonb) FROM public.new_stock_inventory s),
    'sales', (SELECT coalesce(jsonb_agg(s ORDER BY id DESC), '[]'::jsonb) FROM public.sold_items s)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.inventory_dashboard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.inventory_dashboard() TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON public.stock_items TO anon, authenticated;
GRANT SELECT, INSERT ON public.new_stock_inventory, public.sold_items TO anon, authenticated;
GRANT USAGE ON SEQUENCE public.stock_items_id_seq, public.new_stock_inventory_id_seq, public.sold_items_id_seq TO anon, authenticated;

-- 9) Ensure Storage bucket + upload policy for staff
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('staff-product-images', 'staff-product-images', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Staff upload product images" ON storage.objects;
CREATE POLICY "Staff upload product images" ON storage.objects FOR INSERT TO anon, authenticated
WITH CHECK (
  bucket_id = 'staff-product-images' AND public.store_staff_role() IS NOT NULL
);

DROP POLICY IF EXISTS "Staff update product images" ON storage.objects;
CREATE POLICY "Staff update product images" ON storage.objects FOR UPDATE TO anon, authenticated
USING (bucket_id = 'staff-product-images' AND public.store_staff_role() IS NOT NULL)
WITH CHECK (bucket_id = 'staff-product-images' AND public.store_staff_role() IS NOT NULL);

DROP POLICY IF EXISTS "Public read staff product images" ON storage.objects;
CREATE POLICY "Public read staff product images" ON storage.objects FOR SELECT TO anon, authenticated
USING (bucket_id = 'staff-product-images');

COMMIT;
