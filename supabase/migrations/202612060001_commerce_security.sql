BEGIN;

-- Run after the legacy schema and its additive scripts have been installed.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS firebase_uid text,
  ADD COLUMN IF NOT EXISTS checkout_key uuid UNIQUE,
  ADD COLUMN IF NOT EXISTS checkout_fingerprint text,
  ADD COLUMN IF NOT EXISTS checkout_issuer text,
  ADD COLUMN IF NOT EXISTS gateway_order_id text UNIQUE,
  ADD COLUMN IF NOT EXISTS reservation_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS membership_plan text;

CREATE INDEX IF NOT EXISTS orders_firebase_history ON public.orders (firebase_uid, created_at DESC) WHERE firebase_uid IS NOT NULL;
CREATE INDEX IF NOT EXISTS orders_checkout_reservations ON public.orders (reservation_expires_at) WHERE status = 'pending_payment';

CREATE TABLE IF NOT EXISTS public.harvest_memberships (
  issuer text NOT NULL,
  subject text NOT NULL,
  tier text NOT NULL,
  expires_at timestamptz NOT NULL,
  order_id uuid NOT NULL REFERENCES public.orders(id),
  PRIMARY KEY (issuer, subject)
);

CREATE TABLE IF NOT EXISTS public.checkout_rate_limits (
  action text NOT NULL,
  client_hash text NOT NULL,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL,
  PRIMARY KEY (action, client_hash)
);

