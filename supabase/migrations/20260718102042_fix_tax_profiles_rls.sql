-- The normalized profile tables authorize through can_access_tax_profile().
-- tax_profiles itself also needs owner/member policies so a user can create the
-- first profile and subsequently read, update, and delete only their own data.
ALTER TABLE public.tax_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tax_profiles_select ON public.tax_profiles;
DROP POLICY IF EXISTS tax_profiles_insert ON public.tax_profiles;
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

CREATE POLICY tax_profiles_insert
ON public.tax_profiles
FOR INSERT
TO authenticated
WITH CHECK ((select auth.uid()) = user_id);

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
