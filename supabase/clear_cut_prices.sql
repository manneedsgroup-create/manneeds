-- Remove strikethrough MRP & "% off" badges across all products (bold price = MRP)
-- Safe to re-run in Supabase SQL Editor.

BEGIN;

UPDATE public.products
SET
  original_price = price,
  discount = '',
  variants = CASE
    WHEN jsonb_typeof(variants) = 'array' THEN (
      SELECT jsonb_agg(
        v || jsonb_build_object('originalPrice', v->>'price')
      )
      FROM jsonb_array_elements(variants) AS v
    )
    ELSE variants
  END;

COMMIT;
