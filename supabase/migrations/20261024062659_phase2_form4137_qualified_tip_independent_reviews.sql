BEGIN;

-- Give the recipient-level Form 4137 fact row a stable identity for private
-- source links and independent per-employer qualified-tip comparisons.
ALTER TABLE public.tax_form_4137_recipient_facts
  ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN tax_year smallint;

UPDATE public.tax_form_4137_recipient_facts f
SET tax_year = p.tax_year
FROM public.tax_profiles p
WHERE p.id = f.tax_profile_id;

ALTER TABLE public.tax_form_4137_recipient_facts
  ALTER COLUMN tax_year SET NOT NULL,
  ADD CONSTRAINT tax_form_4137_recipient_facts_tax_year_check CHECK (tax_year IN (2024, 2025, 2026));

CREATE UNIQUE INDEX tax_form_4137_recipient_facts_id_idx
  ON public.tax_form_4137_recipient_facts (id);

CREATE OR REPLACE FUNCTION public.set_tax_form_4137_fact_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  profile_year integer;
BEGIN
  SELECT tax_year INTO profile_year
  FROM public.tax_profiles
  WHERE id = NEW.tax_profile_id;

  IF profile_year IS NULL OR profile_year NOT IN (2024, 2025, 2026) THEN
    RAISE EXCEPTION 'Form 4137 facts require a supported exact-year tax profile.';
  END IF;
  IF NEW.tax_year IS NULL THEN
    NEW.tax_year := profile_year;
  END IF;
  IF NEW.tax_year <> profile_year THEN
    RAISE EXCEPTION 'Form 4137 fact year must match its tax profile.';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Form 4137 fact identity cannot be changed.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_tax_form_4137_fact_identity() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_form_4137_facts_identity
  BEFORE INSERT OR UPDATE ON public.tax_form_4137_recipient_facts
  FOR EACH ROW EXECUTE FUNCTION public.set_tax_form_4137_fact_identity();

ALTER TABLE public.tax_return_source_artifacts
  DROP CONSTRAINT tax_return_source_artifacts_source_record_table_check,
  DROP CONSTRAINT tax_return_source_artifacts_source_kind_check,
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
      'tax_form_4137_recipient_facts', 'tax_phase2_schedule1a_magi_facts',
      'tax_phase2_schedule1a_2026_magi_facts'
    )),
  ADD CONSTRAINT tax_return_source_artifacts_source_kind_check
    CHECK (source_kind IN (
      'taxpayer_identity', 'w2', '1099', 'schedule_c', 'adjustment',
      'itemized_deduction', 'federal_credit', 'form_8919', 'form_4137_qualified_tip',
      'schedule1a_magi', 'other'
    ));

CREATE OR REPLACE FUNCTION public.validate_tax_form_4137_qualified_tip_source_artifact()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  actor_user_id uuid;
  source_row_matches boolean := false;
BEGIN
  actor_user_id := CASE
    WHEN auth.role() = 'service_role' THEN NEW.created_by
    ELSE auth.uid()
  END;

  IF NEW.source_record_table = 'tax_form_4137_recipient_facts' THEN
    IF NEW.source_kind <> 'form_4137_qualified_tip' OR NEW.tax_year NOT IN (2025, 2026) THEN
      RAISE EXCEPTION 'Form 4137 qualified-tip evidence is limited to the separate 2025 or draft-only 2026 source category.';
    END IF;
    SELECT EXISTS (
      SELECT 1
      FROM public.tax_form_4137_recipient_facts r
      JOIN public.tax_profiles p ON p.id = r.tax_profile_id
      WHERE r.id = NEW.source_record_id
        AND r.tax_profile_id = NEW.tax_profile_id
        AND r.tax_year = NEW.tax_year
        AND p.tax_year = NEW.tax_year
        AND p.user_id = actor_user_id
    ) INTO source_row_matches;
    IF NOT source_row_matches THEN
      RAISE EXCEPTION 'Form 4137 qualified-tip evidence must link to the authenticated owner’s exact recipient facts row and year.';
    END IF;
  ELSIF NEW.source_kind = 'form_4137_qualified_tip' THEN
    RAISE EXCEPTION 'Form 4137 qualified-tip evidence must link to a recipient facts row.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_form_4137_qualified_tip_source_artifact()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_return_source_artifacts_form4137_qualified_tip_validate
  BEFORE INSERT ON public.tax_return_source_artifacts
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_form_4137_qualified_tip_source_artifact();

CREATE TABLE public.tax_phase2_form4137_qualified_tip_independent_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year IN (2025, 2026)),
  recipient_fact_id uuid NOT NULL REFERENCES public.tax_form_4137_recipient_facts(id) ON DELETE CASCADE,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE CASCADE,
  recipient text NOT NULL CHECK (recipient IN ('primary', 'spouse')),
  employer_id text NOT NULL CHECK (char_length(btrim(employer_id)) BETWEEN 1 AND 180),
  reported_value_sha256 text NOT NULL CHECK (reported_value_sha256 ~ '^[0-9a-f]{64}$'),
  observed_value_sha256 text CHECK (observed_value_sha256 IS NULL OR observed_value_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  source_page smallint NOT NULL CHECK (source_page BETWEEN 1 AND 300),
  review_outcome text NOT NULL CHECK (review_outcome IN (
    'reviewer_matches_source', 'reviewer_conflicts_with_source', 'reviewer_unable_to_reconcile'
  )),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase2_form4137_qualified_tip_observation_contract CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_value_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source' AND observed_value_sha256 = reported_value_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_value_sha256 IS NOT NULL
      AND observed_value_sha256 <> reported_value_sha256)
  )
);

