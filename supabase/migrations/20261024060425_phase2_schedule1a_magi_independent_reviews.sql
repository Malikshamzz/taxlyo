BEGIN;

-- Append-only transcription comparisons for the four Schedule 1-A Part I
-- MAGI addbacks. These comparisons establish source transcription only; they
-- do not establish eligibility, tax treatment, or calculation permission.
CREATE TABLE public.tax_phase2_schedule1a_magi_independent_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE NOT NULL,
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  tax_year smallint NOT NULL CHECK (tax_year IN (2025, 2026)),
  source_record_table text NOT NULL CHECK (source_record_table IN (
    'tax_phase2_schedule1a_magi_facts',
    'tax_phase2_schedule1a_2026_magi_facts'
  )),
  source_record_id uuid NOT NULL,
  source_artifact_id uuid NOT NULL REFERENCES public.tax_return_source_artifacts(id) ON DELETE CASCADE,
  source_field text NOT NULL CHECK (source_field IN (
    'puerto_rico_excluded_income_cents',
    'form2555_line45_cents',
    'form2555_line50_cents',
    'form4563_line15_cents'
  )),
  reported_value_sha256 text NOT NULL CHECK (reported_value_sha256 ~ '^[0-9a-f]{64}$'),
  observed_value_sha256 text CHECK (observed_value_sha256 IS NULL OR observed_value_sha256 ~ '^[0-9a-f]{64}$'),
  source_document_sha256 text NOT NULL CHECK (source_document_sha256 ~ '^[0-9a-f]{64}$'),
  source_page smallint NOT NULL CHECK (source_page BETWEEN 1 AND 300),
  review_outcome text NOT NULL CHECK (review_outcome IN (
    'reviewer_matches_source',
    'reviewer_conflicts_with_source',
    'reviewer_unable_to_reconcile'
  )),
  reviewer_role text NOT NULL CHECK (reviewer_role = 'tax-reviewer'),
  reviewed_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_phase2_schedule1a_magi_review_observation_contract CHECK (
    (review_outcome = 'reviewer_unable_to_reconcile' AND observed_value_sha256 IS NULL)
    OR (review_outcome = 'reviewer_matches_source' AND observed_value_sha256 = reported_value_sha256)
    OR (review_outcome = 'reviewer_conflicts_with_source'
      AND observed_value_sha256 IS NOT NULL
      AND observed_value_sha256 <> reported_value_sha256)
  ),
  CONSTRAINT tax_phase2_schedule1a_magi_review_year_table_contract CHECK (
    (tax_year = 2025 AND source_record_table = 'tax_phase2_schedule1a_magi_facts')
    OR (tax_year = 2026 AND source_record_table = 'tax_phase2_schedule1a_2026_magi_facts')
  )
);

CREATE INDEX tax_phase2_schedule1a_magi_reviews_profile_year_idx
  ON public.tax_phase2_schedule1a_magi_independent_reviews (tax_profile_id, tax_year, review_sequence DESC);
CREATE INDEX tax_phase2_schedule1a_magi_reviews_field_source_idx
  ON public.tax_phase2_schedule1a_magi_independent_reviews (
    tax_profile_id, tax_year, source_record_id, source_field, source_artifact_id, review_sequence DESC
  );
CREATE INDEX tax_phase2_schedule1a_magi_reviews_artifact_idx
  ON public.tax_phase2_schedule1a_magi_independent_reviews (source_artifact_id);

CREATE OR REPLACE FUNCTION public.validate_tax_phase2_schedule1a_magi_independent_review()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  owner_user_id uuid;
  profile_year integer;
  source_record_matches boolean := false;
  artifact_matches boolean := false;
