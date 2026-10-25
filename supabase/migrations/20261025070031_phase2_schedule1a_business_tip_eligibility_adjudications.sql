BEGIN;

-- This separate ledger records independent source-based eligibility findings
-- for self-employed tips. It never authorizes a tax calculation. 2024 is not
-- applicable; 2025 has final-return instructions; 2026 remains draft-only.
CREATE TABLE public.tax_phase2_schedule1a_business_tip_eligibility_adjudications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year IN (2025, 2026)),
  business_id uuid NOT NULL REFERENCES public.tax_businesses(id) ON DELETE RESTRICT,
  inventory_attestation_id uuid NOT NULL REFERENCES public.tax_phase2_schedule1a_business_tip_inventory_attestations(id) ON DELETE RESTRICT,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE RESTRICT,
  recipient text NOT NULL CHECK (recipient IN ('primary', 'spouse')),
  business_tip_fact_sha256 text NOT NULL CHECK (business_tip_fact_sha256 ~ '^[0-9a-f]{64}$'),
  inventory_sha256 text NOT NULL CHECK (inventory_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  source_page smallint NOT NULL CHECK (source_page BETWEEN 1 AND 300),
  occupation_code text CHECK (occupation_code IS NULL OR occupation_code ~ '^[1-8][0-9]{2}$'),
  criteria jsonb NOT NULL CHECK (jsonb_typeof(criteria) = 'object'),
  net_income_limit_cents bigint CHECK (
    net_income_limit_cents IS NULL
    OR net_income_limit_cents BETWEEN 0 AND 9007199254740991
  ),
  adjudication_status text NOT NULL CHECK (adjudication_status IN (
    'eligible_candidate', 'ineligible', 'needs_review', 'draft_only'
  )),
  rule_package_version text NOT NULL CHECK (
    (tax_year = 2025 AND rule_package_version = '2025-section224-business-tip-review-v1')
    OR (tax_year = 2026 AND rule_package_version = '2026-draft-section224-business-tip-review-v1')
  ),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase2_business_tip_eligibility_criteria_shape CHECK (
    criteria - ARRAY[
      'occupationOnIrsList',
      'cashOrCashEquivalent',
      'receivedFromCustomer',
      'voluntaryWithoutNonpaymentConsequence',
      'notSubjectToNegotiation',
      'customerOrPayorDeterminedAmount',
      'serviceChargeRuleSatisfied',
      'reportedOnPermittedStatement',
      'sourceRecordsSupportTipAmount',
      'notFromProhibitedService',
      'specifiedServiceTradeOrBusinessRuleSatisfied',
      'allocableDeductionsSupported'
    ]::text[] = '{}'::jsonb
    AND criteria ?& ARRAY[
      'occupationOnIrsList',
      'cashOrCashEquivalent',
      'receivedFromCustomer',
      'voluntaryWithoutNonpaymentConsequence',
      'notSubjectToNegotiation',
      'customerOrPayorDeterminedAmount',
      'serviceChargeRuleSatisfied',
      'reportedOnPermittedStatement',
      'sourceRecordsSupportTipAmount',
      'notFromProhibitedService',
      'specifiedServiceTradeOrBusinessRuleSatisfied',
      'allocableDeductionsSupported'
    ]::text[]
    AND jsonb_typeof(criteria->'occupationOnIrsList') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'cashOrCashEquivalent') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'receivedFromCustomer') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'voluntaryWithoutNonpaymentConsequence') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'notSubjectToNegotiation') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'customerOrPayorDeterminedAmount') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'serviceChargeRuleSatisfied') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'reportedOnPermittedStatement') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'sourceRecordsSupportTipAmount') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'notFromProhibitedService') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'specifiedServiceTradeOrBusinessRuleSatisfied') IN ('boolean', 'null')
    AND jsonb_typeof(criteria->'allocableDeductionsSupported') IN ('boolean', 'null')
  ),
  CONSTRAINT tax_phase2_business_tip_eligibility_status_matches_criteria CHECK (
    (
      tax_year = 2025
      AND adjudication_status = 'eligible_candidate'
      AND occupation_code IS NOT NULL
      AND net_income_limit_cents IS NOT NULL
      AND criteria->>'occupationOnIrsList' = 'true'
      AND criteria->>'cashOrCashEquivalent' = 'true'
      AND criteria->>'receivedFromCustomer' = 'true'
      AND criteria->>'voluntaryWithoutNonpaymentConsequence' = 'true'
      AND criteria->>'notSubjectToNegotiation' = 'true'
      AND criteria->>'customerOrPayorDeterminedAmount' = 'true'
      AND criteria->>'serviceChargeRuleSatisfied' = 'true'
      AND criteria->>'reportedOnPermittedStatement' = 'true'
      AND criteria->>'sourceRecordsSupportTipAmount' = 'true'
      AND criteria->>'notFromProhibitedService' = 'true'
      AND criteria->>'specifiedServiceTradeOrBusinessRuleSatisfied' = 'true'
      AND criteria->>'allocableDeductionsSupported' = 'true'
    )
    OR (
      tax_year = 2025
      AND adjudication_status = 'ineligible'
      AND (
        criteria->>'occupationOnIrsList' = 'false'
        OR criteria->>'cashOrCashEquivalent' = 'false'
        OR criteria->>'receivedFromCustomer' = 'false'
        OR criteria->>'voluntaryWithoutNonpaymentConsequence' = 'false'
        OR criteria->>'notSubjectToNegotiation' = 'false'
        OR criteria->>'customerOrPayorDeterminedAmount' = 'false'
        OR criteria->>'serviceChargeRuleSatisfied' = 'false'
        OR criteria->>'reportedOnPermittedStatement' = 'false'
        OR criteria->>'sourceRecordsSupportTipAmount' = 'false'
        OR criteria->>'notFromProhibitedService' = 'false'
        OR criteria->>'specifiedServiceTradeOrBusinessRuleSatisfied' = 'false'
        OR criteria->>'allocableDeductionsSupported' = 'false'
      )
    )
    OR (
      tax_year = 2025
      AND adjudication_status = 'needs_review'
      AND NOT (
        criteria->>'occupationOnIrsList' = 'false'
        OR criteria->>'cashOrCashEquivalent' = 'false'
        OR criteria->>'receivedFromCustomer' = 'false'
        OR criteria->>'voluntaryWithoutNonpaymentConsequence' = 'false'
        OR criteria->>'notSubjectToNegotiation' = 'false'
        OR criteria->>'customerOrPayorDeterminedAmount' = 'false'
        OR criteria->>'serviceChargeRuleSatisfied' = 'false'
        OR criteria->>'reportedOnPermittedStatement' = 'false'
        OR criteria->>'sourceRecordsSupportTipAmount' = 'false'
        OR criteria->>'notFromProhibitedService' = 'false'
        OR criteria->>'specifiedServiceTradeOrBusinessRuleSatisfied' = 'false'
        OR criteria->>'allocableDeductionsSupported' = 'false'
      )
      AND (
        occupation_code IS NULL
        OR net_income_limit_cents IS NULL
        OR criteria->>'occupationOnIrsList' IS NULL OR criteria->>'occupationOnIrsList' = 'null'
        OR criteria->>'cashOrCashEquivalent' IS NULL OR criteria->>'cashOrCashEquivalent' = 'null'
        OR criteria->>'receivedFromCustomer' IS NULL OR criteria->>'receivedFromCustomer' = 'null'
        OR criteria->>'voluntaryWithoutNonpaymentConsequence' IS NULL OR criteria->>'voluntaryWithoutNonpaymentConsequence' = 'null'
        OR criteria->>'notSubjectToNegotiation' IS NULL OR criteria->>'notSubjectToNegotiation' = 'null'
        OR criteria->>'customerOrPayorDeterminedAmount' IS NULL OR criteria->>'customerOrPayorDeterminedAmount' = 'null'
        OR criteria->>'serviceChargeRuleSatisfied' IS NULL OR criteria->>'serviceChargeRuleSatisfied' = 'null'
        OR criteria->>'reportedOnPermittedStatement' IS NULL OR criteria->>'reportedOnPermittedStatement' = 'null'
        OR criteria->>'sourceRecordsSupportTipAmount' IS NULL OR criteria->>'sourceRecordsSupportTipAmount' = 'null'
        OR criteria->>'notFromProhibitedService' IS NULL OR criteria->>'notFromProhibitedService' = 'null'
        OR criteria->>'specifiedServiceTradeOrBusinessRuleSatisfied' IS NULL OR criteria->>'specifiedServiceTradeOrBusinessRuleSatisfied' = 'null'
        OR criteria->>'allocableDeductionsSupported' IS NULL OR criteria->>'allocableDeductionsSupported' = 'null'
      )
    )
    OR (tax_year = 2026 AND adjudication_status = 'draft_only')
  )
);

