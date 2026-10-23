BEGIN;

-- Give the owner-scoped recipient facts a stable row identity so private
-- documents and independent comparisons can point to the exact saved record.
-- The contract is still restricted to the 2025 return.
ALTER TABLE public.tax_form_8919_recipient_facts
  ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN tax_year smallint NOT NULL DEFAULT 2025 CHECK (tax_year = 2025);

CREATE UNIQUE INDEX tax_form_8919_recipient_facts_id_idx
  ON public.tax_form_8919_recipient_facts (id);

ALTER TABLE public.tax_return_source_artifacts
  DROP CONSTRAINT IF EXISTS tax_return_source_artifacts_source_record_table_check,
  DROP CONSTRAINT IF EXISTS tax_return_source_artifacts_source_kind_check;

ALTER TABLE public.tax_return_source_artifacts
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
      'tax_federal_credit_claim_inventory', 'tax_form_8919_recipient_facts'
    )),
  ADD CONSTRAINT tax_return_source_artifacts_source_kind_check
    CHECK (source_kind IN (
      'taxpayer_identity', 'w2', '1099', 'schedule_c', 'adjustment',
      'itemized_deduction', 'federal_credit', 'form_8919', 'other'
    ));

CREATE OR REPLACE FUNCTION public.validate_tax_form_8919_source_artifact()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  source_row_matches boolean := false;
BEGIN
  IF NEW.source_record_table = 'tax_form_8919_recipient_facts' THEN
    IF NEW.source_kind <> 'form_8919' OR NEW.tax_year <> 2025 THEN
      RAISE EXCEPTION 'Form 8919 evidence must use the 2025 Form 8919 source category.';
    END IF;
    SELECT EXISTS (
      SELECT 1
      FROM public.tax_form_8919_recipient_facts r
      JOIN public.tax_profiles p ON p.id = r.tax_profile_id
      WHERE r.id = NEW.source_record_id
        AND r.tax_profile_id = NEW.tax_profile_id
        AND r.tax_year = NEW.tax_year
        AND r.filing_status = 'filed'
        AND p.tax_year = NEW.tax_year
    ) INTO source_row_matches;
    IF NOT source_row_matches THEN
      RAISE EXCEPTION 'Form 8919 evidence must link to a filed recipient fact row in the 2025 tax profile.';
    END IF;
  ELSIF NEW.source_kind = 'form_8919' THEN
    RAISE EXCEPTION 'Form 8919 evidence must link to a Form 8919 recipient fact row.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_form_8919_source_artifact() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_return_source_artifact_form8919_validate
  BEFORE INSERT ON public.tax_return_source_artifacts
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_form_8919_source_artifact();

CREATE TABLE public.tax_phase2_form8919_independent_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year = 2025),
  recipient_fact_id uuid NOT NULL REFERENCES public.tax_form_8919_recipient_facts(id) ON DELETE CASCADE,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE CASCADE,
  employer_page smallint NOT NULL CHECK (employer_page BETWEEN 1 AND 50),
  employer_line smallint NOT NULL CHECK (employer_line BETWEEN 1 AND 5),
  source_field text NOT NULL CHECK (source_field IN (
    'firm_name',
    'federal_identification_number',
    'reason_code',
    'irs_correspondence_date',
    'received_1099_misc_or_nec',
    'form_ss8_filed_by_return_date',
    'wages_without_fica_withholding_cents'
  )),
  reported_value_sha256 text NOT NULL CHECK (reported_value_sha256 ~ '^[0-9a-f]{64}$'),
  observed_value_sha256 text CHECK (observed_value_sha256 IS NULL OR observed_value_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  source_page smallint CHECK (source_page IS NULL OR source_page BETWEEN 1 AND 300),
  review_outcome text NOT NULL CHECK (review_outcome IN (
    'reviewer_matches_source', 'reviewer_conflicts_with_source', 'reviewer_unable_to_reconcile'
  )),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase2_form8919_observation_contract CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_value_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source' AND observed_value_sha256 = reported_value_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_value_sha256 IS NOT NULL
      AND observed_value_sha256 <> reported_value_sha256)
  )
);

