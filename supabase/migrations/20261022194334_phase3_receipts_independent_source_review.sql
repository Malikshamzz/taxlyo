BEGIN;

-- Separate tax-reviewer comparisons of the nine persisted Schedule C receipt
-- amounts. This ledger is evidence only and cannot release any calculation.
CREATE TABLE public.tax_phase3_receipts_independent_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  receipt_record_id uuid NOT NULL REFERENCES public.tax_business_receipts(id) ON DELETE CASCADE,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE CASCADE,
  source_field text NOT NULL CHECK (source_field IN (
    'gross_sales_or_receipts_cents',
    'returns_and_allowances_cents',
    'chargebacks_cents',
    'unreported_cash_receipts_cents',
    'payment_platform_gross_cents',
    'payment_platform_fees_deducted_cents',
    'nominee_distributions_cents',
    'cost_of_goods_sold_cents',
    'other_business_income_cents'
  )),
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
  CONSTRAINT tax_phase3_receipts_review_observation_contract CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_value_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source' AND observed_value_sha256 = reported_value_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_value_sha256 IS NOT NULL
      AND observed_value_sha256 <> reported_value_sha256)
  )
);

CREATE INDEX tax_phase3_receipts_reviews_profile_year_idx
  ON public.tax_phase3_receipts_independent_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase3_receipts_reviews_record_field_idx
  ON public.tax_phase3_receipts_independent_reviews (
    tax_profile_id, tax_year, receipt_record_id, source_field, source_artifact_id, review_sequence DESC
  );
CREATE INDEX tax_phase3_receipts_reviews_artifact_idx
  ON public.tax_phase3_receipts_independent_reviews (source_artifact_id);

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_receipts_independent_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  owner_user_id uuid;
  profile_year integer;
  business_profile_id uuid;
  business_year integer;
  receipt_profile_id uuid;
  receipt_business_id uuid;
  artifact_matches boolean := false;
BEGIN
  SELECT p.user_id, p.tax_year, b.tax_profile_id, b.tax_year, r.tax_profile_id, r.business_id
    INTO owner_user_id, profile_year, business_profile_id, business_year, receipt_profile_id, receipt_business_id
  FROM public.tax_profiles p
  JOIN public.tax_business_receipts r ON r.tax_profile_id = p.id
  JOIN public.tax_businesses b ON b.id = r.business_id AND b.tax_profile_id = p.id
  WHERE p.id = NEW.tax_profile_id AND r.id = NEW.receipt_record_id;

  IF owner_user_id IS NULL
     OR profile_year <> NEW.tax_year
     OR business_year <> NEW.tax_year
     OR business_profile_id IS DISTINCT FROM NEW.tax_profile_id
     OR receipt_profile_id IS DISTINCT FROM NEW.tax_profile_id
     OR receipt_business_id IS NULL
     OR owner_user_id = NEW.reviewed_by THEN
    RAISE EXCEPTION 'Independent receipt review requires a different reviewer and the exact owner tax-year Schedule C receipt row.';
  END IF;

  IF NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Independent receipt review requires the separately assigned tax-reviewer role.';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.tax_return_source_artifacts a
    JOIN public.documents d ON d.id = a.document_id
    WHERE a.id = NEW.source_artifact_id
      AND a.tax_profile_id = NEW.tax_profile_id
      AND a.tax_year = NEW.tax_year
      AND a.source_record_table = 'tax_business_receipts'
      AND a.source_record_id = NEW.receipt_record_id
      AND a.source_kind = 'schedule_c'
      AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = owner_user_id
      AND d.user_id = owner_user_id
      AND d.checksum_sha256 = a.sha256_at_link
      AND a.sha256_at_link = NEW.source_document_sha256
  ) INTO artifact_matches;
  IF NOT artifact_matches THEN
    RAISE EXCEPTION 'Independent receipt review must use the immutable source linked to this owner, record, and year.';
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tax_phase3_receipts_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Independent Schedule C receipt source reviews are append-only.';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase3_receipts_independent_review() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase3_receipts_reviews_validate
  BEFORE INSERT ON public.tax_phase3_receipts_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase3_receipts_independent_review();

REVOKE ALL ON FUNCTION public.reject_tax_phase3_receipts_review_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase3_receipts_reviews_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase3_receipts_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase3_receipts_review_mutation();

ALTER TABLE public.tax_phase3_receipts_independent_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase3_receipts_independent_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase3_receipts_independent_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase3_receipts_independent_reviews TO service_role;

CREATE POLICY tax_phase3_receipts_independent_reviews_select
  ON public.tax_phase3_receipts_independent_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase3_receipts_independent_reviews IS
  'Append-only Phase 3 human source comparisons entered by a separately designated tax reviewer. The ledger stores amount digests and review outcome, not source transcriptions; it does not verify business classification, tax treatment, or calculation readiness.';
COMMENT ON COLUMN public.tax_phase3_receipts_independent_reviews.reported_value_sha256 IS
  'Digest of the saved Schedule C receipt amount at review time; edits to that amount make the comparison stale.';
COMMENT ON COLUMN public.tax_phase3_receipts_independent_reviews.observed_value_sha256 IS
  'Digest of the amount independently transcribed from the linked source document; the raw observation is not retained.';

NOTIFY pgrst, 'reload schema';

COMMIT;
