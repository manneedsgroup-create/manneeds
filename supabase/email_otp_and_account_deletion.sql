-- ==============================================================================
-- MANNEEDS: Email OTP table (server-only) + Self-service Account Deletion RPC
-- Applied to live Supabase project `aicgtlizgpcacdidoeut`.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.email_otps (
  email TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_sent_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT timezone('utc'::text, now()),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT timezone('utc'::text, now())
);

ALTER TABLE public.email_otps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_otps FROM anon, authenticated, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.email_otps TO service_role;

CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_sub text := COALESCE(auth.jwt()->>'sub', '');
  v_iss text := COALESCE(auth.jwt()->>'iss', '');
  v_deleted_profile integer := 0;
  v_deleted_membership integer := 0;
  v_anonymized_orders integer := 0;
BEGIN
  IF v_sub = '' THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;

  DELETE FROM public.customer_profiles
  WHERE firebase_uid = v_sub;
  GET DIAGNOSTICS v_deleted_profile = ROW_COUNT;

  DELETE FROM public.harvest_memberships
  WHERE subject = v_sub
    AND (v_iss = '' OR issuer = v_iss);
  GET DIAGNOSTICS v_deleted_membership = ROW_COUNT;

  UPDATE public.orders
  SET
    firebase_uid = NULL,
    customer_name = 'Deleted Account',
    customer_email = NULL,
    customer_phone = NULL,
    shipping_address = 'Removed on account deletion'
  WHERE firebase_uid = v_sub;
  GET DIAGNOSTICS v_anonymized_orders = ROW_COUNT;

  RETURN jsonb_build_object(
    'ok', true,
    'deleted_profile', v_deleted_profile,
    'deleted_membership', v_deleted_membership,
    'anonymized_orders', v_anonymized_orders
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account() FROM public;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO anon, authenticated;