BEGIN
  SELECT p.user_id, p.tax_year
    INTO owner_user_id, profile_year
  FROM public.tax_profiles p
  WHERE p.id = NEW.tax_profile_id;

  IF owner_user_id IS NULL
     OR profile_year <> NEW.tax_year
     OR owner_user_id = NEW.reviewed_by THEN
    RAISE EXCEPTION 'Independent Schedule 1-A MAGI review requires a different reviewer and the exact owner tax-year profile.';
  END IF;

  IF NEW.reviewer_role <> 'tax-reviewer' THEN
    RAISE EXCEPTION 'Independent Schedule 1-A MAGI review requires the separately assigned tax-reviewer role.';
  END IF;

  IF NEW.source_record_table = 'tax_phase2_schedule1a_magi_facts' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.tax_phase2_schedule1a_magi_facts r
      WHERE r.id = NEW.source_record_id
        AND r.tax_profile_id = NEW.tax_profile_id
        AND r.tax_year = NEW.tax_year
    ) INTO source_record_matches;
  ELSIF NEW.source_record_table = 'tax_phase2_schedule1a_2026_magi_facts' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.tax_phase2_schedule1a_2026_magi_facts r
      WHERE r.id = NEW.source_record_id
        AND r.tax_profile_id = NEW.tax_profile_id
        AND r.tax_year = NEW.tax_year
    ) INTO source_record_matches;
  END IF;

  IF NOT source_record_matches THEN
    RAISE EXCEPTION 'Independent Schedule 1-A MAGI review must bind to the exact year-specific facts row.';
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
      AND a.source_kind = 'schedule1a_magi'
      AND a.evidence_status = 'uploaded_needs_review'
      AND a.created_by = owner_user_id
      AND d.user_id = owner_user_id
      AND d.checksum_sha256 = a.sha256_at_link
      AND a.sha256_at_link = NEW.source_document_sha256
  ) INTO artifact_matches;

  IF NOT artifact_matches THEN
    RAISE EXCEPTION 'Independent Schedule 1-A MAGI review must use the immutable source linked to this owner, facts row, and year.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_tax_phase2_schedule1a_magi_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Independent Schedule 1-A MAGI source reviews are append-only.';
END;
$$;

REVOKE ALL ON FUNCTION public.validate_tax_phase2_schedule1a_magi_independent_review()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_schedule1a_magi_reviews_validate
  BEFORE INSERT ON public.tax_phase2_schedule1a_magi_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_tax_phase2_schedule1a_magi_independent_review();

REVOKE ALL ON FUNCTION public.reject_tax_phase2_schedule1a_magi_review_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tr_tax_phase2_schedule1a_magi_reviews_append_only
  BEFORE UPDATE OR DELETE ON public.tax_phase2_schedule1a_magi_independent_reviews
  FOR EACH ROW EXECUTE FUNCTION public.reject_tax_phase2_schedule1a_magi_review_mutation();

ALTER TABLE public.tax_phase2_schedule1a_magi_independent_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_phase2_schedule1a_magi_independent_reviews
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.tax_phase2_schedule1a_magi_independent_reviews TO authenticated;
GRANT SELECT, INSERT ON TABLE public.tax_phase2_schedule1a_magi_independent_reviews TO service_role;

CREATE POLICY tax_phase2_schedule1a_magi_independent_reviews_select
  ON public.tax_phase2_schedule1a_magi_independent_reviews
  FOR SELECT TO authenticated
  USING ((SELECT app_private.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_phase2_schedule1a_magi_independent_reviews IS
  'Append-only independent tax-reviewer comparisons of 2025 or draft 2026 Schedule 1-A Part I MAGI facts against a checksum-linked private source. Only value digests are retained; a match does not establish eligibility, tax treatment, or calculation readiness.';
COMMENT ON COLUMN public.tax_phase2_schedule1a_magi_independent_reviews.reported_value_sha256 IS
  'Digest of the exact reported whole-dollar field and year-specific fact-row identity at review time; a saved fact edit makes the comparison stale.';
COMMENT ON COLUMN public.tax_phase2_schedule1a_magi_independent_reviews.observed_value_sha256 IS
  'Digest of the exact whole-dollar amount independently transcribed from the linked source; the raw observation is not retained.';

NOTIFY pgrst, 'reload schema';

COMMIT;