CREATE INDEX tax_phase2_form8919_reviews_profile_year_idx
  ON public.tax_phase2_form8919_independent_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase2_form8919_reviews_fact_field_idx
  ON public.tax_phase2_form8919_independent_reviews (
    tax_profile_id, tax_year, recipient_fact_id, employer_page, employer_line, source_field, review_sequence DESC
  );
CREATE INDEX tax_phase2_form8919_reviews_artifact_idx
  ON public.tax_phase2_form8919_independent_reviews (source_artifact_id);

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_form8919_independent_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  owner_user_id uuid;
  profile_year integer;
  record_profile_id uuid;
  record_recipient text;
  record_filing_status text;
  artifact_matches boolean := false;
BEGIN
  SELECT p.user_id, p.tax_year, r.tax_profile_id, r.recipient, r.filing_status
    INTO owner_user_id, profile_year, record_profile_id, record_recipient, record_filing_status
  FROM public.tax_profiles p
  JOIN public.tax_form_8919_recipient_facts r ON r.tax_profile_id = p.id
  WHERE p.id = NEW.tax_profile_id AND r.id = NEW.recipient_fact_id;

  IF owner_user_id IS NULL OR record_profile_id IS DISTINCT FROM NEW.tax_profile_id
     OR profile_year <> NEW.tax_year OR record_filing_status <> 'filed'
     OR owner_user_id = NEW.reviewed_by THEN
    RAISE EXCEPTION 'Independent Form 8919 review requires a different reviewer and the exact owner tax-year filed row.';
  END IF;

  IF NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Independent Form 8919 review requires the separately assigned tax-reviewer role.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.tax_return_source_artifacts a
    JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.source_artifact_id
      AND a.tax_profile_id = NEW.tax_profile_id
      AND a.tax_year = NEW.tax_year
      AND a.source_record_table = 'tax_form_8919_recipient_facts'
      AND a.source_record_id = NEW.recipient_fact_id
      AND a.source_kind = 'form_8919'
      AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = owner_user_id
      AND d.user_id = owner_user_id
      AND d.checksum_sha256 = a.sha256_at_link
      AND a.sha256_at_link = NEW.source_document_sha256
  ) INTO artifact_matches;
  IF NOT artifact_matches THEN
    RAISE EXCEPTION 'Independent Form 8919 review must use the immutable source linked to this owner, row, and year.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.tax_form_8919_recipient_facts r
    CROSS JOIN LATERAL jsonb_array_elements(r.employers) employer(value)
    WHERE r.id = NEW.recipient_fact_id
      AND (employer.value->>'formPage')::smallint = NEW.employer_page
      AND (employer.value->>'lineNumber')::smallint = NEW.employer_line
  ) THEN
    RAISE EXCEPTION 'Independent Form 8919 review must identify an existing employer page and line.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tax_phase2_form8919_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Independent Form 8919 source reviews are append-only.';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_form8919_independent_review() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_form8919_reviews_validate
  BEFORE INSERT ON public.tax_phase2_form8919_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase2_form8919_independent_review();
REVOKE ALL ON FUNCTION public.reject_tax_phase2_form8919_review_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_form8919_reviews_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase2_form8919_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase2_form8919_review_mutation();

ALTER TABLE public.tax_phase2_form8919_independent_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase2_form8919_independent_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase2_form8919_independent_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase2_form8919_independent_reviews TO service_role;
CREATE POLICY tax_phase2_form8919_independent_reviews_select
  ON public.tax_phase2_form8919_independent_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase2_form8919_independent_reviews IS
  'Append-only independent tax-reviewer comparisons of filed Form 8919 employer facts against checksum-linked private evidence. Raw observations, including EIN/SSN values, are not retained. Matches do not determine worker status, IRS agreement, tax treatment, or calculation readiness.';
COMMENT ON COLUMN public.tax_phase2_form8919_independent_reviews.reported_value_sha256 IS
  'Digest of one saved Form 8919 employer field at review time; edits to the row make the latest comparison stale.';
COMMENT ON COLUMN public.tax_phase2_form8919_independent_reviews.observed_value_sha256 IS
  'Digest of the independent transcription from the linked source; raw text, dates, amounts, and identification numbers are not retained.';

NOTIFY pgrst, 'reload schema';
COMMIT;
