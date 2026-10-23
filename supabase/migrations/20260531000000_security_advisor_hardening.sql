-- Security Advisor hardening for exposed SECURITY DEFINER functions.
-- RLS helpers live outside the exposed public API schema, and legacy RPC entry
-- points are revoked from browser-facing roles.

CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_simulation_owner(sim_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.simulations s
    WHERE s.id = sim_id
      AND s.user_id = auth.uid()
  );
$$;

REVOKE ALL PRIVILEGES ON FUNCTION private.is_simulation_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_simulation_owner(uuid) TO authenticated;

DROP POLICY IF EXISTS "deductions_select" ON public.simulation_deductions;
DROP POLICY IF EXISTS "deductions_insert" ON public.simulation_deductions;
DROP POLICY IF EXISTS "deductions_update" ON public.simulation_deductions;
DROP POLICY IF EXISTS "deductions_delete" ON public.simulation_deductions;

CREATE POLICY "deductions_select" ON public.simulation_deductions
    FOR SELECT TO authenticated USING (private.is_simulation_owner(simulation_id));

CREATE POLICY "deductions_insert" ON public.simulation_deductions
    FOR INSERT TO authenticated WITH CHECK (private.is_simulation_owner(simulation_id));

CREATE POLICY "deductions_update" ON public.simulation_deductions
    FOR UPDATE TO authenticated USING (private.is_simulation_owner(simulation_id)) WITH CHECK (private.is_simulation_owner(simulation_id));

CREATE POLICY "deductions_delete" ON public.simulation_deductions
    FOR DELETE TO authenticated USING (private.is_simulation_owner(simulation_id));

DROP POLICY IF EXISTS "income_select" ON public.simulation_income;
DROP POLICY IF EXISTS "income_insert" ON public.simulation_income;
DROP POLICY IF EXISTS "income_update" ON public.simulation_income;
DROP POLICY IF EXISTS "income_delete" ON public.simulation_income;

CREATE POLICY "income_select" ON public.simulation_income
    FOR SELECT TO authenticated USING (private.is_simulation_owner(simulation_id));

CREATE POLICY "income_insert" ON public.simulation_income
    FOR INSERT TO authenticated WITH CHECK (private.is_simulation_owner(simulation_id));

CREATE POLICY "income_update" ON public.simulation_income
    FOR UPDATE TO authenticated USING (private.is_simulation_owner(simulation_id)) WITH CHECK (private.is_simulation_owner(simulation_id));

CREATE POLICY "income_delete" ON public.simulation_income
    FOR DELETE TO authenticated USING (private.is_simulation_owner(simulation_id));

DROP POLICY IF EXISTS "reports_select" ON public.reports;
DROP POLICY IF EXISTS "reports_insert" ON public.reports;
DROP POLICY IF EXISTS "reports_update" ON public.reports;
DROP POLICY IF EXISTS "reports_delete" ON public.reports;

CREATE POLICY "reports_select" ON public.reports
    FOR SELECT TO authenticated USING (private.is_simulation_owner(simulation_id));

CREATE POLICY "reports_insert" ON public.reports
    FOR INSERT TO authenticated WITH CHECK (private.is_simulation_owner(simulation_id));

CREATE POLICY "reports_update" ON public.reports
    FOR UPDATE TO authenticated USING (private.is_simulation_owner(simulation_id)) WITH CHECK (private.is_simulation_owner(simulation_id));

CREATE POLICY "reports_delete" ON public.reports
    FOR DELETE TO authenticated USING (private.is_simulation_owner(simulation_id));

DROP FUNCTION IF EXISTS public.is_simulation_owner(uuid);

DO $secure_handle_updated_at$
BEGIN
  IF to_regprocedure('public.handle_updated_at()') IS NOT NULL THEN
    EXECUTE 'ALTER FUNCTION public.handle_updated_at() SET search_path = public, pg_temp';
  END IF;
END;
$secure_handle_updated_at$;

DO $$
BEGIN
  IF to_regprocedure('public.upsert_onboarding_progress(text,jsonb,integer,text)') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON FUNCTION public.upsert_onboarding_progress(text,jsonb,integer,text) FROM PUBLIC, anon, authenticated';
    EXECUTE 'ALTER FUNCTION public.upsert_onboarding_progress(text,jsonb,integer,text) SET search_path = public, auth, pg_temp';
  END IF;

  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated';
    EXECUTE 'ALTER FUNCTION public.rls_auto_enable() SET search_path = pg_catalog';
  END IF;
END $$;
