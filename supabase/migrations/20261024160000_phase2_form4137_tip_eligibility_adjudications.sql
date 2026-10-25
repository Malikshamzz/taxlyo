BEGIN;

-- Eligibility is adjudicated separately from the independent amount comparison.
-- These review rows are evidence only and can never grant calculation permission.
CREATE TABLE public.tax_phase2_form4137_tip_eligibility_adjudications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year IN (2025, 2026)),
  recipient_fact_id uuid NOT NULL REFERENCES public.tax_form_4137_recipient_facts(id) ON DELETE CASCADE,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE RESTRICT,
  recipient text NOT NULL CHECK (recipient IN ('primary', 'spouse')),
  employer_id text NOT NULL CHECK (char_length(employer_id) BETWEEN 1 AND 180),
  tip_fact_sha256 text NOT NULL CHECK (tip_fact_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  source_page smallint NOT NULL CHECK (source_page BETWEEN 1 AND 300),
  occupation_code text CHECK (occupation_code IS NULL OR occupation_code ~ '^[1-8][0-9]{2}$'),
  criteria jsonb NOT NULL CHECK (jsonb_typeof(criteria) = 'object'),
  adjudication_status text NOT NULL CHECK (adjudication_status IN ('eligible_candidate', 'ineligible', 'needs_review')),
  rule_package_version text NOT NULL CHECK (
    (tax_year = 2025 AND rule_package_version = '2025-section224-final-v1')
    OR (tax_year = 2026 AND rule_package_version = '2026-section224-draft-v1')
  ),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase2_form4137_tip_eligibility_criteria_shape CHECK (
    criteria - ARRAY[
      'occupationOnIrsList',
      'cashOrCashEquivalent',
      'receivedFromCustomerOrTipSharing',
      'voluntaryWithoutNonpaymentConsequence',
      'notSubjectToNegotiation',
      'customerOrPayorDeterminedAmount',
      'serviceChargeRuleSatisfied',
      'reportedOnPermittedStatementOrForm4137',
      'notFromProhibitedService'
    ]::text[] = '{}'::jsonb
    AND criteria ?& ARRAY[
      'occupationOnIrsList',
      'cashOrCashEquivalent',
      'receivedFromCustomerOrTipSharing',
      'voluntaryWithoutNonpaymentConsequence',
      'notSubjectToNegotiation',
      'customerOrPayorDeterminedAmount',
      'serviceChargeRuleSatisfied',
      'reportedOnPermittedStatementOrForm4137',
      'notFromProhibitedService'
    ]::text[]
    AND jsonb_typeof(criteria->'occupationOnIrsList') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'cashOrCashEquivalent') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'receivedFromCustomerOrTipSharing') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'voluntaryWithoutNonpaymentConsequence') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'notSubjectToNegotiation') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'customerOrPayorDeterminedAmount') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'serviceChargeRuleSatisfied') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'reportedOnPermittedStatementOrForm4137') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'notFromProhibitedService') IN ('boolean', 'null')
  ),
  CONSTRAINT tax_phase2_form4137_tip_eligibility_status_matches_criteria CHECK (
    (
      adjudication_status = 'eligible_candidate'
      AND occupation_code IS NOT NULL
      AND criteria->>'occupationOnIrsList' = 'true'
      AND criteria->>'cashOrCashEquivalent' = 'true'
      AND criteria->>'receivedFromCustomerOrTipSharing' = 'true'
      AND criteria->>'voluntaryWithoutNonpaymentConsequence' = 'true'
      AND criteria->>'notSubjectToNegotiation' = 'true'
      AND criteria->>'customerOrPayorDeterminedAmount' = 'true'
      AND criteria->>'serviceChargeRuleSatisfied' = 'true'
      AND criteria->>'reportedOnPermittedStatementOrForm4137' = 'true'
      AND criteria->>'notFromProhibitedService' = 'true'
    )
    OR (
      adjudication_status = 'ineligible'
      AND (
        criteria->>'occupationOnIrsList' = 'false'
        OR criteria->>'cashOrCashEquivalent' = 'false'
        OR criteria->>'receivedFromCustomerOrTipSharing' = 'false'
        OR criteria->>'voluntaryWithoutNonpaymentConsequence' = 'false'
        OR criteria->>'notSubjectToNegotiation' = 'false'
        OR criteria->>'customerOrPayorDeterminedAmount' = 'false'
        OR criteria->>'serviceChargeRuleSatisfied' = 'false'
        OR criteria->>'reportedOnPermittedStatementOrForm4137' = 'false'
        OR criteria->>'notFromProhibitedService' = 'false'
      )
    )
    OR (
      adjudication_status = 'needs_review'
      AND (
        occupation_code IS NULL
        OR criteria->>'occupationOnIrsList' IS NULL
        OR criteria->>'occupationOnIrsList' = 'null'
        OR criteria->>'cashOrCashEquivalent' IS NULL
        OR criteria->>'cashOrCashEquivalent' = 'null'
        OR criteria->>'receivedFromCustomerOrTipSharing' IS NULL
        OR criteria->>'receivedFromCustomerOrTipSharing' = 'null'
        OR criteria->>'voluntaryWithoutNonpaymentConsequence' IS NULL
        OR criteria->>'voluntaryWithoutNonpaymentConsequence' = 'null'
        OR criteria->>'notSubjectToNegotiation' IS NULL
        OR criteria->>'notSubjectToNegotiation' = 'null'
        OR criteria->>'customerOrPayorDeterminedAmount' IS NULL
        OR criteria->>'customerOrPayorDeterminedAmount' = 'null'
        OR criteria->>'serviceChargeRuleSatisfied' IS NULL
        OR criteria->>'serviceChargeRuleSatisfied' = 'null'
        OR criteria->>'reportedOnPermittedStatementOrForm4137' IS NULL
        OR criteria->>'reportedOnPermittedStatementOrForm4137' = 'null'
        OR criteria->>'notFromProhibitedService' IS NULL
        OR criteria->>'notFromProhibitedService' = 'null'
      )
    )
  )
);

