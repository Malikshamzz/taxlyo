-- The connected backend's historical Phase 2 migration left this
-- SECURITY DEFINER writer executable by the anonymous role.  The function
-- independently checks auth.uid(), but anonymous callers must not be granted
-- an invocation surface at all.  Keep only the authenticated application role
-- and pin the execution search path to trusted schemas.

BEGIN;

ALTER FUNCTION public.save_tax_w2_record(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  jsonb, text, text, text, jsonb
) SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.save_tax_w2_record(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  jsonb, text, text, text, jsonb
) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_tax_w2_record(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  jsonb, text, text, text, jsonb
) FROM anon;
GRANT EXECUTE ON FUNCTION public.save_tax_w2_record(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  jsonb, text, text, text, jsonb
) TO authenticated;

COMMENT ON FUNCTION public.save_tax_w2_record(
  uuid, uuid, text, text, text, text, uuid,
  bigint, bigint, bigint, bigint, bigint, bigint, bigint,
  jsonb, text, text, text, jsonb
) IS
  'Authenticated, owner-scoped Phase 2 W-2 write RPC. Anonymous execution is explicitly revoked; direct table DML remains closed.';

NOTIFY pgrst, 'reload schema';

COMMIT;
