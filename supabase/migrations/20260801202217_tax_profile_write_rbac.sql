-- Tax-profile write RBAC and production-schema reconciliation.
--
-- Production contains the tax-intelligence tables but not the older local
-- organization helper migration.  Keep authorization helpers in an
-- unexposed schema and split collaboration read access from write access:
-- active organization members may read a shared profile, while only its
-- owner or an active organization owner/admin may change financial facts.

CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC;
GRANT USAGE ON SCHEMA app_private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION app_private.is_org_member(org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = org_id
      AND om.user_id = (select auth.uid())
      AND om.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION app_private.is_org_admin(org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = org_id
      AND om.user_id = (select auth.uid())
      AND om.status = 'active'
      AND om.role IN ('owner', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION app_private.is_org_owner(org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.organization_members om
    WHERE om.organization_id = org_id
      AND om.user_id = (select auth.uid())
      AND om.status = 'active'
      AND om.role = 'owner'
  );
$$;

CREATE OR REPLACE FUNCTION app_private.can_access_tax_profile(profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tax_profiles tp
    WHERE tp.id = profile_id
      AND (
        tp.user_id = (select auth.uid())
        OR (
          tp.organization_id IS NOT NULL
          AND app_private.is_org_member(tp.organization_id)
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION app_private.can_modify_tax_profile(profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tax_profiles tp
    WHERE tp.id = profile_id
      AND (
        tp.user_id = (select auth.uid())
        OR (
          tp.organization_id IS NOT NULL
          AND app_private.is_org_admin(tp.organization_id)
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION app_private.is_org_member(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.is_org_admin(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.is_org_owner(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.can_access_tax_profile(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION app_private.can_modify_tax_profile(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_private.is_org_member(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION app_private.is_org_admin(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION app_private.is_org_owner(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION app_private.can_access_tax_profile(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION app_private.can_modify_tax_profile(uuid) TO authenticated, service_role;

-- The app now uses save_onboarding_checkpoint.  Lock down legacy public
-- SECURITY DEFINER entry points so they cannot be invoked as REST RPCs.
ALTER FUNCTION public.upsert_onboarding_progress(text,jsonb,integer,text)
  SET search_path = public, auth, pg_temp;
ALTER FUNCTION public.is_simulation_owner(uuid)
  SET search_path = public, auth, pg_temp;
ALTER FUNCTION public.rls_auto_enable()
  SET search_path = pg_catalog;
REVOKE ALL PRIVILEGES ON FUNCTION public.upsert_onboarding_progress(text,jsonb,integer,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.is_simulation_owner(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.handle_new_organization_owner() FROM PUBLIC, anon, authenticated;

-- The public helper is replaced below by app_private.can_access_tax_profile.
-- It remains defined for rollback compatibility but is no longer an RPC.
REVOKE ALL PRIVILEGES ON FUNCTION public.can_access_tax_profile(uuid) FROM PUBLIC, anon, authenticated;

ALTER TABLE public.tax_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tax_profiles_select ON public.tax_profiles;
DROP POLICY IF EXISTS tax_profiles_insert ON public.tax_profiles;
DROP POLICY IF EXISTS tax_profiles_update ON public.tax_profiles;
DROP POLICY IF EXISTS tax_profiles_delete ON public.tax_profiles;

CREATE POLICY tax_profiles_select
ON public.tax_profiles
FOR SELECT
TO authenticated
USING ((select app_private.can_access_tax_profile(id)));

CREATE POLICY tax_profiles_insert
ON public.tax_profiles
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = (select auth.uid())
  AND (
    organization_id IS NULL
    OR (select app_private.is_org_member(organization_id))
  )
);

CREATE POLICY tax_profiles_update
ON public.tax_profiles
FOR UPDATE
TO authenticated
USING (
  user_id = (select auth.uid())
  OR (organization_id IS NOT NULL AND (select app_private.is_org_admin(organization_id)))
)
WITH CHECK (
  (
    user_id = (select auth.uid())
    AND (
      organization_id IS NULL
      OR (select app_private.is_org_member(organization_id))
    )
  )
  OR (
    organization_id IS NOT NULL
    AND (select app_private.is_org_admin(organization_id))
  )
);

CREATE POLICY tax_profiles_delete
ON public.tax_profiles
FOR DELETE
TO authenticated
USING (
  user_id = (select auth.uid())
  OR (organization_id IS NOT NULL AND (select app_private.is_org_admin(organization_id)))
);

-- Profile modules share the same profile ownership model.  Deploying as a
-- guarded loop supports optional/legacy tables without leaving a FOR ALL
-- policy behind on an existing module.
DO $$
DECLARE
  profile_table text;
BEGIN
  FOREACH profile_table IN ARRAY ARRAY[
    'personal_profiles',
    'filing_profiles',
    'household_members',
    'income_sources',
    'business_profiles',
    'asset_records',
    'investment_accounts',
    'rental_properties',
    'state_residency_periods',
    'deduction_preferences',
    'special_tax_situations',
    'tax_profile_residencies',
    'income_records',
    'tax_profile_state_allocations',
    'deduction_records',
    'retirement_accounts',
    'quarterly_tax_payments',
    'simulation_scenarios',
    'ai_recommendations',
    'report_exports',
    'tax_document_links'
  ]
  LOOP
    IF to_regclass(format('public.%I', profile_table)) IS NULL
      OR NOT EXISTS (
        SELECT 1
        FROM information_schema.columns c
        WHERE c.table_schema = 'public'
          AND c.table_name = profile_table
          AND c.column_name = 'tax_profile_id'
      ) THEN
      CONTINUE;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', profile_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', profile_table || '_access', profile_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', profile_table || '_owner_access', profile_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', profile_table || '_profile_select', profile_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', profile_table || '_profile_insert', profile_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', profile_table || '_profile_update', profile_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', profile_table || '_profile_delete', profile_table);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((select app_private.can_access_tax_profile(tax_profile_id)))',
      profile_table || '_profile_select', profile_table
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((select app_private.can_modify_tax_profile(tax_profile_id)))',
      profile_table || '_profile_insert', profile_table
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((select app_private.can_modify_tax_profile(tax_profile_id))) WITH CHECK ((select app_private.can_modify_tax_profile(tax_profile_id)))',
      profile_table || '_profile_update', profile_table
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((select app_private.can_modify_tax_profile(tax_profile_id)))',
      profile_table || '_profile_delete', profile_table
    );
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', profile_table);
  END LOOP;
END;
$$;

-- Version and calculation records are evidence, not mutable profile fields.
DO $$
DECLARE
  evidence_table text;
BEGIN
  FOREACH evidence_table IN ARRAY ARRAY['profile_versions', 'calculation_runs']
  LOOP
    IF to_regclass(format('public.%I', evidence_table)) IS NULL THEN
      CONTINUE;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', evidence_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', evidence_table || '_access', evidence_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', evidence_table || '_owner_access', evidence_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', evidence_table || '_profile_select', evidence_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', evidence_table || '_profile_insert', evidence_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', evidence_table || '_profile_update', evidence_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', evidence_table || '_profile_delete', evidence_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', evidence_table || '_select', evidence_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', evidence_table || '_insert', evidence_table);

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((select app_private.can_access_tax_profile(tax_profile_id)))',
      evidence_table || '_select', evidence_table
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((select app_private.can_modify_tax_profile(tax_profile_id)))',
      evidence_table || '_insert', evidence_table
    );
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', evidence_table);
  END LOOP;
END;
$$;

-- Onboarding sessions include device and partial-financial data.  They are
-- deliberately private to the user; all writes flow through the authenticated
-- save_onboarding_checkpoint RPC rather than direct browser-table access.
DO $$
BEGIN
  IF to_regclass('public.onboarding_sessions') IS NOT NULL THEN
    ALTER TABLE public.onboarding_sessions ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS onboarding_sessions_select ON public.onboarding_sessions;
    DROP POLICY IF EXISTS onboarding_sessions_insert ON public.onboarding_sessions;
    DROP POLICY IF EXISTS onboarding_sessions_update ON public.onboarding_sessions;
    DROP POLICY IF EXISTS onboarding_sessions_delete ON public.onboarding_sessions;
    CREATE POLICY onboarding_sessions_select
      ON public.onboarding_sessions
      FOR SELECT TO authenticated
      USING (user_id = (select auth.uid()));
    REVOKE ALL ON TABLE public.onboarding_sessions FROM anon;
    REVOKE INSERT, UPDATE, DELETE ON TABLE public.onboarding_sessions FROM authenticated;
  END IF;
END;
$$;

-- Organization RLS was enabled on production without policies.  These helper
-- predicates avoid recursion while preserving an owner/admin control plane.
DO $$
BEGIN
  IF to_regclass('public.organizations') IS NOT NULL THEN
    ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS organizations_select ON public.organizations;
    DROP POLICY IF EXISTS organizations_insert ON public.organizations;
    DROP POLICY IF EXISTS organizations_update ON public.organizations;
    DROP POLICY IF EXISTS organizations_delete ON public.organizations;
    CREATE POLICY organizations_select ON public.organizations
      FOR SELECT TO authenticated
      USING (created_by = (select auth.uid()) OR (select app_private.is_org_member(id)));
    CREATE POLICY organizations_insert ON public.organizations
      FOR INSERT TO authenticated
      WITH CHECK (created_by = (select auth.uid()));
    CREATE POLICY organizations_update ON public.organizations
      FOR UPDATE TO authenticated
      USING ((select app_private.is_org_admin(id)))
      WITH CHECK ((select app_private.is_org_admin(id)));
    CREATE POLICY organizations_delete ON public.organizations
      FOR DELETE TO authenticated
      USING ((select app_private.is_org_owner(id)));
    REVOKE ALL ON TABLE public.organizations FROM anon;
  END IF;

  IF to_regclass('public.organization_members') IS NOT NULL THEN
    ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS organization_members_select ON public.organization_members;
    DROP POLICY IF EXISTS organization_members_insert ON public.organization_members;
    DROP POLICY IF EXISTS organization_members_update ON public.organization_members;
    DROP POLICY IF EXISTS organization_members_delete ON public.organization_members;
    CREATE POLICY organization_members_select ON public.organization_members
      FOR SELECT TO authenticated
      USING ((select app_private.is_org_member(organization_id)));
    CREATE POLICY organization_members_insert ON public.organization_members
      FOR INSERT TO authenticated
      WITH CHECK ((select app_private.is_org_admin(organization_id)));
    CREATE POLICY organization_members_update ON public.organization_members
      FOR UPDATE TO authenticated
      USING ((select app_private.is_org_admin(organization_id)))
      WITH CHECK ((select app_private.is_org_admin(organization_id)));
    CREATE POLICY organization_members_delete ON public.organization_members
      FOR DELETE TO authenticated
      USING ((select app_private.is_org_admin(organization_id)));
    REVOKE ALL ON TABLE public.organization_members FROM anon;
  END IF;

  IF to_regclass('public.business_entities') IS NOT NULL THEN
    ALTER TABLE public.business_entities ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS business_entities_select ON public.business_entities;
    DROP POLICY IF EXISTS business_entities_insert ON public.business_entities;
    DROP POLICY IF EXISTS business_entities_update ON public.business_entities;
    DROP POLICY IF EXISTS business_entities_delete ON public.business_entities;
    CREATE POLICY business_entities_select ON public.business_entities
      FOR SELECT TO authenticated
      USING (
        owner_user_id = (select auth.uid())
        OR (organization_id IS NOT NULL AND (select app_private.is_org_member(organization_id)))
      );
    CREATE POLICY business_entities_insert ON public.business_entities
      FOR INSERT TO authenticated
      WITH CHECK (
        owner_user_id = (select auth.uid())
        AND (organization_id IS NULL OR (select app_private.is_org_member(organization_id)))
      );
    CREATE POLICY business_entities_update ON public.business_entities
      FOR UPDATE TO authenticated
      USING (
        owner_user_id = (select auth.uid())
        OR (organization_id IS NOT NULL AND (select app_private.is_org_admin(organization_id)))
      )
      WITH CHECK (
        owner_user_id = (select auth.uid())
        OR (organization_id IS NOT NULL AND (select app_private.is_org_admin(organization_id)))
      );
    CREATE POLICY business_entities_delete ON public.business_entities
      FOR DELETE TO authenticated
      USING (
        owner_user_id = (select auth.uid())
        OR (organization_id IS NOT NULL AND (select app_private.is_org_admin(organization_id)))
      );
    REVOKE ALL ON TABLE public.business_entities FROM anon;
  END IF;
END;
$$;

-- User-owned financial documents and return/payment summaries should never be
-- exposed to anonymous requests.  Payment and return mutation remain server-
-- side only; a signed-in taxpayer can read only their own records.
DO $$
BEGIN
  IF to_regclass('public.documents') IS NOT NULL THEN
    ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS documents_select ON public.documents;
    DROP POLICY IF EXISTS documents_insert ON public.documents;
    DROP POLICY IF EXISTS documents_update ON public.documents;
    DROP POLICY IF EXISTS documents_delete ON public.documents;
    CREATE POLICY documents_select ON public.documents FOR SELECT TO authenticated
      USING (user_id = (select auth.uid()));
    CREATE POLICY documents_insert ON public.documents FOR INSERT TO authenticated
      WITH CHECK (user_id = (select auth.uid()));
    CREATE POLICY documents_update ON public.documents FOR UPDATE TO authenticated
      USING (user_id = (select auth.uid()))
      WITH CHECK (user_id = (select auth.uid()));
    CREATE POLICY documents_delete ON public.documents FOR DELETE TO authenticated
      USING (user_id = (select auth.uid()));
    REVOKE ALL ON TABLE public.documents FROM anon;
  END IF;

  IF to_regclass('public.payments') IS NOT NULL THEN
    ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS payments_select ON public.payments;
    DROP POLICY IF EXISTS payments_insert ON public.payments;
    DROP POLICY IF EXISTS payments_update ON public.payments;
    DROP POLICY IF EXISTS payments_delete ON public.payments;
    CREATE POLICY payments_select ON public.payments FOR SELECT TO authenticated
      USING (user_id = (select auth.uid()));
    REVOKE ALL ON TABLE public.payments FROM anon;
  END IF;

  IF to_regclass('public.tax_returns') IS NOT NULL THEN
    ALTER TABLE public.tax_returns ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tax_returns_select ON public.tax_returns;
    DROP POLICY IF EXISTS tax_returns_insert ON public.tax_returns;
    DROP POLICY IF EXISTS tax_returns_update ON public.tax_returns;
    DROP POLICY IF EXISTS tax_returns_delete ON public.tax_returns;
    CREATE POLICY tax_returns_select ON public.tax_returns FOR SELECT TO authenticated
      USING (user_id = (select auth.uid()));
    REVOKE ALL ON TABLE public.tax_returns FROM anon;
  END IF;

  IF to_regclass('public.tax_years') IS NOT NULL THEN
    ALTER TABLE public.tax_years ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tax_years_select ON public.tax_years;
    CREATE POLICY tax_years_select ON public.tax_years FOR SELECT TO authenticated USING (true);
    REVOKE ALL ON TABLE public.tax_years FROM anon;
  END IF;

  IF to_regclass('public.tax_rule_sets') IS NOT NULL THEN
    ALTER TABLE public.tax_rule_sets ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tax_rule_sets_select ON public.tax_rule_sets;
    CREATE POLICY tax_rule_sets_select ON public.tax_rule_sets FOR SELECT TO authenticated USING (true);
    REVOKE ALL ON TABLE public.tax_rule_sets FROM anon;
  END IF;
END;
$$;