CREATE INDEX tax_phase2_form4137_tip_eligibility_profile_year_idx
  ON public.tax_phase2_form4137_tip_eligibility_adjudications (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase2_form4137_tip_eligibility_fact_employer_idx
  ON public.tax_phase2_form4137_tip_eligibility_adjudications (
    recipient_fact_id, source_artifact_id, recipient, employer_id, review_sequence DESC
  );

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_form4137_tip_eligibility_adjudication()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  owner_user_id uuid;
  profile_year integer;
  fact_matches boolean := false;
  artifact_matches boolean := false;
BEGIN
  SELECT p.user_id, p.tax_year INTO owner_user_id, profile_year
  FROM public.tax_profiles p
  WHERE p.id = NEW.tax_profile_id;
  IF owner_user_id IS NULL OR profile_year <> NEW.tax_year OR owner_user_id = NEW.reviewed_by THEN
    RAISE EXCEPTION 'Tip eligibility adjudication requires a different reviewer and the exact owner tax-year profile.';
  END IF;
  IF NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Tip eligibility adjudication requires the tax-reviewer role.';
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
        WHEN (employer.value->>'qualifiedUnreportedTipsCents') !~ '^[1-9][0-9]*$' THEN false
        ELSE (employer.value->>'qualifiedUnreportedTipsCents')::numeric <= 9007199254740991
      END
  ) INTO fact_matches;
  IF NOT fact_matches THEN
    RAISE EXCEPTION 'Tip eligibility adjudication must bind to an exact positive current Form 4137 employer fact.';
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
    RAISE EXCEPTION 'Tip eligibility adjudication must use the private source linked to this owner, facts row, and tax year.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_form4137_tip_eligibility_adjudication()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_form4137_tip_eligibility_validate
  BEFORE INSERT ON public.tax_phase2_form4137_tip_eligibility_adjudications
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase2_form4137_tip_eligibility_adjudication();

CREATE OR REPLACE FUNCTION public.reject_tax_phase2_form4137_tip_eligibility_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Form 4137 tip eligibility adjudications are append-only.';
END;
$$;

REVOKE ALL ON FUNCTION public.reject_tax_phase2_form4137_tip_eligibility_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_form4137_tip_eligibility_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase2_form4137_tip_eligibility_adjudications
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase2_form4137_tip_eligibility_mutation();

ALTER TABLE public.tax_phase2_form4137_tip_eligibility_adjudications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase2_form4137_tip_eligibility_adjudications
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase2_form4137_tip_eligibility_adjudications TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase2_form4137_tip_eligibility_adjudications TO service_role;

CREATE POLICY tax_phase2_form4137_tip_eligibility_select
  ON public.tax_phase2_form4137_tip_eligibility_adjudications
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase2_form4137_tip_eligibility_adjudications IS
  'Append-only independent source-bound review of Form 4137 qualified-tip statutory criteria. Eligible candidates are evidence only and never grant calculation permission; 2026 rows remain draft-only.';
COMMENT ON COLUMN public.tax_phase2_form4137_tip_eligibility_adjudications.criteria IS
  'Reviewer findings for the year-specific Section 224 criteria. A null value means unresolved; no criterion is inferred from taxpayer-entered eligibility flags.';

NOTIFY pgrst, 'reload schema';
COMMIT;
