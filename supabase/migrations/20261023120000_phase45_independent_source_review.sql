BEGIN;

-- Phase 4/5 source-field comparisons are append-only evidence. A matching
-- value is not an eligibility decision and never authorizes calculation.
CREATE TABLE public.tax_phase45_independent_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  source_record_table text NOT NULL CHECK (source_record_table IN (
    'tax_ira_contributions',
    'tax_hsa_contributions',
    'tax_student_loan_interest',
    'tax_self_employed_insurance',
    'tax_self_employed_retirement',
    'tax_educator_expenses',
    'tax_other_adjustments',
    'tax_medical_expenses',
    'tax_salt_facts',
    'tax_mortgage_interest',
    'tax_charitable_contributions',
    'tax_casualty_losses',
    'tax_investment_interest',
    'tax_other_itemized_deductions',
    'tax_itemized_return_facts'
  )),
  source_record_id uuid NOT NULL,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE CASCADE,
  source_field text NOT NULL CHECK (char_length(source_field) BETWEEN 1 AND 100),
  reported_value_sha256 text NOT NULL CHECK (reported_value_sha256 ~ '^[0-9a-f]{64}$'),
  observed_value_sha256 text CHECK (observed_value_sha256 IS NULL OR observed_value_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  source_page smallint CHECK (source_page IS NULL OR source_page BETWEEN 1 AND 300),
  review_outcome text NOT NULL CHECK (review_outcome IN (
    'reviewer_matches_source',
    'reviewer_conflicts_with_source',
    'reviewer_unable_to_reconcile'
  )),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase45_review_observation_contract CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_value_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source' AND observed_value_sha256 = reported_value_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_value_sha256 IS NOT NULL
      AND observed_value_sha256 <> reported_value_sha256)
  )
);

CREATE INDEX tax_phase45_reviews_profile_year_idx
  ON public.tax_phase45_independent_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase45_reviews_record_field_idx
  ON public.tax_phase45_independent_reviews (
    tax_profile_id, tax_year, source_record_table, source_record_id,
    source_field, source_artifact_id, review_sequence DESC
  );
CREATE INDEX tax_phase45_reviews_artifact_idx
  ON public.tax_phase45_independent_reviews (source_artifact_id);

