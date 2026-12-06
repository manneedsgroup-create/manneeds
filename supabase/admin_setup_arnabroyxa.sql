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

-- 2) Ensure products has staff columns
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS staff_image_path text,
  ADD COLUMN IF NOT EXISTS staff_edited boolean NOT NULL DEFAULT false;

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

REVOKE ALL ON FUNCTION public.store_staff_role(),
  public.store_staff_stats(),
  public.store_staff_detailed_stats(),
  public.store_staff_update_product_full(bigint, numeric, numeric, jsonb, text, text, text, text, text, integer, boolean, text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.store_staff_role(),
  public.store_staff_stats(),
  public.store_staff_detailed_stats(),
  public.store_staff_update_product_full(bigint, numeric, numeric, jsonb, text, text, text, text, text, integer, boolean, text) TO anon, authenticated;

-- 7) Ensure Storage bucket + upload policy for staff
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
