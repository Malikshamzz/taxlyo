BEGIN;

-- Phase 6 source comparisons are owner-authored review evidence. They bind a
-- selected reported Form 1095-A value to an immutable claim revision and a
-- linked private document, but never verify the tax treatment or release PTC.
CREATE TABLE public.tax_phase6_claim_source_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year = 2025),
  claim_id uuid NOT NULL REFERENCES public.tax_federal_credit_claim_inventory(id) ON DELETE CASCADE,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE CASCADE,
  statement_record_key uuid NOT NULL,
  source_field text NOT NULL CHECK (source_field IN (
    'form_status',
    'supersedes_statement',
    'monthly_column_a',
    'monthly_column_b',
    'monthly_column_c',
    'annual_column_a',
    'annual_column_b',
    'annual_column_c'
  )),
  month smallint,
  reported_value_sha256 text NOT NULL CHECK (reported_value_sha256 ~ '^[0-9a-f]{64}$'),
  review_outcome text NOT NULL CHECK (review_outcome IN (
    'taxpayer_matches_source',
    'taxpayer_conflicts_with_source',
    'taxpayer_unable_to_reconcile'
  )),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase6_claim_source_reviews_month_contract CHECK (
    (source_field IN ('monthly_column_a', 'monthly_column_b', 'monthly_column_c') AND month IS NOT NULL AND month BETWEEN 1 AND 12)
    OR (source_field NOT IN ('monthly_column_a', 'monthly_column_b', 'monthly_column_c') AND month IS NULL)
  )
);

CREATE INDEX tax_phase6_claim_source_reviews_profile_year_idx
  ON public.tax_phase6_claim_source_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase6_claim_source_reviews_claim_fact_idx
  ON public.tax_phase6_claim_source_reviews (
    tax_profile_id, tax_year, claim_id, statement_record_key, source_field, month, review_sequence DESC
  );
CREATE INDEX tax_phase6_claim_source_reviews_artifact_idx
  ON public.tax_phase6_claim_source_reviews (source_artifact_id);

CREATE OR REPLACE FUNCTION public.validate_tax_phase6_claim_source_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year integer;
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

  IF profile_owner_id IS NULL OR profile_owner_id <> NEW.reviewed_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Phase 6 source review must be created by the owner of the selected tax-year profile.';
  END IF;

  SELECT * INTO claim_row
  FROM public.tax_federal_credit_claim_inventory
  WHERE id = NEW.claim_id
    AND tax_profile_id = NEW.tax_profile_id
    AND tax_year = NEW.tax_year
    AND credit_family = 'premium_tax_credit';

  IF NOT FOUND
     OR jsonb_typeof(claim_row.reported_facts->'form1095AReportedFacts'->'statements') <> 'array' THEN
    RAISE EXCEPTION 'Phase 6 source review must reference a structured 2025 Form 1095-A PTC claim in the selected owner and year.';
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
      AND a.created_by = NEW.reviewed_by
      AND d.user_id = NEW.reviewed_by
      AND d.checksum_sha256 = a.sha256_at_link
  ) INTO artifact_matches;

  IF NOT artifact_matches THEN
    RAISE EXCEPTION 'Phase 6 source review must reference a current federal-credit artifact linked to the same owner, claim, and tax year.';
  END IF;

  SELECT item INTO statement_row
  FROM jsonb_array_elements(claim_row.reported_facts->'form1095AReportedFacts'->'statements') AS statement(item)
  WHERE item->>'statementRecordKey' = NEW.statement_record_key::text;

  IF statement_row IS NULL OR jsonb_typeof(statement_row) <> 'object' THEN
    RAISE EXCEPTION 'Phase 6 source review statement key is not present in the immutable claim report.';
  END IF;

  selected_key := CASE NEW.source_field
    WHEN 'form_status' THEN 'formStatus'
    WHEN 'supersedes_statement' THEN 'supersedesStatementRecordKey'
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
      RAISE EXCEPTION 'Phase 6 source review month and source field are not present in the immutable claim report.';
    END IF;
    selected_value := month_row->selected_key;
  ELSIF NEW.source_field IN ('annual_column_a', 'annual_column_b', 'annual_column_c') THEN
    IF jsonb_typeof(statement_row->'annualTotals') <> 'object'
       OR NOT (statement_row->'annualTotals' ? selected_key) THEN
      RAISE EXCEPTION 'Phase 6 source review annual field is not present in the immutable claim report.';
    END IF;
    selected_value := statement_row->'annualTotals'->selected_key;
  ELSE
    IF NOT (statement_row ? selected_key) THEN
      RAISE EXCEPTION 'Phase 6 source review statement field is not present in the immutable claim report.';
    END IF;
    selected_value := statement_row->selected_key;
  END IF;

  IF jsonb_typeof(selected_value) NOT IN ('null', 'number', 'string') THEN
    RAISE EXCEPTION 'Phase 6 source review can only compare a scalar reported Form 1095-A value.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER tr_tax_phase6_claim_source_reviews_validate
  BEFORE INSERT ON public.tax_phase6_claim_source_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase6_claim_source_review();

ALTER TABLE public.tax_phase6_claim_source_reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.tax_phase6_claim_source_reviews FROM PUBLIC;
REVOKE ALL ON TABLE public.tax_phase6_claim_source_reviews FROM anon;
REVOKE ALL ON TABLE public.tax_phase6_claim_source_reviews FROM authenticated;
REVOKE ALL ON TABLE public.tax_phase6_claim_source_reviews FROM service_role;
GRANT SELECT ON TABLE public.tax_phase6_claim_source_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase6_claim_source_reviews TO service_role;

CREATE POLICY tax_phase6_claim_source_reviews_select
  ON public.tax_phase6_claim_source_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase6_claim_source_reviews IS
  'Append-only taxpayer comparison claims for selected reported Form 1095-A fields, tied to an immutable Phase 6 claim revision and uploaded source artifact. A match does not verify policy allocation, tax-family membership, SLCSP eligibility, tax treatment, or calculation readiness.';
COMMENT ON COLUMN public.tax_phase6_claim_source_reviews.reported_value_sha256 IS
  'SHA-256 of the selected reported JSON value plus its claim, statement, field, and month identity. The claim is immutable; this digest identifies what the owner compared and is not proof of the document contents.';
COMMENT ON COLUMN public.tax_phase6_claim_source_reviews.review_outcome IS
  'Taxpayer attestation that the selected reported line matches, conflicts with, or cannot be reconciled to the linked document. No outcome verifies a tax fact or authorizes calculation.';

NOTIFY pgrst, 'reload schema';

COMMIT;
