BEGIN;

-- W-2 qualified tips need their own supporting statement or payroll source.
-- A Form W-2 aggregate-box match is not the same fact as a qualified-tip amount.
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
      'taxpayer_identity', 'w2', 'w2_qualified_tip', '1099', 'schedule_c', 'adjustment',
      'itemized_deduction', 'federal_credit', 'form_8919', 'form_4137_qualified_tip',
      'schedule1a_magi', 'other'
    ));

CREATE OR REPLACE FUNCTION public.validate_tax_return_w2_qualified_tip_source_artifact()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  actor_user_id uuid;
  source_row_matches boolean := false;
BEGIN
  IF NEW.source_kind <> 'w2_qualified_tip' THEN
    RETURN NEW;
  END IF;
  actor_user_id := CASE
    WHEN auth.role() = 'service_role' THEN NEW.created_by
    ELSE auth.uid()
  END;
  IF NEW.source_record_table <> 'tax_w2_records' OR NEW.tax_year NOT IN (2025, 2026) THEN
    RAISE EXCEPTION 'W-2 qualified-tip source evidence is limited to exact 2025 or draft-only 2026 Form W-2 records.';
  END IF;
  SELECT EXISTS (
    SELECT 1
    FROM public.tax_w2_records w
    JOIN public.income_sources i ON i.id = w.income_source_id
    JOIN public.tax_profiles p ON p.id = w.tax_profile_id
    WHERE w.id = NEW.source_record_id
      AND w.tax_profile_id = NEW.tax_profile_id
      AND i.tax_profile_id = NEW.tax_profile_id
      AND i.tax_year_earned = NEW.tax_year
      AND p.user_id = actor_user_id
      AND p.tax_year = NEW.tax_year
  ) INTO source_row_matches;
  IF NOT COALESCE(source_row_matches, false) THEN
    RAISE EXCEPTION 'W-2 qualified-tip evidence must link to the authenticated owner’s exact tax-year Form W-2 row.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_return_w2_qualified_tip_source_artifact()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_return_source_artifacts_w2_qualified_tip_validate
  BEFORE INSERT ON public.tax_return_source_artifacts
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_return_w2_qualified_tip_source_artifact();

-- One separately linked tip-support package per W-2 prevents competing source
-- documents from producing multiple independent adjudications for one amount.
CREATE UNIQUE INDEX tax_w2_qualified_tip_single_source_idx
  ON public.tax_return_source_artifacts (tax_year, source_record_id)
  WHERE source_record_table = 'tax_w2_records'
    AND source_kind = 'w2_qualified_tip';

