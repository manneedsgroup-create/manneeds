BEGIN;

CREATE TABLE public.store_staff (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('admin', 'seller'))
);
ALTER TABLE public.store_staff ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_staff FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.store_staff_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT role FROM public.store_staff
  WHERE user_id = auth.uid()
    AND auth.jwt()->>'iss' = (SELECT regexp_replace(decrypted_secret, '/+$', '') || '/auth/v1'
      FROM vault.decrypted_secrets WHERE name = 'staff_supabase_url' LIMIT 1)
$$;

CREATE FUNCTION public.store_staff_stats() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT jsonb_build_object(
    'orders', count(*),
    'paid_revenue', coalesce(sum(total_amount) FILTER (WHERE payment_status = 'paid'), 0),
    'open_orders', count(*) FILTER (WHERE status IN ('confirmed', 'processing', 'shipped'))
  ) FROM public.orders WHERE created_at >= now() - interval '30 days'
    AND status IS DISTINCT FROM 'cancelled');
END;
$$;

CREATE FUNCTION public.store_staff_update_product(
  product_id bigint, base_price numeric, pack_prices jsonb,
  product_name text, product_description text, image_path text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  packs jsonb;
  pack jsonb;
  amount numeric;
BEGIN
  IF public.store_staff_role() IS NULL THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE = '42501';
  END IF;
  IF base_price IS NULL OR base_price::text !~ '^[0-9]{1,7}([.][0-9]{1,2})?$'
    OR base_price <= 0 OR coalesce(length(btrim(product_name)), 0) NOT BETWEEN 1 AND 150
    OR coalesce(length(product_description), 0) > 5000 OR product_description IS NULL
    OR jsonb_typeof(pack_prices) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Check product details and price';
  END IF;

  SELECT variants INTO packs FROM public.products WHERE id = product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product no longer exists'; END IF;
  IF jsonb_typeof(packs) IS DISTINCT FROM 'array' THEN packs := '[]'::jsonb; END IF;
  FOR pack IN SELECT value FROM jsonb_array_elements(packs) LOOP
    IF coalesce(pack_prices->>(pack->>'weight'), '') !~ '^[0-9]{1,7}([.][0-9]{1,2})?$' THEN
      RAISE EXCEPTION 'Enter a valid price for every current pack size';
    END IF;
    amount := (pack_prices->>(pack->>'weight'))::numeric;
    IF amount <= 0 THEN RAISE EXCEPTION 'Pack price must be positive'; END IF;
  END LOOP;

  IF image_path IS NOT NULL AND (
    image_path !~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}[.](jpeg|png|webp)$')
    OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'staff-product-images' AND name = image_path)
  ) THEN RAISE EXCEPTION 'Upload a product image first'; END IF;

  UPDATE public.products SET staff_edited = true, name = btrim(product_name), description = product_description,
    price = '₹' || base_price::text,
    variants = (SELECT coalesce(jsonb_agg(v || jsonb_build_object(
      'price', '₹' || (pack_prices->>(v->>'weight'))) ORDER BY ord), '[]'::jsonb)
      FROM jsonb_array_elements(packs) WITH ORDINALITY AS entries(v, ord)),
    staff_image_path = coalesce(image_path, staff_image_path)
  WHERE id = product_id;
END;
$$;

ALTER TABLE public.products ADD COLUMN staff_image_path text, ADD COLUMN staff_edited boolean NOT NULL DEFAULT false;

REVOKE ALL ON FUNCTION public.store_staff_role(),
  public.store_staff_stats(),
  public.store_staff_update_product(bigint, numeric, jsonb, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.store_staff_role(),
  public.store_staff_stats(),
  public.store_staff_update_product(bigint, numeric, jsonb, text, text, text) TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('staff-product-images', 'staff-product-images', true, 5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']);

CREATE POLICY "Staff upload product images" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'staff-product-images' AND public.store_staff_role() IS NOT NULL
  AND name ~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}[.](jpeg|png|webp)$')
);

COMMIT;