CREATE INDEX tax_phase2_business_tip_eligibility_profile_year_idx
  ON public.tax_phase2_schedule1a_business_tip_eligibility_adjudications
    (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase2_business_tip_eligibility_business_idx
  ON public.tax_phase2_schedule1a_business_tip_eligibility_adjudications
    (tax_profile_id, tax_year, business_id, review_sequence DESC);

CREATE OR REPLACE FUNCTION public.validate_phase2_business_tip_eligibility_adjudication()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year smallint;
  business_recipient text;
  inventory_matches boolean := false;
  source_matches boolean := false;
BEGIN
  SELECT user_id, tax_year INTO profile_owner_id, profile_year
    FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF profile_owner_id IS NULL OR profile_year <> NEW.tax_year
     OR NEW.tax_year NOT IN (2025, 2026) THEN
    RAISE EXCEPTION 'Business-tip eligibility review must target the exact 2025 or 2026 taxpayer profile.';
  END IF;
  IF NEW.reviewed_by = profile_owner_id THEN
    RAISE EXCEPTION 'Business-tip eligibility must be adjudicated by a reviewer other than the taxpayer.';
  END IF;

  SELECT recipient INTO business_recipient FROM public.tax_businesses
   WHERE id = NEW.business_id AND tax_profile_id = NEW.tax_profile_id AND tax_year = NEW.tax_year;
  IF business_recipient IS NULL OR business_recipient IS DISTINCT FROM NEW.recipient THEN
    RAISE EXCEPTION 'Business-tip eligibility review requires the exact persisted business and recipient.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations i
    WHERE i.id = NEW.inventory_attestation_id
      AND i.tax_profile_id = NEW.tax_profile_id
      AND i.tax_year = NEW.tax_year
      AND i.inventory_sha256 = NEW.inventory_sha256
      AND i.created_by = profile_owner_id
      AND i.inventory_sequence = (
        SELECT max(current_i.inventory_sequence)
          FROM public.tax_phase2_schedule1a_business_tip_inventory_attestations current_i
         WHERE current_i.tax_profile_id = NEW.tax_profile_id AND current_i.tax_year = NEW.tax_year
      )
  ) INTO inventory_matches;
  IF NOT inventory_matches THEN
    RAISE EXCEPTION 'Business-tip eligibility review must bind the latest owner-attested activity inventory.';
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.tax_return_source_artifacts a
      JOIN public.documents d ON d.id = a.document_id
      LEFT JOIN public.tax_1099_forms f ON f.id = a.source_record_id
        AND a.source_record_table = 'tax_1099_forms'
      WHERE a.id = NEW.source_artifact_id
        AND a.tax_profile_id = NEW.tax_profile_id
        AND a.tax_year = NEW.tax_year
        AND a.evidence_status = 'uploaded_needs_review'
        AND a.created_by = profile_owner_id
        AND a.sha256_at_link = NEW.source_document_sha256
        AND d.user_id = profile_owner_id
        AND d.checksum_sha256 = NEW.source_document_sha256
        AND (
          (a.source_record_table = 'tax_businesses'
            AND a.source_record_id = NEW.business_id
            AND a.source_kind IN ('schedule_c', 'schedule1a_business_tips'))
          OR
          (a.source_record_table = 'tax_1099_forms'
            AND f.business_id = NEW.business_id
            AND f.tax_profile_id = NEW.tax_profile_id
            AND f.recipient = NEW.recipient
            AND a.source_kind IN ('1099', 'schedule1a_business_tips'))
        )
  ) INTO source_matches;
  IF NOT source_matches THEN
    RAISE EXCEPTION 'Business-tip eligibility review requires a current owner-linked source for the exact business or a linked Form 1099.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_phase2_business_tip_eligibility_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Business-tip eligibility adjudications are append-only.' USING ERRCODE = 'P0001';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_phase2_business_tip_eligibility_adjudication()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reject_phase2_business_tip_eligibility_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_phase2_business_tip_eligibility_validate
  BEFORE INSERT ON public.tax_phase2_schedule1a_business_tip_eligibility_adjudications
  FOR EACH ROW EXECUTE FUNCTION public.validate_phase2_business_tip_eligibility_adjudication();