CREATE TABLE public.tax_phase2_w2_tip_eligibility_adjudications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year IN (2025, 2026)),
  w2_record_id uuid NOT NULL REFERENCES public.tax_w2_records(id) ON DELETE CASCADE,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE RESTRICT,
  tip_fact_sha256 text NOT NULL CHECK (tip_fact_sha256 ~ '^[0-9a-f]{64}$'),
  reported_amount_sha256 text NOT NULL CHECK (reported_amount_sha256 ~ '^[0-9a-f]{64}$'),
  observed_amount_sha256 text CHECK (observed_amount_sha256 IS NULL OR observed_amount_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  source_page smallint NOT NULL CHECK (source_page BETWEEN 1 AND 300),
  occupation_code text CHECK (occupation_code IS NULL OR occupation_code ~ '^\d{3}$'),
  criteria jsonb NOT NULL CHECK (
    jsonb_typeof(criteria) = 'object'
    AND criteria - ARRAY[
      'occupationOnIrsList', 'cashOrCashEquivalent', 'receivedFromCustomerOrTipSharing',
      'voluntaryWithoutNonpaymentConsequence', 'notSubjectToNegotiation',
      'customerOrPayorDeterminedAmount', 'serviceChargeRuleSatisfied',
      'reportedOnPermittedStatementOrForm4137', 'notFromProhibitedService'
    ] = '{}'::jsonb
    AND criteria ?& ARRAY[
      'occupationOnIrsList', 'cashOrCashEquivalent', 'receivedFromCustomerOrTipSharing',
      'voluntaryWithoutNonpaymentConsequence', 'notSubjectToNegotiation',
      'customerOrPayorDeterminedAmount', 'serviceChargeRuleSatisfied',
      'reportedOnPermittedStatementOrForm4137', 'notFromProhibitedService'
    ]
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
  amount_review_outcome text NOT NULL CHECK (amount_review_outcome IN (
    'reviewer_matches_source', 'reviewer_conflicts_with_source', 'reviewer_unable_to_reconcile'
  )),
  adjudication_status text NOT NULL CHECK (adjudication_status IN (
    'eligible_candidate', 'ineligible', 'needs_review'
  )),
  rule_package_version text NOT NULL CHECK (rule_package_version IN (
    '2025-section224-final-v1', '2026-section224-draft-v1'
  )),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase2_w2_tip_amount_observation_contract CHECK (
    (amount_review_outcome = 'reviewer_unable_to_reconcile' AND observed_amount_sha256 IS NULL)
    OR (amount_review_outcome = 'reviewer_matches_source' AND observed_amount_sha256 = reported_amount_sha256)
    OR (amount_review_outcome = 'reviewer_conflicts_with_source'
      AND observed_amount_sha256 IS NOT NULL
      AND observed_amount_sha256 <> reported_amount_sha256)
  )
);

CREATE INDEX tax_phase2_w2_tip_adjudications_profile_year_idx
  ON public.tax_phase2_w2_tip_eligibility_adjudications (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase2_w2_tip_adjudications_record_idx
  ON public.tax_phase2_w2_tip_eligibility_adjudications (
    tax_profile_id, tax_year, w2_record_id, source_artifact_id, review_sequence DESC
  );

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_w2_tip_eligibility_adjudication()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  owner_user_id uuid;
  profile_year integer;
  record_profile_id uuid;
  income_profile_id uuid;
  income_tax_year integer;
  artifact_matches boolean := false;
BEGIN
  SELECT p.user_id, p.tax_year, w.tax_profile_id, i.tax_profile_id, i.tax_year_earned
    INTO owner_user_id, profile_year, record_profile_id, income_profile_id, income_tax_year
  FROM public.tax_profiles p
  JOIN public.tax_w2_records w ON w.tax_profile_id = p.id
  JOIN public.income_sources i ON i.id = w.income_source_id
  WHERE p.id = NEW.tax_profile_id AND w.id = NEW.w2_record_id;

  IF owner_user_id IS NULL OR record_profile_id IS DISTINCT FROM NEW.tax_profile_id
     OR income_profile_id IS DISTINCT FROM NEW.tax_profile_id
     OR profile_year <> NEW.tax_year OR income_tax_year <> NEW.tax_year
     OR owner_user_id = NEW.reviewed_by THEN
    RAISE EXCEPTION 'Independent W-2 tip review requires a different reviewer and the exact owner tax-year W-2 row.';
  END IF;
  IF NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Independent W-2 tip review requires the separately assigned tax-reviewer role.';
  END IF;
  SELECT EXISTS (
    SELECT 1
    FROM public.tax_return_source_artifacts a
    JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.source_artifact_id
      AND a.tax_profile_id = NEW.tax_profile_id
      AND a.tax_year = NEW.tax_year
      AND a.source_record_table = 'tax_w2_records'
      AND a.source_record_id = NEW.w2_record_id
      AND a.source_kind = 'w2_qualified_tip'
      AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = owner_user_id
      AND d.user_id = owner_user_id
      AND d.checksum_sha256 = a.sha256_at_link
      AND a.sha256_at_link = NEW.source_document_sha256
  ) INTO artifact_matches;
  IF NOT artifact_matches THEN
    RAISE EXCEPTION 'Independent W-2 tip review must use the checksum-linked tip-support source for this owner, W-2 row, and year.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tax_phase2_w2_tip_adjudication_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Independent W-2 qualified-tip adjudications are append-only.';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_w2_tip_eligibility_adjudication()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reject_tax_phase2_w2_tip_adjudication_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_w2_tip_adjudications_validate
  BEFORE INSERT ON public.tax_phase2_w2_tip_eligibility_adjudications
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase2_w2_tip_eligibility_adjudication();
CREATE TRIGGER tr_tax_phase2_w2_tip_adjudications_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase2_w2_tip_eligibility_adjudications
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase2_w2_tip_adjudication_mutation();

ALTER TABLE public.tax_phase2_w2_tip_eligibility_adjudications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase2_w2_tip_eligibility_adjudications FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase2_w2_tip_eligibility_adjudications TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase2_w2_tip_eligibility_adjudications TO service_role;
CREATE POLICY tax_phase2_w2_tip_adjudications_select
  ON public.tax_phase2_w2_tip_eligibility_adjudications
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase2_w2_tip_eligibility_adjudications IS
  'Append-only independent W-2 qualified-tip amount and statutory-criteria reviews tied to the exact saved tip lines and a checksum-bound supporting source. Eligible candidates never authorize calculation by themselves.';
COMMENT ON COLUMN public.tax_phase2_w2_tip_eligibility_adjudications.tip_fact_sha256 IS
  'Digest of the exact owner/year/W-2 identity, Box 7 amount, and saved qualified-tip line amounts and self-attestations at review time.';
COMMENT ON COLUMN public.tax_phase2_w2_tip_eligibility_adjudications.reported_amount_sha256 IS
  'Digest of the saved qualified-tip amount; raw observed amounts are not retained.';

NOTIFY pgrst, 'reload schema';
COMMIT;
