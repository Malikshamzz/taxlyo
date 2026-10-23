BEGIN;

-- Separate human comparisons of taxpayer-entered W-2 box facts to the
-- linked private source. Reviews are auditable but never promote facts into
-- calculation or filing status.
CREATE TABLE public.tax_phase2_w2_independent_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year BETWEEN 2024 AND 2026),
  w2_record_id uuid NOT NULL REFERENCES public.tax_w2_records(id) ON DELETE CASCADE,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE CASCADE,
  source_field text NOT NULL CHECK (source_field IN (
    'box1_federal_taxable_wages_cents',
    'box2_federal_income_tax_withheld_cents',
    'box3_social_security_wages_cents',
    'box4_social_security_tax_withheld_cents',
    'box5_medicare_wages_cents',
    'box6_medicare_tax_withheld_cents',
    'box7_social_security_tips_cents',
    'box8_allocated_tips_cents'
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
  CONSTRAINT tax_phase2_w2_review_observation_contract CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_value_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source' AND observed_value_sha256 = reported_value_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_value_sha256 IS NOT NULL
      AND observed_value_sha256 <> reported_value_sha256)
  )
);

CREATE INDEX tax_phase2_w2_reviews_profile_year_idx
  ON public.tax_phase2_w2_independent_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase2_w2_reviews_record_field_idx
  ON public.tax_phase2_w2_independent_reviews (
    tax_profile_id, tax_year, w2_record_id, source_field, source_artifact_id, review_sequence DESC
  );
CREATE INDEX tax_phase2_w2_reviews_artifact_idx
  ON public.tax_phase2_w2_independent_reviews (source_artifact_id);

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_w2_independent_review()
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
    RAISE EXCEPTION 'Independent W-2 review requires a different reviewer and the exact owner tax-year W-2 row.';
  END IF;

  IF NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Independent W-2 review requires the separately assigned tax-reviewer role.';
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
      AND a.source_kind = 'w2'
      AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = owner_user_id
      AND d.user_id = owner_user_id
      AND d.checksum_sha256 = a.sha256_at_link
      AND a.sha256_at_link = NEW.source_document_sha256
  ) INTO artifact_matches;
  IF NOT artifact_matches THEN
    RAISE EXCEPTION 'Independent W-2 review must use the immutable source linked to this owner, record, and year.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tax_phase2_w2_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Independent W-2 source reviews are append-only.';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_w2_independent_review() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_w2_reviews_validate
  BEFORE INSERT ON public.tax_phase2_w2_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase2_w2_independent_review();

REVOKE ALL ON FUNCTION public.reject_tax_phase2_w2_review_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_w2_reviews_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase2_w2_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase2_w2_review_mutation();

ALTER TABLE public.tax_phase2_w2_independent_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase2_w2_independent_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase2_w2_independent_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase2_w2_independent_reviews TO service_role;

CREATE POLICY tax_phase2_w2_independent_reviews_select
  ON public.tax_phase2_w2_independent_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase2_w2_independent_reviews IS
  'Append-only independent tax-reviewer comparisons of saved W-2 box values against a checksum-linked private source. Digests retain reported and observed values without copying source transcriptions; matches do not establish tax treatment or calculation readiness.';
COMMENT ON COLUMN public.tax_phase2_w2_independent_reviews.reported_value_sha256 IS
  'Digest of the saved W-2 box value at review time; edits to the W-2 make the comparison stale.';
COMMENT ON COLUMN public.tax_phase2_w2_independent_reviews.observed_value_sha256 IS
  'Digest of the exact amount independently transcribed from the linked source document; the raw observation is not retained.';

NOTIFY pgrst, 'reload schema';

COMMIT;
