BEGIN;

-- Separate tax-reviewer comparisons from taxpayer self-attestations. A review
-- records what a different reviewer observed on the linked source document;
-- it never promotes the claim into a calculation fact.
CREATE TABLE public.tax_phase6_claim_independent_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year = 2025),
  claim_id uuid NOT NULL REFERENCES public.tax_federal_credit_claim_inventory(id) ON DELETE CASCADE,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE CASCADE,
  statement_record_key uuid NOT NULL,
  source_field text NOT NULL CHECK (source_field IN (
    'form_status',
    'monthly_column_a',
    'monthly_column_b',
    'monthly_column_c',
    'annual_column_a',
    'annual_column_b',
    'annual_column_c'
  )),
  month smallint,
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
  CONSTRAINT tax_phase6_claim_independent_reviews_month_contract CHECK (
    (source_field IN ('monthly_column_a', 'monthly_column_b', 'monthly_column_c') AND month IS NOT NULL AND month BETWEEN 1 AND 12)
    OR (source_field NOT IN ('monthly_column_a', 'monthly_column_b', 'monthly_column_c') AND month IS NULL)
  ),
  CONSTRAINT tax_phase6_claim_independent_reviews_observation_contract CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_value_sha256 IS NULL)
    OR (review_outcome IN ('reviewer_matches_source', 'reviewer_conflicts_with_source') AND observed_value_sha256 IS NOT NULL)
  )
);

CREATE INDEX tax_phase6_claim_independent_reviews_profile_year_idx
  ON public.tax_phase6_claim_independent_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase6_claim_independent_reviews_claim_field_idx
  ON public.tax_phase6_claim_independent_reviews (
    tax_profile_id, tax_year, claim_id, statement_record_key, source_field, month, review_sequence DESC
  );
CREATE INDEX tax_phase6_claim_independent_reviews_artifact_idx
  ON public.tax_phase6_claim_independent_reviews (source_artifact_id);

CREATE OR REPLACE FUNCTION public.validate_tax_phase6_claim_independent_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year integer;
  reviewer_metadata jsonb;
  claim_row public.tax_federal_credit_claim_inventory%ROWTYPE;
  artifact_matches boolean := false;
  statement_row jsonb;
  month_row jsonb;
  selected_value jsonb;
  selected_key text;