CREATE OR REPLACE FUNCTION public.phase45_source_field_is_allowed(table_name text, field_name text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE table_name
    WHEN 'tax_ira_contributions' THEN field_name = ANY (ARRAY[
      'recipient', 'contribution_amount_cents', 'is_covered_by_employer_plan',
      'spouse_is_covered_by_employer_plan', 'is_spousal_ira', 'is_recharacterized',
      'nondeductible_basis_cents'
    ])
    WHEN 'tax_hsa_contributions' THEN field_name = ANY (ARRAY[
      'recipient', 'coverage_type', 'self_funded_contribution_cents',
      'employer_contribution_cents', 'eligible_months_count', 'is_enrolled_in_medicare',
      'has_disqualifying_non_hdhp_coverage'
    ])
    WHEN 'tax_student_loan_interest' THEN field_name = ANY (ARRAY[
      'interest_paid_cents', 'is_qualifying_borrower', 'is_qualified_student_loan',
      'paid_by_third_party_non_dependent'
    ])
    WHEN 'tax_self_employed_insurance' THEN field_name = ANY (ARRAY[
      'annual_premium_paid_cents', 'eligible_months_count',
      'taxpayer_or_spouse_eligible_for_employer_plan', 'policy_type'
    ])
    WHEN 'tax_self_employed_retirement' THEN field_name = ANY (ARRAY[
      'plan_type', 'sep_ira_contribution_cents', 'solo_401k_elective_deferral_cents',
      'solo_401k_employer_profit_sharing_cents'
    ])
    WHEN 'tax_educator_expenses' THEN field_name = ANY (ARRAY[
      'recipient', 'qualified_expenses_cents', 'non_qualified_expenses_cents',
      'meets_k12_hours_requirement'
    ])
    WHEN 'tax_other_adjustments' THEN field_name = ANY (ARRAY[
      'early_withdrawal_penalty_cents', 'alimony_paid_cents', 'alimony_agreement_date',
      'military_reservist_travel_cents', 'armed_forces_moving_expenses_cents'
    ])
    WHEN 'tax_medical_expenses' THEN field_name = ANY (ARRAY[
      'recipient', 'qualified_expenses_cents', 'reimbursements_cents',
      'amount_already_deducted_or_excluded_cents', 'is_qualified_expense',
      'recipient_eligibility_verified', 'payment_and_reimbursement_timing_verified', 'description'
    ])
    WHEN 'tax_salt_facts' THEN field_name = ANY (ARRAY[
      'state_income_tax_cents', 'local_income_tax_cents', 'real_property_tax_cents',
      'personal_property_tax_cents', 'itemized_eligibility_verified',
      'using_sales_tax_election', 'state_and_local_sales_tax_cents',
      'modified_adjusted_gross_income_cents'
    ])
    WHEN 'tax_mortgage_interest' THEN field_name = ANY (ARRAY[
      'debt_outstanding_average_cents', 'annual_interest_paid_cents',
      'debt_classification', 'is_qualified_home', 'lender_name'
    ])
    WHEN 'tax_charitable_contributions' THEN field_name = ANY (ARRAY[
      'amount_cents', 'contribution_type', 'recipient_type', 'recipient_name',
      'has_written_acknowledgment', 'has_required_substantiation',
      'non_cash_valuation_and_condition_verified', 'recipient_eligibility_verified',
      'contribution_timing_verified', 'reported_prior_year_carryover_cents'
    ])
    WHEN 'tax_casualty_losses' THEN field_name = ANY (ARRAY[
      'gross_loss_cents', 'insurance_reimbursement_cents', 'loss_computation_verified',
      'reimbursement_recovery_facts_verified', 'is_federally_declared_disaster_area',
      'is_state_declared_disaster_area', 'is_qualified_disaster',
      'disaster_declaration_number', 'event_description'
    ])
    WHEN 'tax_investment_interest' THEN field_name = ANY (ARRAY[
      'interest_paid_cents', 'net_investment_income_cents',
      'form_4952_computation_verified', 'prior_year_carryforward_cents'
    ])
    WHEN 'tax_other_itemized_deductions' THEN field_name = ANY (ARRAY[
      'amount_cents', 'category', 'documentation_verified', 'description'
    ])
    WHEN 'tax_itemized_return_facts' THEN field_name = ANY (ARRAY[
      'noncash_form_8283_verification_status', 'noncash_form_8283_verification_reference',
      'standard_deduction_eligibility_status', 'standard_deduction_eligibility_reference'
    ])
    ELSE false
  END;
$$;

CREATE OR REPLACE FUNCTION public.validate_tax_phase45_independent_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  owner_user_id uuid;
  profile_year integer;
  record_profile_id uuid;
  record_year integer;
  record_business_id uuid;
  expected_source_kind text;
  artifact_matches boolean := false;
BEGIN
  IF NOT public.phase45_source_field_is_allowed(NEW.source_record_table, NEW.source_field) THEN
    RAISE EXCEPTION 'Phase 4/5 independent review field is not in the source table allowlist.';
  END IF;

  expected_source_kind := CASE
    WHEN NEW.source_record_table IN (
      'tax_ira_contributions', 'tax_hsa_contributions', 'tax_student_loan_interest',
      'tax_self_employed_insurance', 'tax_self_employed_retirement',
      'tax_educator_expenses', 'tax_other_adjustments'
    ) THEN 'adjustment'
    ELSE 'itemized_deduction'
  END;

  SELECT p.user_id, p.tax_year
    INTO owner_user_id, profile_year
  FROM public.tax_profiles p
  WHERE p.id = NEW.tax_profile_id;

  EXECUTE format(
    'SELECT tax_profile_id, tax_year FROM public.%I WHERE id = $1',
    NEW.source_record_table
  ) INTO record_profile_id, record_year USING NEW.source_record_id;

  IF owner_user_id IS NULL
     OR profile_year <> NEW.tax_year
     OR record_profile_id IS DISTINCT FROM NEW.tax_profile_id
     OR record_year <> NEW.tax_year
     OR owner_user_id = NEW.reviewed_by THEN
    RAISE EXCEPTION 'Phase 4/5 review requires a different reviewer and the exact owner tax-year fact row.';
  END IF;

  IF NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Phase 4/5 independent review requires the separately assigned tax-reviewer role.';
  END IF;

  IF NEW.source_record_table IN ('tax_self_employed_insurance', 'tax_self_employed_retirement') THEN
    EXECUTE format('SELECT business_id FROM public.%I WHERE id = $1', NEW.source_record_table)
      INTO record_business_id USING NEW.source_record_id;
    IF record_business_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.tax_businesses b
      WHERE b.id = record_business_id
        AND b.tax_profile_id = NEW.tax_profile_id
        AND b.tax_year = NEW.tax_year
    ) THEN
      RAISE EXCEPTION 'Phase 4 business-linked adjustment must reference the same owner and tax year.';
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.tax_return_source_artifacts a
    JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.source_artifact_id
      AND a.tax_profile_id = NEW.tax_profile_id
      AND a.tax_year = NEW.tax_year
      AND a.source_record_table = NEW.source_record_table
      AND a.source_record_id = NEW.source_record_id
      AND a.source_kind = expected_source_kind
      AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = owner_user_id
      AND d.user_id = owner_user_id
      AND d.checksum_sha256 = a.sha256_at_link
      AND a.sha256_at_link = NEW.source_document_sha256
  ) INTO artifact_matches;
  IF NOT artifact_matches THEN
    RAISE EXCEPTION 'Phase 4/5 review must use the immutable source linked to this owner, fact, and year.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tax_phase45_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Independent Phase 4/5 source reviews are append-only.';
END;
$$;

REVOKE ALL ON FUNCTION public.phase45_source_field_is_allowed(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.phase45_source_field_is_allowed(text, text) TO service_role;
REVOKE ALL ON FUNCTION public.validate_tax_phase45_independent_review() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reject_tax_phase45_review_mutation() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER tr_tax_phase45_independent_reviews_validate
  BEFORE INSERT ON public.tax_phase45_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase45_independent_review();
CREATE TRIGGER tr_tax_phase45_independent_reviews_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase45_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase45_review_mutation();

ALTER TABLE public.tax_phase45_independent_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase45_independent_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase45_independent_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase45_independent_reviews TO service_role;

CREATE POLICY tax_phase45_independent_reviews_select
  ON public.tax_phase45_independent_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase45_independent_reviews IS
  'Append-only Phase 4/5 source-field comparisons recorded by a separate tax reviewer. Digests and outcomes are evidence only; they do not establish eligibility, tax treatment, line reconciliation, or calculation readiness.';
COMMENT ON COLUMN public.tax_phase45_independent_reviews.reported_value_sha256 IS
  'Digest of the persisted reported Phase 4/5 field at review time; edits to the source row make the comparison stale.';
COMMENT ON COLUMN public.tax_phase45_independent_reviews.observed_value_sha256 IS
  'Digest of the value independently transcribed from the linked document; raw observations are not retained.';

NOTIFY pgrst, 'reload schema';

COMMIT;