ALTER TABLE public.checkout_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.checkout_rate_limits FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.allow_checkout_request(p_action text, p_client_hash text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  current_count integer;
  request_limit integer := CASE p_action WHEN 'create' THEN 12 WHEN 'verify' THEN 60 END;
BEGIN
  IF request_limit IS NULL THEN RETURN false; END IF;
  INSERT INTO public.checkout_rate_limits AS r (action, client_hash, window_start, request_count)
  VALUES (p_action, p_client_hash, now(), 1)
  ON CONFLICT (action, client_hash) DO UPDATE SET
    request_count = CASE WHEN r.window_start > now() - interval '1 minute'
      THEN least(r.request_count + 1, request_limit + 1) ELSE 1 END,
    window_start = CASE WHEN r.window_start > now() - interval '1 minute' THEN r.window_start ELSE now() END
  RETURNING request_count INTO current_count;
  RETURN current_count <= request_limit;
END;
$$;
REVOKE ALL ON FUNCTION public.allow_checkout_request(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.allow_checkout_request(text, text) TO service_role;

CREATE TABLE IF NOT EXISTS public.inventory_staff (
  issuer text NOT NULL,
  subject text NOT NULL,
  PRIMARY KEY (issuer, subject)
);

ALTER TABLE public.harvest_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_staff ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.harvest_memberships, public.inventory_staff FROM PUBLIC, anon, authenticated;
GRANT SELECT (tier, expires_at) ON public.harvest_memberships TO authenticated;

CREATE POLICY "Read own Harvest Club membership" ON public.harvest_memberships
  FOR SELECT TO authenticated USING (
    issuer = auth.jwt()->>'iss' AND subject = auth.jwt()->>'sub'
  );

CREATE FUNCTION public.is_inventory_staff()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.inventory_staff
    WHERE issuer = auth.jwt()->>'iss' AND subject = auth.jwt()->>'sub'
  );
$$;
REVOKE ALL ON FUNCTION public.is_inventory_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_inventory_staff() TO authenticated;

CREATE FUNCTION public.checkout_identity()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT jsonb_build_object('issuer', auth.jwt()->>'iss', 'subject', auth.jwt()->>'sub');
$$;
REVOKE ALL ON FUNCTION public.checkout_identity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.checkout_identity() TO authenticated;

-- Revoke legacy table grants as well as RLS policies. RLS does not cover TRUNCATE.
REVOKE ALL ON public.orders, public.customers, public.customer_profiles, public.products,
  public.subscribers, public.quiz_leads, public.reviews, public.reels, public.stock_items,
  public.new_stock_inventory, public.sold_items, public.inventory_summary,
  public.inventory_variant_summary FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.products_id_seq, public.stock_items_id_seq,
  public.new_stock_inventory_id_seq, public.sold_items_id_seq FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE SELECT, UPDATE ON SEQUENCES FROM anon, authenticated;

GRANT SELECT ON public.products, public.reels TO anon, authenticated;
GRANT INSERT (email, coupon_code) ON public.subscribers TO anon, authenticated;
GRANT SELECT (id, customer_name, city, product_name, rating, review_text, source, is_verified, is_published, created_at)
  ON public.reviews TO anon, authenticated;
GRANT SELECT (id, user_id, firebase_uid, customer_name, customer_phone, customer_email,
  shipping_address, city, state, pincode, payment_method, payment_status, subtotal, discount_amount,
  discount_code, shipping_fee, total_amount, items, status, created_at) ON public.orders TO authenticated;
GRANT SELECT ON public.customers TO authenticated;
GRANT INSERT (id, full_name, phone, shipping_address, city, state, pincode, updated_at),
      UPDATE (id, full_name, phone, shipping_address, city, state, pincode, updated_at)
  ON public.customers TO authenticated;
GRANT SELECT (firebase_uid, email, phone, full_name, avatar_url, provider, shipping_address, city, state,
  pincode, alt_phone, landmark, address_type, dietary_pref, whatsapp_opt_in, gstin, updated_at),
      INSERT (firebase_uid, email, phone, full_name, avatar_url, provider, shipping_address, city, state,
  pincode, alt_phone, landmark, address_type, dietary_pref, whatsapp_opt_in, gstin, updated_at),
      UPDATE (firebase_uid, email, phone, full_name, avatar_url, provider, shipping_address, city, state,
  pincode, alt_phone, landmark, address_type, dietary_pref, whatsapp_opt_in, gstin, updated_at)
  ON public.customer_profiles TO authenticated;

DROP POLICY IF EXISTS "Allow public insert on orders" ON public.orders;
DROP POLICY IF EXISTS "Allow public select on orders" ON public.orders;
CREATE POLICY "Read own orders" ON public.orders FOR SELECT TO authenticated USING (
  user_id::text = auth.jwt()->>'sub' AND auth.jwt()->>'iss' NOT LIKE 'https://securetoken.google.com/%'
  OR firebase_uid = auth.jwt()->>'sub' AND auth.jwt()->>'iss' LIKE 'https://securetoken.google.com/%'
  OR (checkout_key IS NULL AND user_id IS NULL AND firebase_uid IS NULL
      AND auth.jwt()->>'iss' LIKE 'https://securetoken.google.com/%'
      AND ((auth.jwt()->>'email_verified' = 'true' AND lower(customer_email) = lower(auth.jwt()->>'email'))
        OR (auth.jwt()->>'phone_number' LIKE '+91%' AND customer_phone = substring(auth.jwt()->>'phone_number' FROM 4))))
);

DROP POLICY IF EXISTS "Users can view own customer profile" ON public.customers;
DROP POLICY IF EXISTS "Users can insert own customer profile" ON public.customers;
DROP POLICY IF EXISTS "Users can update own customer profile" ON public.customers;
CREATE POLICY "Manage own Supabase profile" ON public.customers FOR ALL TO authenticated
  USING (id::text = auth.jwt()->>'sub' AND auth.jwt()->>'iss' NOT LIKE 'https://securetoken.google.com/%')
  WITH CHECK (id::text = auth.jwt()->>'sub' AND auth.jwt()->>'iss' NOT LIKE 'https://securetoken.google.com/%');

DROP POLICY IF EXISTS "Allow public read customer_profiles" ON public.customer_profiles;
DROP POLICY IF EXISTS "Allow public insert customer_profiles" ON public.customer_profiles;
DROP POLICY IF EXISTS "Allow public update customer_profiles" ON public.customer_profiles;
CREATE POLICY "Manage own Firebase profile" ON public.customer_profiles FOR ALL TO authenticated
  USING (firebase_uid = auth.jwt()->>'sub' AND auth.jwt()->>'iss' LIKE 'https://securetoken.google.com/%')
  WITH CHECK (firebase_uid = auth.jwt()->>'sub' AND auth.jwt()->>'iss' LIKE 'https://securetoken.google.com/%');

DROP POLICY IF EXISTS "Allow public insert on subscribers" ON public.subscribers;
CREATE POLICY "Subscribe with valid email" ON public.subscribers FOR INSERT TO anon, authenticated
  WITH CHECK (length(email) <= 254 AND email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' AND coupon_code = 'MANNEEDS15');

DROP POLICY IF EXISTS "Allow public read on stock_items" ON public.stock_items;
DROP POLICY IF EXISTS "Allow public write on stock_items" ON public.stock_items;
DROP POLICY IF EXISTS "Allow public read on new_stock_inventory" ON public.new_stock_inventory;
DROP POLICY IF EXISTS "Allow public write on new_stock_inventory" ON public.new_stock_inventory;
DROP POLICY IF EXISTS "Allow public read on sold_items" ON public.sold_items;
DROP POLICY IF EXISTS "Allow public write on sold_items" ON public.sold_items;

CREATE POLICY "Staff manage opening stock" ON public.stock_items FOR ALL TO authenticated
  USING ((SELECT public.is_inventory_staff())) WITH CHECK ((SELECT public.is_inventory_staff()));
CREATE POLICY "Staff manage restocks" ON public.new_stock_inventory FOR ALL TO authenticated
  USING ((SELECT public.is_inventory_staff())) WITH CHECK ((SELECT public.is_inventory_staff()));
CREATE POLICY "Staff manage sales" ON public.sold_items FOR ALL TO authenticated
  USING ((SELECT public.is_inventory_staff())) WITH CHECK ((SELECT public.is_inventory_staff()));

GRANT SELECT, INSERT, UPDATE ON public.stock_items TO authenticated;
GRANT SELECT, INSERT ON public.new_stock_inventory, public.sold_items TO authenticated;
GRANT USAGE ON SEQUENCE public.stock_items_id_seq, public.new_stock_inventory_id_seq, public.sold_items_id_seq TO authenticated;
ALTER VIEW public.inventory_summary SET (security_invoker = true);
ALTER VIEW public.inventory_variant_summary SET (security_invoker = true);
-- Aggregate views are served only through the staff-gated function below.
CREATE FUNCTION public.inventory_dashboard()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_inventory_staff() THEN
    RAISE EXCEPTION 'Inventory access is restricted to staff.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'summary', (SELECT coalesce(jsonb_agg(s ORDER BY product_id), '[]') FROM public.inventory_summary s),
    'variants', (SELECT coalesce(jsonb_agg(v ORDER BY product_id, variant_weight), '[]') FROM public.inventory_variant_summary v),
    'opening', (SELECT coalesce(jsonb_agg(s ORDER BY id DESC), '[]') FROM public.stock_items s),
    'restocks', (SELECT coalesce(jsonb_agg(s ORDER BY id DESC), '[]') FROM public.new_stock_inventory s),
    'sales', (SELECT coalesce(jsonb_agg(s ORDER BY id DESC), '[]') FROM public.sold_items s)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.inventory_dashboard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.inventory_dashboard() TO authenticated;

-- Serialize inventory changes with checkout, then update the public product cache.
CREATE FUNCTION public.lock_inventory_product()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM id FROM public.products WHERE id = OLD.product_id FOR UPDATE;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.product_id <> NEW.product_id THEN
    RAISE EXCEPTION 'An inventory entry cannot change products.';
  END IF;
  PERFORM id FROM public.products WHERE id = NEW.product_id FOR UPDATE;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.lock_inventory_product() FROM PUBLIC;
CREATE TRIGGER lock_opening_stock BEFORE INSERT OR UPDATE OR DELETE ON public.stock_items
  FOR EACH ROW EXECUTE FUNCTION public.lock_inventory_product();
CREATE TRIGGER lock_restock BEFORE INSERT OR UPDATE OR DELETE ON public.new_stock_inventory
  FOR EACH ROW EXECUTE FUNCTION public.lock_inventory_product();
CREATE TRIGGER lock_sale BEFORE INSERT OR UPDATE OR DELETE ON public.sold_items
  FOR EACH ROW EXECUTE FUNCTION public.lock_inventory_product();
ALTER FUNCTION public.fn_sync_product_inventory_quantity() SECURITY DEFINER SET search_path = '';
REVOKE ALL ON FUNCTION public.fn_sync_product_inventory_quantity() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Allow public insert reviews" ON public.reviews;
DROP POLICY IF EXISTS "Allow public read published reviews" ON public.reviews;
DROP TRIGGER IF EXISTS trg_sync_product_rating ON public.reviews;
-- Historic submissions were publicly writable. Keep the records for reconciliation.
UPDATE public.reviews SET is_verified = false WHERE is_verified;
CREATE POLICY "Read verified published reviews" ON public.reviews FOR SELECT TO anon, authenticated
  USING (is_published AND is_verified);
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS firebase_uid text;

CREATE OR REPLACE FUNCTION public.sync_product_rating_from_reviews()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  product_names text[];
  product_key text;
BEGIN
  product_names := CASE TG_OP
    WHEN 'INSERT' THEN ARRAY[NEW.product_name]
    WHEN 'DELETE' THEN ARRAY[OLD.product_name]
    ELSE ARRAY[OLD.product_name, NEW.product_name]
  END;
  FOR product_key IN
    SELECT DISTINCT lower(regexp_replace(trim(name), '^manneeds\s+', '', 'i')) FROM unnest(product_names) AS n(name)
    ORDER BY 1
  LOOP
    PERFORM id FROM public.products
      WHERE lower(regexp_replace(trim(name), '^manneeds\s+', '', 'i')) = product_key
      ORDER BY id FOR UPDATE;
    UPDATE public.products p SET rating = r.average, reviews = r.count::text
    FROM (
      SELECT coalesce(round(avg(rating), 1), 0) AS average, count(*) AS count
      FROM public.reviews
      WHERE is_published AND is_verified
        AND lower(regexp_replace(trim(product_name), '^manneeds\s+', '', 'i')) = product_key
    ) r
    WHERE lower(regexp_replace(trim(p.name), '^manneeds\s+', '', 'i')) = product_key;
  END LOOP;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_product_rating_from_reviews() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_sync_product_rating ON public.reviews;
CREATE TRIGGER trg_sync_product_rating AFTER INSERT OR UPDATE OR DELETE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.sync_product_rating_from_reviews();
UPDATE public.products SET rating = 0, reviews = '0';

CREATE FUNCTION public.submit_delivered_review(p_order_id uuid, p_product_name text, p_rating integer,
  p_review_text text, p_customer_name text, p_city text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  order_row public.orders%ROWTYPE;
  identity jsonb := auth.jwt();
  firebase boolean := identity->>'iss' LIKE 'https://securetoken.google.com/%';
  product_key text := lower(regexp_replace(trim(p_product_name), '^manneeds\s+', '', 'i'));
  purchased_name text;
BEGIN
  SELECT * INTO order_row FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR order_row.status IS DISTINCT FROM 'delivered' OR NOT coalesce(
    (NOT firebase AND order_row.user_id::text = identity->>'sub')
    OR (firebase AND order_row.firebase_uid = identity->>'sub')
    OR (firebase AND order_row.checkout_key IS NULL AND order_row.user_id IS NULL AND order_row.firebase_uid IS NULL
      AND ((identity->>'email_verified' = 'true' AND lower(order_row.customer_email) = lower(identity->>'email'))
        OR (identity->>'phone_number' LIKE '+91%' AND order_row.customer_phone = substring(identity->>'phone_number' FROM 4)))),
    false
  ) THEN
    RAISE EXCEPTION 'Sign in with the account for this delivered order to review it.' USING ERRCODE = '42501';
  END IF;
  SELECT item->>'name' INTO purchased_name FROM jsonb_array_elements(order_row.items) AS li(item)
    WHERE lower(regexp_replace(trim(item->>'name'), '^manneeds\s+', '', 'i')) = product_key
      AND jsonb_typeof(item->'id') IN ('number', 'string')
      AND item->>'id' ~ '^[0-9]+$' LIMIT 1;
  IF purchased_name IS NULL OR p_rating IS NULL OR p_rating NOT BETWEEN 1 AND 5
      OR coalesce(length(trim(p_review_text)), 0) NOT BETWEEN 1 AND 2000
      OR coalesce(length(trim(p_customer_name)), 0) NOT BETWEEN 1 AND 100
      OR coalesce(length(trim(p_city)), 0) > 100 THEN
    RAISE EXCEPTION 'Choose a purchased product and enter a valid review.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.reviews WHERE order_id = p_order_id::text AND is_verified
    AND lower(regexp_replace(trim(product_name), '^manneeds\s+', '', 'i')) = product_key) THEN
    RAISE EXCEPTION 'You have already reviewed this product for this order.' USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.reviews (order_id, user_id, firebase_uid, customer_name, city, product_name,
    rating, review_text, source, is_verified, is_published)
  VALUES (p_order_id::text, order_row.user_id, CASE WHEN firebase THEN identity->>'sub' END,
    trim(p_customer_name), nullif(trim(p_city), ''), purchased_name, p_rating, trim(p_review_text), 'link', true, true);
END;
$$;
REVOKE ALL ON FUNCTION public.submit_delivered_review(uuid, text, integer, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_delivered_review(uuid, text, integer, text, text, text) TO authenticated;

-- Checkout calls these helpers after taking product row locks in ID order.
CREATE FUNCTION public.checkout_stock(p_product_ids bigint[], p_exclude uuid)
RETURNS TABLE (id bigint, weight text, pack_available bigint, product_available bigint)
LANGUAGE sql STABLE SET search_path = ''
AS $$
  WITH reserved AS (
    SELECT (item->>'id')::bigint AS id, item->>'weight' AS weight,
      sum((item->>'quantity')::integer) AS quantity
    FROM public.orders o CROSS JOIN LATERAL jsonb_array_elements(o.items) AS lines(item)
    WHERE o.status = 'pending_payment' AND o.reservation_expires_at > now()
      AND o.id IS DISTINCT FROM p_exclude AND item->>'id' ~ '^[0-9]+$'
      AND (p_product_ids IS NULL OR (item->>'id')::bigint = ANY(p_product_ids))
    GROUP BY 1, 2
  ), packs AS (
    SELECT p.id, btrim(v->>'weight') AS weight,
      CASE WHEN v->>'stock' ~ '^[0-9]{1,9}$' THEN (v->>'stock')::integer END AS seed_stock,
      CASE WHEN p.in_stock IS FALSE THEN 0 ELSE greatest(0,
        s.available_quantity - coalesce((SELECT sum(r.quantity) FROM reserved r WHERE r.id = p.id), 0))::bigint
      END AS available
    FROM public.products p JOIN public.inventory_summary s ON s.product_id = p.id
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(p.variants) = 'array' AND p.variants <> '[]'::jsonb
        THEN p.variants ELSE '[{"weight":"100g"}]'::jsonb END
    ) AS variants(v)
    WHERE p_product_ids IS NULL OR p.id = ANY(p_product_ids)
  )
  SELECT p.id, p.weight, greatest(0, least(p.available,
    coalesce(
      coalesce(opening.quantity, p.seed_stock) + coalesce(v.new_stock, 0) - coalesce(v.sold_stock, 0)
        - coalesce(r.quantity, 0),
      p.available
    ))), p.available
  FROM packs p
  LEFT JOIN public.stock_items opening ON opening.product_id = p.id AND opening.variant_weight = p.weight
  LEFT JOIN public.inventory_variant_summary v ON v.product_id = p.id AND v.variant_weight = p.weight
  LEFT JOIN reserved r ON r.id = p.id AND r.weight = p.weight;
$$;
REVOKE ALL ON FUNCTION public.checkout_stock(bigint[], uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.catalog_stock()
RETURNS TABLE (id bigint, weight text, pack_available bigint, product_available bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT * FROM public.checkout_stock(NULL, NULL);
$$;
REVOKE ALL ON FUNCTION public.catalog_stock() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalog_stock() TO anon, authenticated;

CREATE FUNCTION public.checkout_has_stock(p_items jsonb, p_exclude uuid)
RETURNS boolean
LANGUAGE sql STABLE SET search_path = ''
AS $$
  WITH wanted AS (
    SELECT (item->>'id')::bigint AS id, item->>'weight' AS weight, (item->>'quantity')::integer AS quantity
    FROM jsonb_array_elements(p_items) AS lines(item)
    WHERE item->>'id' ~ '^[0-9]+$'
  ), availability AS (
    SELECT * FROM public.checkout_stock(ARRAY(SELECT DISTINCT id FROM wanted), p_exclude)
  )
  SELECT NOT EXISTS (
    SELECT 1 FROM (SELECT id, sum(quantity) AS quantity FROM wanted GROUP BY id) w
    LEFT JOIN (SELECT DISTINCT id, product_available FROM availability) stock ON stock.id = w.id
    WHERE coalesce(stock.product_available, 0) < w.quantity
  ) AND NOT EXISTS (
    SELECT 1 FROM wanted w LEFT JOIN availability stock ON stock.id = w.id AND stock.weight = w.weight
    WHERE coalesce(stock.pack_available, 0) < w.quantity
  );
$$;
REVOKE ALL ON FUNCTION public.checkout_has_stock(jsonb, uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.finish_checkout(p_order_id uuid, p_gateway_amount numeric DEFAULT NULL)
RETURNS public.orders
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  o public.orders%ROWTYPE;
  membership_days integer;
  membership_subject text;
  membership_issuer text;
BEGIN
  SELECT * INTO STRICT o FROM public.orders WHERE id = p_order_id AND checkout_key IS NOT NULL FOR UPDATE;
  IF o.payment_method = 'online_upi' THEN
    IF p_gateway_amount IS DISTINCT FROM o.total_amount THEN
      RAISE EXCEPTION 'The verified payment amount does not match the order.';
    END IF;
  ELSIF o.payment_method IS DISTINCT FROM 'cod' OR p_gateway_amount IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected payment method.';
  END IF;
  IF o.status <> 'pending_payment' THEN RETURN o; END IF;

  PERFORM id FROM public.products
    WHERE id IN (SELECT (item->>'id')::bigint FROM jsonb_array_elements(o.items) AS lines(item)
      WHERE item->>'id' ~ '^[0-9]+$')
    ORDER BY id FOR UPDATE;
  IF NOT public.checkout_has_stock(o.items, o.id) THEN
    IF o.payment_method = 'cod' THEN
      RAISE EXCEPTION 'One or more items are no longer available.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.orders SET status = 'payment_review', payment_status = 'paid'
      WHERE id = o.id RETURNING * INTO o;
    RETURN o;
  END IF;

  INSERT INTO public.sold_items (product_id, variant_weight, quantity, order_id, unit_price, notes)
  SELECT (item->>'id')::bigint, item->>'weight', (item->>'quantity')::integer, o.id::text,
    (item->>'unit_amount')::numeric, 'Store checkout'
  FROM jsonb_array_elements(o.items) AS lines(item) WHERE item->>'id' ~ '^[0-9]+$'
  ORDER BY (item->>'id')::bigint;

  IF o.membership_plan IS NOT NULL THEN
    membership_days := CASE o.membership_plan WHEN 'quarterly_39' THEN 90 WHEN 'halfyearly_59' THEN 180 WHEN 'annual_99' THEN 365 END;
    membership_issuer := o.checkout_issuer;
    membership_subject := coalesce(o.firebase_uid, o.user_id::text);
    INSERT INTO public.harvest_memberships AS m (issuer, subject, tier, expires_at, order_id)
    VALUES (membership_issuer, membership_subject, o.membership_plan, now() + make_interval(days => membership_days), o.id)
    ON CONFLICT (issuer, subject) DO UPDATE SET
      tier = EXCLUDED.tier,
      expires_at = greatest(now(), m.expires_at) + make_interval(days => membership_days),
      order_id = EXCLUDED.order_id;
  END IF;
  UPDATE public.orders SET status = 'confirmed',
    payment_status = CASE WHEN payment_method = 'cod' THEN 'cod_pending' ELSE 'paid' END
    WHERE id = o.id RETURNING * INTO o;
  RETURN o;
END;
$$;
REVOKE ALL ON FUNCTION public.finish_checkout(uuid, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_checkout(uuid, numeric) TO service_role;

CREATE FUNCTION public.prepare_checkout(p_key uuid, p_request jsonb)
RETURNS public.orders
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  o public.orders%ROWTYPE;
  line record;
  item_id uuid;
  canonical_items jsonb := '[]'::jsonb;
  subtotal_amount numeric := 0;
  discount numeric;
  shipping numeric;
  membership_fee numeric := 0;
  tier text := nullif(p_request->>'membership_plan', '');
  identity jsonb := p_request->'identity';
  firebase boolean := identity->>'issuer' LIKE 'https://securetoken.google.com/%';
  account_id uuid;
  firebase_id text;
  active_member boolean;
  is_returning boolean;
  method text := p_request->>'payment_method';
  unit_amount numeric;
  total numeric;
  fingerprint text := encode(sha256(convert_to(p_request::text, 'UTF8')), 'hex');
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_key::text, 0));
  SELECT * INTO o FROM public.orders WHERE checkout_key = p_key;
  IF FOUND THEN
    IF o.checkout_fingerprint IS DISTINCT FROM fingerprint THEN
      RAISE EXCEPTION 'This checkout reference belongs to a different request.' USING ERRCODE = '22023';
    END IF;
    RETURN o;
  END IF;

  IF identity->>'subject' IS NOT NULL THEN
    IF firebase THEN firebase_id := identity->>'subject';
    ELSE account_id := (identity->>'subject')::uuid;
    END IF;
  END IF;
  IF tier IS NOT NULL THEN
    membership_fee := CASE tier WHEN 'quarterly_39' THEN 39 WHEN 'halfyearly_59' THEN 59 WHEN 'annual_99' THEN 99 END;
    IF membership_fee IS NULL OR method IS DISTINCT FROM 'online_upi' OR (account_id IS NULL AND firebase_id IS NULL) THEN
      RAISE EXCEPTION 'Sign in and choose online payment for Harvest Club.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF method IS NULL OR method NOT IN ('cod', 'online_upi') OR jsonb_typeof(p_request->'items') IS DISTINCT FROM 'array'
      OR jsonb_array_length(p_request->'items') > 50 OR (jsonb_array_length(p_request->'items') = 0 AND tier IS NULL) THEN
    RAISE EXCEPTION 'The checkout has no valid items.' USING ERRCODE = '22023';
  END IF;

  PERFORM id FROM public.products
    WHERE id IN (SELECT product_id FROM jsonb_to_recordset(p_request->'items') AS x(product_id bigint))
    ORDER BY id FOR UPDATE;

  FOR line IN
    SELECT p.id, p.name, p.in_stock, choices.weight, choices.quantity,
      CASE WHEN (jsonb_typeof(p.variants) IS DISTINCT FROM 'array' OR p.variants = '[]'::jsonb) AND choices.weight = '100g' THEN p.price
        ELSE picked.variant->>'price' END AS price
    FROM (
      SELECT product_id, weight, sum(quantity) AS quantity
      FROM jsonb_to_recordset(p_request->'items') AS x(product_id bigint, weight text, quantity integer)
      GROUP BY product_id, weight
    ) choices
    LEFT JOIN public.products p ON p.id = choices.product_id
    LEFT JOIN LATERAL (
      SELECT variant FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p.variants) = 'array'
        THEN p.variants ELSE '[]'::jsonb END) AS v(variant)
      WHERE btrim(variant->>'weight') = choices.weight LIMIT 1
    ) picked ON true
    ORDER BY p.id, choices.weight
  LOOP
    IF line.id IS NULL OR line.in_stock IS FALSE OR line.quantity IS NULL OR line.quantity NOT BETWEEN 1 AND 99
      OR line.price IS NULL OR trim(line.price) !~ '^₹?[[:space:]]*[0-9]{1,7}([.][0-9]{1,2})?$' THEN
      RAISE EXCEPTION 'An item, pack size, price, or quantity is unavailable.' USING ERRCODE = '22023';
    END IF;
    unit_amount := regexp_replace(line.price, '[^0-9.]', '', 'g')::numeric;
    IF unit_amount <= 0 THEN
      RAISE EXCEPTION 'An item has no valid price.' USING ERRCODE = '22023';
    END IF;
    subtotal_amount := subtotal_amount + unit_amount * line.quantity;
    canonical_items := canonical_items || jsonb_build_array(jsonb_build_object(
      'id', line.id, 'name', line.name, 'weight', line.weight, 'price', line.price,
      'unit_amount', unit_amount, 'quantity', line.quantity
    ));
  END LOOP;
  IF NOT public.checkout_has_stock(canonical_items, NULL) THEN
    RAISE EXCEPTION 'One or more items are no longer available in the requested quantities.' USING ERRCODE = '22023';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.harvest_memberships
    WHERE issuer = identity->>'issuer' AND subject = identity->>'subject' AND expires_at > now()
  ) INTO active_member;
  SELECT EXISTS (
    SELECT 1 FROM public.orders WHERE status IN ('confirmed', 'processing', 'shipped', 'delivered')
      AND ((account_id IS NOT NULL AND user_id = account_id) OR (firebase_id IS NOT NULL AND firebase_uid = firebase_id))
      AND (membership_plan IS NULL OR jsonb_array_length(items) > 1)
  ) INTO is_returning;
  discount := round(subtotal_amount * CASE WHEN active_member OR tier IS NOT NULL OR NOT is_returning THEN 0.15 ELSE 0.10 END);
  shipping := CASE WHEN active_member OR tier IS NOT NULL OR subtotal_amount = 0 OR subtotal_amount >= 499 THEN 0 ELSE 49 END;
  total := subtotal_amount + membership_fee - discount + shipping;
  IF total NOT BETWEEN 1 AND 1000000 THEN
    RAISE EXCEPTION 'The checkout total is outside the supported range.' USING ERRCODE = '22023';
  END IF;
  IF (p_request->>'expected_total')::numeric IS DISTINCT FROM total THEN
    RAISE EXCEPTION 'The checkout total has changed.' USING ERRCODE = 'P0004', DETAIL = total::text;
  END IF;
  IF tier IS NOT NULL THEN
    canonical_items := canonical_items || jsonb_build_array(jsonb_build_object(
      'id', 'club_' || tier, 'name', 'ManNeeds Harvest Club', 'weight', '',
      'price', '₹' || membership_fee, 'unit_amount', membership_fee, 'quantity', 1
    ));
  END IF;

  item_id := gen_random_uuid();
  INSERT INTO public.orders (id, checkout_key, checkout_fingerprint, checkout_issuer, gateway_order_id, reservation_expires_at,
    membership_plan, user_id, firebase_uid, customer_name, customer_phone, customer_email, shipping_address,
    city, state, pincode, payment_method, payment_status, subtotal, discount_amount, discount_code, shipping_fee,
    total_amount, items, status)
  VALUES (item_id, p_key, fingerprint, identity->>'issuer', CASE WHEN method = 'online_upi' THEN 'MN_' || replace(item_id::text, '-', '') END,
    date_trunc('second', now()) + interval '30 minutes', tier, account_id, firebase_id, p_request->>'customer_name',
    p_request->>'customer_phone', p_request->>'customer_email', p_request->>'shipping_address', p_request->>'city',
    p_request->>'state', p_request->>'pincode', method, 'pending', subtotal_amount + membership_fee, discount,
    CASE WHEN active_member OR tier IS NOT NULL THEN 'MANNEEDS_CLUB' WHEN is_returning THEN 'MANNEEDS10' ELSE 'MANNEEDS15' END,
    shipping, total, canonical_items, 'pending_payment')
  RETURNING * INTO o;
  IF method = 'cod' THEN o := public.finish_checkout(o.id); END IF;
  RETURN o;
END;
$$;
REVOKE ALL ON FUNCTION public.prepare_checkout(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_checkout(uuid, jsonb) TO service_role;
GRANT SELECT ON public.orders TO service_role;

-- Account counters should only change once checkout actually confirms.
CREATE OR REPLACE FUNCTION public.sync_customer_order_stats()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND NEW.status = 'confirmed'
      AND (TG_OP = 'INSERT' OR OLD.status = 'pending_payment')
      AND (NEW.membership_plan IS NULL OR jsonb_array_length(NEW.items) > 1) THEN
    UPDATE public.customers SET total_orders = total_orders + 1, total_spent = total_spent + NEW.total_amount,
      full_name = coalesce(full_name, NEW.customer_name), phone = coalesce(phone, NEW.customer_phone),
      shipping_address = coalesce(NEW.shipping_address, shipping_address), city = coalesce(NEW.city, city),
      state = coalesce(NEW.state, state), pincode = coalesce(NEW.pincode, pincode), updated_at = now()
    WHERE id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS on_order_sync_customer ON public.orders;
CREATE TRIGGER on_order_sync_customer AFTER INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.sync_customer_order_stats();

COMMIT;