CREATE TRIGGER tr_phase2_business_tip_eligibility_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase2_schedule1a_business_tip_eligibility_adjudications
  FOR EACH ROW EXECUTE FUNCTION public.reject_phase2_business_tip_eligibility_mutation();

ALTER TABLE public.tax_phase2_schedule1a_business_tip_eligibility_adjudications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase2_schedule1a_business_tip_eligibility_adjudications
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase2_schedule1a_business_tip_eligibility_adjudications TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase2_schedule1a_business_tip_eligibility_adjudications TO service_role;
CREATE POLICY tax_phase2_business_tip_eligibility_owner_select
  ON public.tax_phase2_schedule1a_business_tip_eligibility_adjudications
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.tax_profiles p
    WHERE p.id = tax_profile_id AND p.user_id = (SELECT auth.uid())
  ));

COMMENT ON TABLE public.tax_phase2_schedule1a_business_tip_eligibility_adjudications IS
  'Append-only, independent source-based review of self-employed qualified-tip criteria and per-business net-income limit; evidence only, never calculation permission.';
COMMENT ON COLUMN public.tax_phase2_schedule1a_business_tip_eligibility_adjudications.net_income_limit_cents IS
  'Per-business review-only worksheet result calculated from independently source-matched Schedule C line 31 and typed allocable deductions; 2026 remains draft-only and this result never authorizes tax calculation.';

NOTIFY pgrst, 'reload schema';
COMMIT;