CREATE INDEX tax_phase2_form4137_qualified_tip_reviews_profile_year_idx
  ON public.tax_phase2_form4137_qualified_tip_independent_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase2_form4137_qualified_tip_reviews_fact_employer_idx
  ON public.tax_phase2_form4137_qualified_tip_independent_reviews (
    tax_profile_id, tax_year, recipient_fact_id, recipient, employer_id, source_artifact_id, review_sequence DESC
  );
CREATE INDEX tax_phase2_form4137_qualified_tip_reviews_artifact_idx
  ON public.tax_phase2_form4137_qualified_tip_independent_reviews (source_artifact_id);

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_form4137_qualified_tip_independent_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  owner_user_id uuid;
  profile_year integer;
  recipient_matches boolean := false;
  artifact_matches boolean := false;
BEGIN
  SELECT p.user_id, p.tax_year INTO owner_user_id, profile_year
  FROM public.tax_profiles p
  WHERE p.id = NEW.tax_profile_id;
  IF owner_user_id IS NULL OR profile_year <> NEW.tax_year OR owner_user_id = NEW.reviewed_by THEN
    RAISE EXCEPTION 'Independent Form 4137 qualified-tip review requires a different reviewer and the exact owner tax-year profile.';
  END IF;
  IF NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Independent Form 4137 qualified-tip review requires the tax-reviewer role.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.tax_form_4137_recipient_facts r
    CROSS JOIN LATERAL jsonb_array_elements(r.employers) AS employer(value)
    WHERE r.id = NEW.recipient_fact_id
      AND r.tax_profile_id = NEW.tax_profile_id
      AND r.tax_year = NEW.tax_year
      AND r.recipient = NEW.recipient
      AND employer.value->>'employerId' = NEW.employer_id
      AND CASE
        WHEN jsonb_typeof(employer.value->'qualifiedUnreportedTipsCents') IS DISTINCT FROM 'number' THEN false
        WHEN (employer.value->>'qualifiedUnreportedTipsCents') !~ '^(0|[1-9][0-9]*)$' THEN false
        ELSE (employer.value->>'qualifiedUnreportedTipsCents')::numeric <= 9007199254740991
      END
  ) INTO recipient_matches;
  IF NOT recipient_matches THEN
    RAISE EXCEPTION 'Independent Form 4137 comparison must bind to the exact current recipient and employer qualified-tip fact.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.tax_return_source_artifacts a
    JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.source_artifact_id
      AND a.tax_profile_id = NEW.tax_profile_id
      AND a.tax_year = NEW.tax_year
      AND a.source_record_table = 'tax_form_4137_recipient_facts'
      AND a.source_record_id = NEW.recipient_fact_id
      AND a.source_kind = 'form_4137_qualified_tip'
      AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = owner_user_id
      AND d.user_id = owner_user_id
      AND d.checksum_sha256 = a.sha256_at_link
      AND a.sha256_at_link = NEW.source_document_sha256
  ) INTO artifact_matches;
  IF NOT artifact_matches THEN
    RAISE EXCEPTION 'Independent Form 4137 comparison must use the immutable source linked to this owner, facts row, and year.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_form4137_qualified_tip_independent_review()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_form4137_qualified_tip_reviews_validate
  BEFORE INSERT ON public.tax_phase2_form4137_qualified_tip_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase2_form4137_qualified_tip_independent_review();

CREATE OR REPLACE FUNCTION public.reject_tax_phase2_form4137_qualified_tip_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Independent Form 4137 qualified-tip source reviews are append-only.';
END;
$$;

REVOKE ALL ON FUNCTION public.reject_tax_phase2_form4137_qualified_tip_review_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_form4137_qualified_tip_reviews_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase2_form4137_qualified_tip_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase2_form4137_qualified_tip_review_mutation();

ALTER TABLE public.tax_phase2_form4137_qualified_tip_independent_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase2_form4137_qualified_tip_independent_reviews
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase2_form4137_qualified_tip_independent_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase2_form4137_qualified_tip_independent_reviews TO service_role;

CREATE POLICY tax_phase2_form4137_qualified_tip_reviews_select
  ON public.tax_phase2_form4137_qualified_tip_independent_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase2_form4137_qualified_tip_independent_reviews IS
  'Append-only independent comparisons of the taxpayer-reported Schedule 1-A qualified-tip portion included in an employer’s Form 4137 line 1(c). These are source-reconciliation records only and do not adjudicate statutory eligibility or authorize calculations.';
COMMENT ON COLUMN public.tax_form_4137_recipient_facts.id IS
  'Stable recipient-fact identity used by owner/year-scoped private source links and independent employer-level comparisons.';
COMMENT ON COLUMN public.tax_form_4137_recipient_facts.tax_year IS
  'Exact tax year copied from the owning tax profile and checked on every write.';

NOTIFY pgrst, 'reload schema';
COMMIT;
