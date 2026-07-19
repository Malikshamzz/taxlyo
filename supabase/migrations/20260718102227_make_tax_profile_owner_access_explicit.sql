-- INSERT ... RETURNING needs the newly created row to satisfy both the INSERT
-- and SELECT policies. Make direct ownership explicit while retaining the
-- organization access path provided by the security-definer helper.
DROP POLICY IF EXISTS tax_profiles_select ON public.tax_profiles;
DROP POLICY IF EXISTS tax_profiles_update ON public.tax_profiles;
DROP POLICY IF EXISTS tax_profiles_delete ON public.tax_profiles;

CREATE POLICY tax_profiles_select
ON public.tax_profiles
FOR SELECT
TO authenticated
USING (
  (select auth.uid()) = user_id
  OR public.can_access_tax_profile(id)
);

CREATE POLICY tax_profiles_update
ON public.tax_profiles
FOR UPDATE
TO authenticated
USING (
  (select auth.uid()) = user_id
  OR public.can_access_tax_profile(id)
)
WITH CHECK (
  (select auth.uid()) = user_id
  OR public.can_access_tax_profile(id)
);

CREATE POLICY tax_profiles_delete
ON public.tax_profiles
FOR DELETE
TO authenticated
USING (
  (select auth.uid()) = user_id
  OR public.can_access_tax_profile(id)
);