BEGIN
  SELECT user_id, tax_year INTO profile_owner_id, profile_year
  FROM public.tax_profiles
  WHERE id = NEW.tax_profile_id;

  IF profile_owner_id IS NULL OR profile_owner_id = NEW.reviewed_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'An independent Phase 6 review requires a different reviewer and the exact owner tax-year profile.';
  END IF;

  SELECT raw_app_meta_data INTO reviewer_metadata
  FROM auth.users
  WHERE id = NEW.reviewed_by;

  IF COALESCE(reviewer_metadata->>'role', '') <> 'tax-reviewer' OR NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Independent Phase 6 review requires the separately assigned tax-reviewer role.';
  END IF;

  SELECT * INTO claim_row
  FROM public.tax_federal_credit_claim_inventory
  WHERE id = NEW.claim_id
    AND tax_profile_id = NEW.tax_profile_id
    AND tax_year = NEW.tax_year
    AND credit_family = 'premium_tax_credit'
    AND fact_status = 'reported_needs_review';

  IF NOT FOUND
     OR jsonb_typeof(claim_row.reported_facts->'form1095AReportedFacts'->'statements') <> 'array' THEN
    RAISE EXCEPTION 'Independent source review must reference a structured 2025 Form 1095-A PTC claim.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.tax_federal_credit_claim_inventory successor
    WHERE successor.supersedes_id = NEW.claim_id
      AND successor.tax_profile_id = NEW.tax_profile_id
      AND successor.tax_year = NEW.tax_year
  ) THEN
    RAISE EXCEPTION 'Independent source review cannot be added to a superseded claim revision.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.tax_return_source_artifacts a
    JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.source_artifact_id
      AND a.tax_profile_id = NEW.tax_profile_id
      AND a.tax_year = NEW.tax_year
      AND a.source_record_table = 'tax_federal_credit_claim_inventory'
      AND a.source_record_id = NEW.claim_id
      AND a.source_kind = 'federal_credit'
      AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = profile_owner_id
      AND d.user_id = profile_owner_id
      AND d.checksum_sha256 = a.sha256_at_link
      AND a.sha256_at_link = NEW.source_document_sha256
  ) INTO artifact_matches;

  IF NOT artifact_matches THEN
    RAISE EXCEPTION 'Independent source review must use the immutable source document linked to this owner, claim, and year.';
  END IF;

  SELECT item INTO statement_row
  FROM jsonb_array_elements(claim_row.reported_facts->'form1095AReportedFacts'->'statements') AS statement(item)
  WHERE item->>'statementRecordKey' = NEW.statement_record_key::text;

  IF statement_row IS NULL OR jsonb_typeof(statement_row) <> 'object' THEN
    RAISE EXCEPTION 'Independent source review statement key is not present in the immutable claim report.';
  END IF;

  selected_key := CASE NEW.source_field
    WHEN 'form_status' THEN 'formStatus'
    WHEN 'annual_column_a' THEN 'columnAEnrollmentPremiumDollars'
    WHEN 'annual_column_b' THEN 'columnBSLCSPPremiumDollars'
    WHEN 'annual_column_c' THEN 'columnCAdvancePremiumTaxCreditDollars'
    WHEN 'monthly_column_a' THEN 'columnAEnrollmentPremiumDollars'
    WHEN 'monthly_column_b' THEN 'columnBSLCSPPremiumDollars'
    WHEN 'monthly_column_c' THEN 'columnCAdvancePremiumTaxCreditDollars'
  END;

  IF NEW.source_field IN ('monthly_column_a', 'monthly_column_b', 'monthly_column_c') THEN
    SELECT item INTO month_row
    FROM jsonb_array_elements(statement_row->'monthlyAmounts') AS month(item)
    WHERE item->>'month' = NEW.month::text;
    IF month_row IS NULL OR NOT (month_row ? selected_key) THEN
      RAISE EXCEPTION 'Independent review month and field are not present in the claim report.';
    END IF;
    selected_value := month_row->selected_key;
  ELSIF NEW.source_field IN ('annual_column_a', 'annual_column_b', 'annual_column_c') THEN
    IF jsonb_typeof(statement_row->'annualTotals') <> 'object'
       OR NOT (statement_row->'annualTotals' ? selected_key) THEN
      RAISE EXCEPTION 'Independent review annual field is not present in the claim report.';
    END IF;
    selected_value := statement_row->'annualTotals'->selected_key;
  ELSE
    IF NOT (statement_row ? selected_key) THEN
      RAISE EXCEPTION 'Independent review statement field is not present in the claim report.';
    END IF;
    selected_value := statement_row->selected_key;
  END IF;

  IF jsonb_typeof(selected_value) NOT IN ('null', 'number', 'string') THEN
    RAISE EXCEPTION 'Independent source review only accepts a scalar Form 1095-A field.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER tr_tax_phase6_claim_independent_reviews_validate
  BEFORE INSERT ON public.tax_phase6_claim_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase6_claim_independent_review();

ALTER TABLE public.tax_phase6_claim_independent_reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tax_phase6_claim_independent_reviews FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_phase6_claim_independent_reviews FROM anon;
REVOKE ALL ON TABLE public.tax_phase6_claim_independent_reviews FROM authenticated;
REVOKE ALL ON TABLE public.tax_phase6_claim_independent_reviews FROM service_role;
GRANT SELECT ON TABLE public.tax_phase6_claim_independent_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase6_claim_independent_reviews TO service_role;

CREATE POLICY tax_phase6_claim_independent_reviews_select
  ON public.tax_phase6_claim_independent_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase6_claim_independent_reviews IS
  'Append-only Phase 6 human source comparisons entered by a separately designated tax reviewer. It records digests, exact field identity, source document digest, reviewer role, and outcome; it is not a verified tax fact or calculation authorization.';
COMMENT ON COLUMN public.tax_phase6_claim_independent_reviews.observed_value_sha256 IS
  'Digest of the scalar value a reviewer transcribed from the linked source; the raw amount is not duplicated in this audit ledger.';
COMMENT ON COLUMN public.tax_phase6_claim_independent_reviews.review_outcome IS
  'Outcome computed server-side by comparing the reviewer-entered source value with the taxpayer-reported value. It does not approve eligibility, tax treatment, or calculation use.';

NOTIFY pgrst, 'reload schema';

COMMIT;
