BEGIN;

-- Early-release 2026 Schedule 1-A Part I facts are kept in a distinct table.
-- These taxpayer-reported amounts are draft-year intake only and never
-- inherit the 2025 calculation package or its review state.
CREATE TABLE public.tax_phase2_schedule1a_2026_magi_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_profile_id uuid NOT NULL UNIQUE REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL DEFAULT 2026 CHECK (tax_year = 2026),
  puerto_rico_excluded_income_cents bigint,
  form2555_line45_cents bigint,
  form2555_line50_cents bigint,
  form4563_line15_cents bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase2_schedule1a_2026_magi_pr_cents_check CHECK (
    puerto_rico_excluded_income_cents IS NULL OR
    (puerto_rico_excluded_income_cents BETWEEN 0 AND 9007199254740991
      AND mod(puerto_rico_excluded_income_cents, 100) = 0)
  ),
  CONSTRAINT tax_phase2_schedule1a_2026_magi_2555_45_cents_check CHECK (
    form2555_line45_cents IS NULL OR
    (form2555_line45_cents BETWEEN 0 AND 9007199254740991
      AND mod(form2555_line45_cents, 100) = 0)
  ),
  CONSTRAINT tax_phase2_schedule1a_2026_magi_2555_50_cents_check CHECK (
    form2555_line50_cents IS NULL OR
    (form2555_line50_cents BETWEEN 0 AND 9007199254740991
      AND mod(form2555_line50_cents, 100) = 0)
  ),
  CONSTRAINT tax_phase2_schedule1a_2026_magi_4563_15_cents_check CHECK (
    form4563_line15_cents IS NULL OR
    (form4563_line15_cents BETWEEN 0 AND 9007199254740991
      AND mod(form4563_line15_cents, 100) = 0)
  )
);

COMMENT ON TABLE public.tax_phase2_schedule1a_2026_magi_facts IS
  'Owner-scoped, taxpayer-reported 2026 draft Schedule 1-A Part I MAGI addbacks. NULL is unresolved and zero is an explicit reported zero; these facts are not independently reviewed, calculation-approved, or filing-ready.';

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_schedule1a_2026_magi_facts()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  profile_tax_year integer;
BEGIN
  SELECT tax_year INTO profile_tax_year
  FROM public.tax_profiles
  WHERE id = NEW.tax_profile_id;
  IF NOT FOUND OR profile_tax_year <> 2026 OR NEW.tax_year <> 2026 THEN
    RAISE EXCEPTION 'Draft Schedule 1-A MAGI facts must belong to a 2026 tax profile.';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_schedule1a_2026_magi_facts()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_schedule1a_2026_magi_facts_validate
  BEFORE INSERT OR UPDATE ON public.tax_phase2_schedule1a_2026_magi_facts
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase2_schedule1a_2026_magi_facts();

ALTER TABLE public.tax_phase2_schedule1a_2026_magi_facts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase2_schedule1a_2026_magi_facts
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.tax_phase2_schedule1a_2026_magi_facts TO authenticated;
GRANT SELECT ON TABLE public.tax_phase2_schedule1a_2026_magi_facts TO service_role;

CREATE POLICY tax_phase2_schedule1a_2026_magi_owner_access
  ON public.tax_phase2_schedule1a_2026_magi_facts
  FOR ALL TO authenticated
  USING (public.can_access_tax_profile(tax_profile_id))
  WITH CHECK (public.can_access_tax_profile(tax_profile_id));

ALTER TABLE public.tax_return_source_artifacts
  DROP CONSTRAINT tax_return_source_artifacts_source_record_table_check,
  ADD CONSTRAINT tax_return_source_artifacts_source_record_table_check
    CHECK (source_record_table IN (
      'personal_profiles', 'filing_profiles', 'household_members', 'income_sources',
      'business_profiles', 'asset_records', 'investment_accounts', 'rental_properties',
      'deduction_preferences', 'special_tax_situations', 'tax_w2_records', 'tax_businesses',
      'tax_1099_forms', 'tax_business_receipts', 'tax_business_expenses', 'tax_business_vehicles',
      'tax_business_home_offices', 'tax_business_assets', 'tax_ira_contributions',
      'tax_hsa_contributions', 'tax_student_loan_interest', 'tax_self_employed_insurance',
      'tax_self_employed_retirement', 'tax_educator_expenses', 'tax_other_adjustments',
      'tax_medical_expenses', 'tax_salt_facts', 'tax_mortgage_interest',
      'tax_charitable_contributions', 'tax_casualty_losses', 'tax_investment_interest',
      'tax_other_itemized_deductions', 'tax_itemized_return_facts',
      'tax_federal_credit_claim_inventory', 'tax_form_8919_recipient_facts',
      'tax_phase2_schedule1a_magi_facts', 'tax_phase2_schedule1a_2026_magi_facts'
    ));

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_schedule1a_magi_source_artifact()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  actor_user_id uuid;
  source_row_matches boolean := false;
BEGIN
  actor_user_id := CASE
    WHEN auth.role() = 'service_role' THEN NEW.created_by
    ELSE auth.uid()
  END;

  IF NEW.source_record_table = 'tax_phase2_schedule1a_magi_facts' THEN
    IF NEW.source_kind <> 'schedule1a_magi' OR NEW.tax_year <> 2025 THEN
      RAISE EXCEPTION 'Schedule 1-A MAGI evidence must use the 2025 Schedule 1-A MAGI source category.';
    END IF;
    SELECT EXISTS (
      SELECT 1
      FROM public.tax_phase2_schedule1a_magi_facts r
      JOIN public.tax_profiles p ON p.id = r.tax_profile_id
      WHERE r.id = NEW.source_record_id
        AND r.tax_profile_id = NEW.tax_profile_id
        AND r.tax_year = NEW.tax_year
        AND p.tax_year = NEW.tax_year
        AND p.user_id = actor_user_id
    ) INTO source_row_matches;
  ELSIF NEW.source_record_table = 'tax_phase2_schedule1a_2026_magi_facts' THEN
    IF NEW.source_kind <> 'schedule1a_magi' OR NEW.tax_year <> 2026 THEN
      RAISE EXCEPTION 'Draft Schedule 1-A MAGI evidence must use the 2026 Schedule 1-A MAGI source category.';
    END IF;
    SELECT EXISTS (
      SELECT 1
      FROM public.tax_phase2_schedule1a_2026_magi_facts r
      JOIN public.tax_profiles p ON p.id = r.tax_profile_id
      WHERE r.id = NEW.source_record_id
        AND r.tax_profile_id = NEW.tax_profile_id
        AND r.tax_year = NEW.tax_year
        AND p.tax_year = NEW.tax_year
        AND p.user_id = actor_user_id
    ) INTO source_row_matches;
  ELSIF NEW.source_kind = 'schedule1a_magi' THEN
    RAISE EXCEPTION 'Schedule 1-A MAGI evidence must link to a Schedule 1-A MAGI fact row.';
  END IF;

  IF (NEW.source_record_table IN ('tax_phase2_schedule1a_magi_facts', 'tax_phase2_schedule1a_2026_magi_facts')
      AND NOT source_row_matches) THEN
    RAISE EXCEPTION 'Schedule 1-A MAGI evidence must link to the authenticated owner’s exact-year fact row.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_schedule1a_magi_source_artifact()
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
