BEGIN;

-- The server-side source-artifact route inserts with service_role. The generic
-- and MAGI-specific BEFORE INSERT validators must read the target fact row to
-- bind evidence to the right owner/profile/year. Keep this privilege read-only;
-- authenticated profile access remains governed by RLS.
GRANT SELECT ON TABLE public.tax_phase2_schedule1a_magi_facts TO service_role;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_phase2_schedule1a_magi_facts FROM service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
