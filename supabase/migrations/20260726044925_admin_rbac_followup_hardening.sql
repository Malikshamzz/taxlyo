-- Service-role policies document the intentional server-only access model and
-- keep the RLS advisor signal meaningful for these control-plane tables.
DROP POLICY IF EXISTS admin_feature_flags_service_role ON public.admin_feature_flags;
CREATE POLICY admin_feature_flags_service_role
ON public.admin_feature_flags
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS admin_action_rate_limits_service_role ON public.admin_action_rate_limits;
CREATE POLICY admin_action_rate_limits_service_role
ON public.admin_action_rate_limits
FOR ALL
TO service_role
USING (true)
WITH CHECK (true);

-- Trigger and event-trigger helpers are never application RPCs. Restrict their
-- execution explicitly, even though they remain callable by their triggers.
DO $$
BEGIN
  IF to_regprocedure('public.handle_new_organization_owner()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.handle_new_organization_owner() FROM PUBLIC, anon, authenticated;
    ALTER FUNCTION public.handle_new_organization_owner() SET search_path = public, pg_temp;
  END IF;

  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
    ALTER FUNCTION public.rls_auto_enable() SET search_path = pg_catalog;
  END IF;

  -- This legacy RPC has been superseded by save_onboarding_checkpoint().
  IF to_regprocedure('public.upsert_onboarding_progress(text,jsonb,integer,text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.upsert_onboarding_progress(text, jsonb, integer, text) FROM PUBLIC, anon, authenticated;
    ALTER FUNCTION public.upsert_onboarding_progress(text, jsonb, integer, text) SET search_path = public, auth, pg_temp;
  END IF;

  -- It is needed inside simulation RLS policies, but must not be callable by
  -- anonymous visitors and needs a fixed search path.
  IF to_regprocedure('public.is_simulation_owner(uuid)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.is_simulation_owner(uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.is_simulation_owner(uuid) TO authenticated;
    ALTER FUNCTION public.is_simulation_owner(uuid) SET search_path = public, pg_temp;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
