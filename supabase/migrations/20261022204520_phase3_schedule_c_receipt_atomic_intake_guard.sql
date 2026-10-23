-- Prevent service-role callers from bypassing the atomic receipt RPC by
-- invoking the generic Phase 3 intake function directly for Schedule C rows.
BEGIN;

CREATE OR REPLACE FUNCTION public.assert_tax_business_receipt_atomic_intake()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF current_user = 'service_role' THEN
    RAISE EXCEPTION 'Schedule C receipt facts must use the atomic receipt intake function'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.assert_tax_business_receipt_atomic_intake()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS tr_tax_business_receipts_atomic_intake ON public.tax_business_receipts;
CREATE TRIGGER tr_tax_business_receipts_atomic_intake
  BEFORE INSERT ON public.tax_business_receipts
  FOR EACH ROW EXECUTE FUNCTION public.assert_tax_business_receipt_atomic_intake();

COMMENT ON FUNCTION public.assert_tax_business_receipt_atomic_intake() IS
  'Allows Schedule C receipt inserts only through a SECURITY DEFINER receipt wrapper that serializes corrections and enforces one current row per business.';

NOTIFY pgrst, 'reload schema';
COMMIT;
