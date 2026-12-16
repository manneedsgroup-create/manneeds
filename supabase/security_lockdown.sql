-- Unified Security Lockdown + catalog_stock() RPC for MANNEEDS
-- Safe for Firebase Third-Party Auth (uses auth.jwt() text comparisons, never auth.uid() UUID casts).
-- Run this in Supabase SQL Editor.

BEGIN;

-- 1) Lock down orders (only own orders or staff)
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS firebase_uid text;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'orders' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.orders', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "Read own or staff orders" ON public.orders
FOR SELECT TO anon, authenticated
USING (
  public.store_staff_role() IS NOT NULL
  OR (coalesce(auth.jwt()->>'sub', '') <> '' AND firebase_uid = auth.jwt()->>'sub')
  OR (coalesce(auth.jwt()->>'email', '') <> '' AND lower(customer_email) = lower(auth.jwt()->>'email'))
);

CREATE POLICY "Insert orders" ON public.orders
FOR INSERT TO anon, authenticated
WITH CHECK (
  public.store_staff_role() IS NOT NULL
  OR (coalesce(auth.jwt()->>'sub', '') <> '' AND (firebase_uid IS NULL OR firebase_uid = auth.jwt()->>'sub'))
  OR coalesce(customer_email, '') <> ''
);

-- 2) Lock down customer_profiles (own Firebase profile or staff)
ALTER TABLE public.customer_profiles ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'customer_profiles' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.customer_profiles', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "Manage own Firebase profile or staff" ON public.customer_profiles
FOR ALL TO anon, authenticated
USING (
  public.store_staff_role() IS NOT NULL
  OR (coalesce(auth.jwt()->>'sub', '') <> '' AND firebase_uid = auth.jwt()->>'sub')
)
WITH CHECK (
  public.store_staff_role() IS NOT NULL
  OR (coalesce(auth.jwt()->>'sub', '') <> '' AND firebase_uid = auth.jwt()->>'sub')
);

-- 3) Lock down subscribers (public insert, staff-only read)
ALTER TABLE public.subscribers ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'subscribers' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.subscribers', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "Public subscribe" ON public.subscribers
FOR INSERT TO anon, authenticated
WITH CHECK (coalesce(email, '') ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$');

CREATE POLICY "Staff read subscribers" ON public.subscribers
FOR SELECT TO anon, authenticated
USING (public.store_staff_role() IS NOT NULL);

-- 4) Lock down quiz_leads (public insert, staff-only read)
ALTER TABLE public.quiz_leads ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'quiz_leads' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.quiz_leads', pol.policyname);
  END LOOP;
END $$;

CREATE POLICY "Public submit quiz lead" ON public.quiz_leads
FOR INSERT TO anon, authenticated
WITH CHECK (true);

CREATE POLICY "Staff read quiz leads" ON public.quiz_leads
FOR SELECT TO anon, authenticated
USING (public.store_staff_role() IS NOT NULL);

-- 5) Lock down inventory ledger tables (staff-only)
ALTER TABLE public.stock_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.new_stock_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sold_items ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE tbl text; pol record;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['stock_items', 'new_stock_inventory', 'sold_items'] LOOP
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
    END LOOP;
  END LOOP;
END $$;

CREATE POLICY "Staff manage stock_items" ON public.stock_items
FOR ALL TO anon, authenticated
USING (public.store_staff_role() IS NOT NULL)
WITH CHECK (public.store_staff_role() IS NOT NULL);

CREATE POLICY "Staff manage new_stock_inventory" ON public.new_stock_inventory
FOR ALL TO anon, authenticated
USING (public.store_staff_role() IS NOT NULL)
WITH CHECK (public.store_staff_role() IS NOT NULL);

CREATE POLICY "Staff manage sold_items" ON public.sold_items
FOR ALL TO anon, authenticated
USING (public.store_staff_role() IS NOT NULL)
WITH CHECK (public.store_staff_role() IS NOT NULL);

-- 6) Provide catalog_stock() RPC expected by src/lib/db.ts
CREATE OR REPLACE FUNCTION public.catalog_stock()
RETURNS TABLE(id bigint, weight text, product_available integer, pack_available integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT
    p.id,
    coalesce(v->>'weight', '100g') AS weight,
    greatest(0, coalesce(s.available_quantity, p.stock_quantity, 0))::int AS product_available,
    least(
      greatest(0, coalesce(s.available_quantity, p.stock_quantity, 0)),
      greatest(0, coalesce((v->>'stock')::int, s.available_quantity, p.stock_quantity, 0))
    )::int AS pack_available
  FROM public.products p
  LEFT JOIN public.inventory_summary s ON s.product_id = p.id
  LEFT JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(p.variants) = 'array' AND jsonb_array_length(p.variants) > 0
      THEN p.variants
      ELSE '[{"weight":"100g"}]'::jsonb
    END
  ) AS v ON true;
$$;

REVOKE ALL ON FUNCTION public.catalog_stock() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalog_stock() TO anon, authenticated;

COMMIT;
